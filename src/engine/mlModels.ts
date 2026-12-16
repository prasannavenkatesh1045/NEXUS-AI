import {
  ClassificationMetrics,
  DataRow,
  ExplainabilityResult,
  FeatureImportanceItem,
  MLTaskType,
  ModelAlgorithmId,
  PredictionResponse,
  RegressionMetrics,
  TrainedModelArtifact,
} from '../types/nexus';
import { isMissing, parseNumeric, quantile } from './profiler';

function createRng(seed: number) {
  let a = seed >>> 0;
  return function next(): number {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface TreeNode {
  isLeaf: boolean;
  value?: number; // regression value or positive class probability / logit
  classProbs?: number[];
  featureIdx?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
  gain?: number;
}

interface PreprocessorState {
  numericFeatures: string[];
  categoricalFeatures: string[];
  imputedNumerics: Record<string, number>;
  imputedCategoricals: Record<string, string>;
  scalers: Record<string, { mean: number; std: number }>;
  encodedCategories: Record<string, string[]>;
  expandedFeatureNames: string[];
  originalFeatureMap: number[]; // maps expanded col index -> original feature index in featureColumns
}

interface SerializedPayload {
  kind: ModelAlgorithmId;
  taskType: MLTaskType;
  classLabels?: string[];
  positiveClass?: string;
  expandedFeatureNames: string[];
  originalFeatureMap: number[];
  backgroundMeans: number[];
  backgroundRows: number[][];
  // Linear / Logistic
  weights?: number[][]; // [numClasses or 1][numFeatures]
  biases?: number[];
  // Decision Tree
  tree?: TreeNode;
  // Random Forest
  forest?: TreeNode[];
  // Gradient Boosting
  gbBaseScore?: number[];
  gbLearningRate?: number;
  gbTrees?: TreeNode[][]; // [stage][classOr1]
}

function shuffleIndices(n: number, seed: number): number[] {
  const rng = createRng(seed);
  const idx = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx;
}

function fitPreprocessor(
  trainRows: DataRow[],
  featureColumns: string[],
  numericFeatures: string[],
  categoricalFeatures: string[]
): PreprocessorState {
  const imputedNumerics: Record<string, number> = {};
  const scalers: Record<string, { mean: number; std: number }> = {};

  for (const col of numericFeatures) {
    const vals = trainRows.map((r) => parseNumeric(r[col])).filter((v): v is number => v !== null);
    const sorted = [...vals].sort((a, b) => a - b);
    const med = sorted.length > 0 ? quantile(sorted, 0.5) : 0;
    imputedNumerics[col] = med;
    const filled = trainRows.map((r) => parseNumeric(r[col]) ?? med);
    const mean = filled.length > 0 ? filled.reduce((s, x) => s + x, 0) / filled.length : 0;
    const variance =
      filled.length > 1
        ? filled.reduce((s, x) => s + (x - mean) ** 2, 0) / (filled.length - 1)
        : 1;
    const std = Math.sqrt(variance) > 1e-8 ? Math.sqrt(variance) : 1;
    scalers[col] = { mean, std };
  }

  const imputedCategoricals: Record<string, string> = {};
  const encodedCategories: Record<string, string[]> = {};
  for (const col of categoricalFeatures) {
    const counts = new Map<string, number>();
    for (const r of trainRows) {
      if (!isMissing(r[col])) {
        const s = String(r[col]);
        counts.set(s, (counts.get(s) ?? 0) + 1);
      }
    }
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    imputedCategoricals[col] = sorted.length > 0 ? sorted[0][0] : 'Unknown';
    // Keep top 10 categories to avoid explosion on high-cardinality columns
    encodedCategories[col] = sorted.slice(0, 10).map((e) => e[0]);
  }

  const expandedFeatureNames: string[] = [];
  const originalFeatureMap: number[] = [];

  for (const col of numericFeatures) {
    expandedFeatureNames.push(col);
    originalFeatureMap.push(featureColumns.indexOf(col));
  }
  for (const col of categoricalFeatures) {
    const cats = encodedCategories[col];
    const origIdx = featureColumns.indexOf(col);
    for (const cat of cats) {
      expandedFeatureNames.push(`${col}=${cat}`);
      originalFeatureMap.push(origIdx);
    }
  }

  return {
    numericFeatures,
    categoricalFeatures,
    imputedNumerics,
    imputedCategoricals,
    scalers,
    encodedCategories,
    expandedFeatureNames,
    originalFeatureMap,
  };
}

function transformRows(rows: DataRow[], prep: PreprocessorState): number[][] {
  return rows.map((r) => {
    const vec: number[] = [];
    for (const col of prep.numericFeatures) {
      const val = parseNumeric(r[col]) ?? prep.imputedNumerics[col] ?? 0;
      const { mean, std } = prep.scalers[col];
      vec.push((val - mean) / std);
    }
    for (const col of prep.categoricalFeatures) {
      const val = isMissing(r[col]) ? prep.imputedCategoricals[col] : String(r[col]);
      const cats = prep.encodedCategories[col];
      for (const cat of cats) {
        vec.push(val === cat ? 1 : 0);
      }
    }
    return vec;
  });
}

// ============================================================================
// CART Decision Tree (Classification & Regression)
// ============================================================================

function giniImpurity(counts: number[], total: number): number {
  if (total === 0) return 0;
  let sumSq = 0;
  for (const c of counts) {
    const p = c / total;
    sumSq += p * p;
  }
  return 1 - sumSq;
}

function trainDecisionTree(
  X: number[][],
  y: number[],
  taskType: MLTaskType,
  numClasses: number,
  options: {
    maxDepth: number;
    minSamplesSplit: number;
    featureSubsample?: number;
    rng?: () => number;
    importancesOut?: number[];
  }
): TreeNode {
  const nFeatures = X[0]?.length ?? 0;
  const rng = options.rng ?? createRng(42);

  function build(indices: number[], depth: number): TreeNode {
    const n = indices.length;
    if (taskType === 'classification') {
      const counts = new Array(numClasses).fill(0);
      for (const i of indices) counts[y[i]]++;
      const probs = counts.map((c) => c / Math.max(1, n));
      const parentImp = giniImpurity(counts, n);

      if (depth >= options.maxDepth || n < options.minSamplesSplit || parentImp < 1e-6) {
        let bestCls = 0;
        for (let c = 1; c < numClasses; c++) if (counts[c] > counts[bestCls]) bestCls = c;
        return { isLeaf: true, value: bestCls, classProbs: probs };
      }

      let candidateFeatures = Array.from({ length: nFeatures }, (_, k) => k);
      if (options.featureSubsample && options.featureSubsample < nFeatures) {
        // Fisher-Yates partial shuffle
        for (let i = 0; i < options.featureSubsample; i++) {
          const j = i + Math.floor(rng() * (nFeatures - i));
          [candidateFeatures[i], candidateFeatures[j]] = [candidateFeatures[j], candidateFeatures[i]];
        }
        candidateFeatures = candidateFeatures.slice(0, options.featureSubsample);
      }

      let bestGain = 0;
      let bestFeat = -1;
      let bestThresh = 0;
      let bestLeft: number[] = [];
      let bestRight: number[] = [];

      for (const f of candidateFeatures) {
        const vals = indices.map((i) => X[i][f]);
        const sortedUnique = Array.from(new Set(vals)).sort((a, b) => a - b);
        if (sortedUnique.length < 2) continue;

        // Evaluate up to 16 quantile thresholds for speed & stability
        const step = Math.max(1, Math.floor(sortedUnique.length / 16));
        for (let tIdx = 0; tIdx < sortedUnique.length - 1; tIdx += step) {
          const thresh = (sortedUnique[tIdx] + sortedUnique[tIdx + 1]) / 2;
          const leftCounts = new Array(numClasses).fill(0);
          const rightCounts = new Array(numClasses).fill(0);
          let lN = 0;
          let rN = 0;
          for (const i of indices) {
            if (X[i][f] <= thresh) {
              leftCounts[y[i]]++;
              lN++;
            } else {
              rightCounts[y[i]]++;
              rN++;
            }
          }
          if (lN === 0 || rN === 0) continue;
          const gain =
            parentImp -
            (lN / n) * giniImpurity(leftCounts, lN) -
            (rN / n) * giniImpurity(rightCounts, rN);
          if (gain > bestGain) {
            bestGain = gain;
            bestFeat = f;
            bestThresh = thresh;
          }
        }
      }

      if (bestFeat === -1 || bestGain <= 1e-7) {
        let bestCls = 0;
        for (let c = 1; c < numClasses; c++) if (counts[c] > counts[bestCls]) bestCls = c;
        return { isLeaf: true, value: bestCls, classProbs: probs };
      }

      bestLeft = [];
      bestRight = [];
      for (const i of indices) {
        if (X[i][bestFeat] <= bestThresh) bestLeft.push(i);
        else bestRight.push(i);
      }

      if (options.importancesOut) {
        options.importancesOut[bestFeat] += bestGain * n;
      }

      return {
        isLeaf: false,
        featureIdx: bestFeat,
        threshold: bestThresh,
        gain: bestGain * n,
        left: build(bestLeft, depth + 1),
        right: build(bestRight, depth + 1),
      };
    } else {
      // Regression CART (MSE reduction)
      const mean = indices.reduce((s, i) => s + y[i], 0) / Math.max(1, n);
      const totalVar = indices.reduce((s, i) => s + (y[i] - mean) ** 2, 0);

      if (depth >= options.maxDepth || n < options.minSamplesSplit || totalVar < 1e-9) {
        return { isLeaf: true, value: mean };
      }

      let candidateFeatures = Array.from({ length: nFeatures }, (_, k) => k);
      if (options.featureSubsample && options.featureSubsample < nFeatures) {
        for (let i = 0; i < options.featureSubsample; i++) {
          const j = i + Math.floor(rng() * (nFeatures - i));
          [candidateFeatures[i], candidateFeatures[j]] = [candidateFeatures[j], candidateFeatures[i]];
        }
        candidateFeatures = candidateFeatures.slice(0, options.featureSubsample);
      }

      let bestGain = 0;
      let bestFeat = -1;
      let bestThresh = 0;

      for (const f of candidateFeatures) {
        const vals = indices.map((i) => X[i][f]);
        const sortedUnique = Array.from(new Set(vals)).sort((a, b) => a - b);
        if (sortedUnique.length < 2) continue;
        const step = Math.max(1, Math.floor(sortedUnique.length / 16));
        for (let tIdx = 0; tIdx < sortedUnique.length - 1; tIdx += step) {
          const thresh = (sortedUnique[tIdx] + sortedUnique[tIdx + 1]) / 2;
          let lSum = 0;
          let lN = 0;
          let rSum = 0;
          let rN = 0;
          for (const i of indices) {
            if (X[i][f] <= thresh) {
              lSum += y[i];
              lN++;
            } else {
              rSum += y[i];
              rN++;
            }
          }
          if (lN === 0 || rN === 0) continue;
          const lMean = lSum / lN;
          const rMean = rSum / rN;
          // Variance reduction = sum_left*(lMean^2) + sum_right*(rMean^2) - n*(mean^2)
          const reduction = lN * lMean * lMean + rN * rMean * rMean - n * mean * mean;
          if (reduction > bestGain) {
            bestGain = reduction;
            bestFeat = f;
            bestThresh = thresh;
          }
        }
      }

      if (bestFeat === -1 || bestGain <= 1e-9) {
        return { isLeaf: true, value: mean };
      }

      const leftIdx: number[] = [];
      const rightIdx: number[] = [];
      for (const i of indices) {
        if (X[i][bestFeat] <= bestThresh) leftIdx.push(i);
        else rightIdx.push(i);
      }

      if (options.importancesOut) {
        options.importancesOut[bestFeat] += bestGain;
      }

      return {
        isLeaf: false,
        featureIdx: bestFeat,
        threshold: bestThresh,
        gain: bestGain,
        left: build(leftIdx, depth + 1),
        right: build(rightIdx, depth + 1),
      };
    }
  }

  return build(
    Array.from({ length: X.length }, (_, i) => i),
    0
  );
}

function evalTree(node: TreeNode, x: number[]): TreeNode {
  let curr = node;
  while (!curr.isLeaf && curr.featureIdx !== undefined && curr.threshold !== undefined) {
    curr = x[curr.featureIdx] <= curr.threshold ? curr.left! : curr.right!;
  }
  return curr;
}

// ============================================================================
// Linear / Logistic Regression (L2 Regularized Gradient Descent)
// ============================================================================

function softmax(logits: number[]): number[] {
  const maxL = Math.max(...logits);
  const exps = logits.map((v) => Math.exp(Math.min(30, v - maxL)));
  const sum = exps.reduce((s, e) => s + e, 0);
  return exps.map((e) => e / sum);
}

function trainLogisticRegression(
  X: number[][],
  y: number[],
  numClasses: number,
  epochs = 260,
  lr = 0.12,
  l2 = 0.01
): { weights: number[][]; biases: number[] } {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const weights = Array.from({ length: numClasses }, () => new Array(d).fill(0));
  const biases = new Array(numClasses).fill(0);

  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradW = Array.from({ length: numClasses }, () => new Array(d).fill(0));
    const gradB = new Array(numClasses).fill(0);

    for (let i = 0; i < n; i++) {
      const logits = new Array(numClasses);
      for (let c = 0; c < numClasses; c++) {
        let z = biases[c];
        for (let j = 0; j < d; j++) z += weights[c][j] * X[i][j];
        logits[c] = z;
      }
      const probs = softmax(logits);
      for (let c = 0; c < numClasses; c++) {
        const err = probs[c] - (y[i] === c ? 1 : 0);
        gradB[c] += err;
        for (let j = 0; j < d; j++) {
          gradW[c][j] += err * X[i][j];
        }
      }
    }

    const step = lr / Math.max(1, n);
    for (let c = 0; c < numClasses; c++) {
      biases[c] -= step * gradB[c];
      for (let j = 0; j < d; j++) {
        weights[c][j] -= step * (gradW[c][j] + l2 * weights[c][j]);
      }
    }
  }

  return { weights, biases };
}

function trainLinearRegression(
  X: number[][],
  y: number[],
  epochs = 320,
  lr = 0.12,
  l2 = 0.01
): { weights: number[]; bias: number } {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const weights = new Array(d).fill(0);
  let bias = y.reduce((s, v) => s + v, 0) / Math.max(1, n);
  const yScale = Math.max(1, Math.sqrt(y.reduce((s, v) => s + (v - bias) ** 2, 0) / Math.max(1, n)));

  for (let epoch = 0; epoch < epochs; epoch++) {
    const gradW = new Array(d).fill(0);
    let gradB = 0;
    for (let i = 0; i < n; i++) {
      let pred = bias;
      for (let j = 0; j < d; j++) pred += weights[j] * X[i][j];
      const err = (pred - y[i]) / yScale;
      gradB += err;
      for (let j = 0; j < d; j++) {
        gradW[j] += err * X[i][j];
      }
    }
    const step = (lr * yScale) / Math.max(1, n);
    bias -= step * gradB;
    for (let j = 0; j < d; j++) {
      weights[j] -= step * (gradW[j] + (l2 * weights[j]) / yScale);
    }
  }

  return { weights, bias };
}

// ============================================================================
// Random Forest & Gradient Boosting
// ============================================================================

function trainRandomForest(
  X: number[][],
  y: number[],
  taskType: MLTaskType,
  numClasses: number,
  seed: number,
  nTrees = 28
): { forest: TreeNode[]; importances: number[] } {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const rng = createRng(seed);
  const featureSubsample = Math.max(1, Math.round(Math.sqrt(d)));
  const forest: TreeNode[] = [];
  const importances = new Array(d).fill(0);

  for (let t = 0; t < nTrees; t++) {
    const bootX: number[][] = [];
    const bootY: number[] = [];
    for (let i = 0; i < n; i++) {
      const idx = Math.floor(rng() * n);
      bootX.push(X[idx]);
      bootY.push(y[idx]);
    }
    const tree = trainDecisionTree(bootX, bootY, taskType, numClasses, {
      maxDepth: 6,
      minSamplesSplit: 5,
      featureSubsample,
      rng,
      importancesOut: importances,
    });
    forest.push(tree);
  }

  return { forest, importances };
}

function trainGradientBoosting(
  X: number[][],
  y: number[],
  taskType: MLTaskType,
  numClasses: number,
  nEstimators = 35,
  learningRate = 0.12
): {
  baseScore: number[];
  trees: TreeNode[][];
  importances: number[];
} {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  const importances = new Array(d).fill(0);

  if (taskType === 'regression') {
    const meanY = y.reduce((s, v) => s + v, 0) / Math.max(1, n);
    const preds = new Array(n).fill(meanY);
    const trees: TreeNode[][] = [];

    for (let m = 0; m < nEstimators; m++) {
      const residuals = y.map((yi, i) => yi - preds[i]);
      const tree = trainDecisionTree(X, residuals, 'regression', 1, {
        maxDepth: 3,
        minSamplesSplit: 6,
        importancesOut: importances,
      });
      trees.push([tree]);
      for (let i = 0; i < n; i++) {
        const leaf = evalTree(tree, X[i]);
        preds[i] += learningRate * (leaf.value ?? 0);
      }
    }
    return { baseScore: [meanY], trees, importances };
  }

  // Multi-class / Binary Gradient Boosting via log-odds residuals
  const counts = new Array(numClasses).fill(0);
  for (const yi of y) counts[yi]++;
  const baseScore = counts.map((c) => Math.log(Math.max(1e-4, c / Math.max(1, n))));
  const rawF = Array.from({ length: n }, () => [...baseScore]);
  const trees: TreeNode[][] = [];

  for (let m = 0; m < nEstimators; m++) {
    const stageTrees: TreeNode[] = [];
    const probs = rawF.map((logits) => softmax(logits));

    for (let c = 0; c < numClasses; c++) {
      const residuals = y.map((yi, i) => (yi === c ? 1 : 0) - probs[i][c]);
      const tree = trainDecisionTree(X, residuals, 'regression', 1, {
        maxDepth: 3,
        minSamplesSplit: 6,
        importancesOut: importances,
      });
      stageTrees.push(tree);
      for (let i = 0; i < n; i++) {
        const leaf = evalTree(tree, X[i]);
        rawF[i][c] += learningRate * (leaf.value ?? 0);
      }
    }
    trees.push(stageTrees);
  }

  return { baseScore, trees, importances };
}

// ============================================================================
// Payload Inference
// ============================================================================

function predictVector(payload: SerializedPayload, x: number[]): { value: number; probs?: number[] } {
  if (payload.taskType === 'regression') {
    if (payload.kind === 'linear_regression' && payload.weights && payload.biases) {
      let yHat = payload.biases[0];
      for (let j = 0; j < x.length; j++) yHat += payload.weights[0][j] * x[j];
      return { value: yHat };
    }
    if (payload.kind === 'decision_tree' && payload.tree) {
      return { value: evalTree(payload.tree, x).value ?? 0 };
    }
    if (payload.kind === 'random_forest' && payload.forest) {
      const sum = payload.forest.reduce((s, t) => s + (evalTree(t, x).value ?? 0), 0);
      return { value: sum / Math.max(1, payload.forest.length) };
    }
    if (payload.kind === 'gradient_boosting' && payload.gbTrees && payload.gbBaseScore) {
      let val = payload.gbBaseScore[0];
      const lr = payload.gbLearningRate ?? 0.12;
      for (const stage of payload.gbTrees) {
        val += lr * (evalTree(stage[0], x).value ?? 0);
      }
      return { value: val };
    }
    return { value: 0 };
  }

  // Classification
  const numClasses = payload.classLabels?.length ?? 2;
  if (payload.kind === 'logistic_regression' && payload.weights && payload.biases) {
    const logits = new Array(numClasses);
    for (let c = 0; c < numClasses; c++) {
      let z = payload.biases[c];
      for (let j = 0; j < x.length; j++) z += payload.weights[c][j] * x[j];
      logits[c] = z;
    }
    const probs = softmax(logits);
    let bestC = 0;
    for (let c = 1; c < numClasses; c++) if (probs[c] > probs[bestC]) bestC = c;
    return { value: bestC, probs };
  }

  if (payload.kind === 'decision_tree' && payload.tree) {
    const leaf = evalTree(payload.tree, x);
    const probs = leaf.classProbs ?? new Array(numClasses).fill(1 / numClasses);
    let bestC = 0;
    for (let c = 1; c < numClasses; c++) if (probs[c] > probs[bestC]) bestC = c;
    return { value: bestC, probs };
  }

  if (payload.kind === 'random_forest' && payload.forest) {
    const avg = new Array(numClasses).fill(0);
    for (const t of payload.forest) {
      const leaf = evalTree(t, x);
      const p = leaf.classProbs ?? new Array(numClasses).fill(1 / numClasses);
      for (let c = 0; c < numClasses; c++) avg[c] += p[c];
    }
    for (let c = 0; c < numClasses; c++) avg[c] /= Math.max(1, payload.forest.length);
    let bestC = 0;
    for (let c = 1; c < numClasses; c++) if (avg[c] > avg[bestC]) bestC = c;
    return { value: bestC, probs: avg };
  }

  if (payload.kind === 'gradient_boosting' && payload.gbTrees && payload.gbBaseScore) {
    const logits = [...payload.gbBaseScore];
    const lr = payload.gbLearningRate ?? 0.12;
    for (const stage of payload.gbTrees) {
      for (let c = 0; c < numClasses; c++) {
        logits[c] += lr * (evalTree(stage[c], x).value ?? 0);
      }
    }
    const probs = softmax(logits);
    let bestC = 0;
    for (let c = 1; c < numClasses; c++) if (probs[c] > probs[bestC]) bestC = c;
    return { value: bestC, probs };
  }

  return { value: 0, probs: new Array(numClasses).fill(1 / numClasses) };
}

// ============================================================================
// Metrics Evaluation
// ============================================================================

function computeClassificationMetrics(
  yTrue: number[],
  yPred: number[],
  probMatrix: number[][],
  classLabels: string[],
  positiveClassIdx: number
): ClassificationMetrics {
  const k = classLabels.length;
  const matrix = Array.from({ length: k }, () => new Array(k).fill(0));
  let correct = 0;
  for (let i = 0; i < yTrue.length; i++) {
    matrix[yTrue[i]][yPred[i]]++;
    if (yTrue[i] === yPred[i]) correct++;
  }
  const accuracy = yTrue.length > 0 ? correct / yTrue.length : 0;

  let precision = 0;
  let recall = 0;
  let f1Score = 0;

  if (k === 2) {
    const pos = positiveClassIdx;
    const neg = 1 - pos;
    const tp = matrix[pos][pos];
    const fp = matrix[neg][pos];
    const fn = matrix[pos][neg];
    precision = tp + fp > 0 ? tp / (tp + fp) : 0;
    recall = tp + fn > 0 ? tp / (tp + fn) : 0;
    f1Score = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  } else {
    // Macro average
    let pSum = 0;
    let rSum = 0;
    let fSum = 0;
    for (let c = 0; c < k; c++) {
      const tp = matrix[c][c];
      let fp = 0;
      let fn = 0;
      for (let other = 0; other < k; other++) {
        if (other !== c) {
          fp += matrix[other][c];
          fn += matrix[c][other];
        }
      }
      const p = tp + fp > 0 ? tp / (tp + fp) : 0;
      const r = tp + fn > 0 ? tp / (tp + fn) : 0;
      const f = p + r > 0 ? (2 * p * r) / (p + r) : 0;
      pSum += p;
      rSum += r;
      fSum += f;
    }
    precision = pSum / k;
    recall = rSum / k;
    f1Score = fSum / k;
  }

  let rocAuc: number | null = null;
  let rocCurve: { fpr: number; tpr: number }[] | undefined;

  if (k === 2 && yTrue.length > 4) {
    const pairs = yTrue
      .map((yt, i) => ({ isPos: yt === positiveClassIdx ? 1 : 0, score: probMatrix[i][positiveClassIdx] }))
      .sort((a, b) => b.score - a.score);
    const totalPos = pairs.filter((p) => p.isPos === 1).length;
    const totalNeg = pairs.length - totalPos;
    if (totalPos > 0 && totalNeg > 0) {
      const pts: { fpr: number; tpr: number }[] = [{ fpr: 0, tpr: 0 }];
      let tp = 0;
      let fp = 0;
      for (let i = 0; i < pairs.length; i++) {
        if (pairs[i].isPos === 1) tp++;
        else fp++;
        if (i === pairs.length - 1 || pairs[i].score !== pairs[i + 1].score) {
          pts.push({ fpr: fp / totalNeg, tpr: tp / totalPos });
        }
      }
      let auc = 0;
      for (let i = 1; i < pts.length; i++) {
        auc += ((pts[i].fpr - pts[i - 1].fpr) * (pts[i].tpr + pts[i - 1].tpr)) / 2;
      }
      rocAuc = Math.round(auc * 10000) / 10000;
      // Subsample curve to <= 30 points
      const step = Math.max(1, Math.floor(pts.length / 30));
      rocCurve = pts.filter((_, idx) => idx === 0 || idx === pts.length - 1 || idx % step === 0);
    }
  }

  return {
    accuracy: Math.round(accuracy * 10000) / 10000,
    precision: Math.round(precision * 10000) / 10000,
    recall: Math.round(recall * 10000) / 10000,
    f1Score: Math.round(f1Score * 10000) / 10000,
    rocAuc,
    confusionMatrix: { labels: classLabels, matrix },
    rocCurve,
  };
}

function computeRegressionMetrics(yTrue: number[], yPred: number[]): RegressionMetrics {
  const n = yTrue.length;
  if (n === 0) return { mae: 0, mse: 0, rmse: 0, r2: 0, residualsSample: [] };
  let absSum = 0;
  let sqSum = 0;
  const meanY = yTrue.reduce((s, v) => s + v, 0) / n;
  let totSS = 0;

  for (let i = 0; i < n; i++) {
    const err = yTrue[i] - yPred[i];
    absSum += Math.abs(err);
    sqSum += err * err;
    totSS += (yTrue[i] - meanY) ** 2;
  }
  const mae = absSum / n;
  const mse = sqSum / n;
  const rmse = Math.sqrt(mse);
  const r2 = totSS > 1e-12 ? 1 - sqSum / totSS : 0;

  const step = Math.max(1, Math.floor(n / 60));
  const residualsSample = yTrue
    .map((actual, i) => ({
      actual: Math.round(actual * 100) / 100,
      predicted: Math.round(yPred[i] * 100) / 100,
      residual: Math.round((actual - yPred[i]) * 100) / 100,
    }))
    .filter((_, i) => i % step === 0)
    .slice(0, 60);

  return {
    mae: Math.round(mae * 1000) / 1000,
    mse: Math.round(mse * 1000) / 1000,
    rmse: Math.round(rmse * 1000) / 1000,
    r2: Math.round(r2 * 10000) / 10000,
    residualsSample,
  };
}

// ============================================================================
// Core Training & Cross-Validation Orchestrator
// ============================================================================

const ALGORITHM_LABELS: Record<ModelAlgorithmId, string> = {
  logistic_regression: 'Logistic Regression',
  linear_regression: 'Ridge Linear Regression',
  decision_tree: 'Decision Tree (CART)',
  random_forest: 'Random Forest',
  gradient_boosting: 'Gradient Boosting',
};

function fitSingleAlgorithm(
  algorithm: ModelAlgorithmId,
  XTrain: number[][],
  yTrain: number[],
  taskType: MLTaskType,
  prep: PreprocessorState,
  classLabels: string[] | undefined,
  positiveClass: string | undefined,
  seed: number
): { payload: SerializedPayload; rawImportances: number[] } {
  const numClasses = classLabels?.length ?? 1;
  const d = prep.expandedFeatureNames.length;
  const backgroundMeans = new Array(d).fill(0);
  for (const row of XTrain) {
    for (let j = 0; j < d; j++) backgroundMeans[j] += row[j];
  }
  for (let j = 0; j < d; j++) backgroundMeans[j] /= Math.max(1, XTrain.length);
  const bgStep = Math.max(1, Math.floor(XTrain.length / 25));
  const backgroundRows = XTrain.filter((_, i) => i % bgStep === 0).slice(0, 25);

  if (algorithm === 'logistic_regression') {
    const { weights, biases } = trainLogisticRegression(XTrain, yTrain, numClasses);
    const rawImportances = new Array(d).fill(0);
    for (let j = 0; j < d; j++) {
      let s = 0;
      for (let c = 0; c < numClasses; c++) s += Math.abs(weights[c][j]);
      rawImportances[j] = s / numClasses;
    }
    return {
      payload: {
        kind: algorithm,
        taskType,
        classLabels,
        positiveClass,
        expandedFeatureNames: prep.expandedFeatureNames,
        originalFeatureMap: prep.originalFeatureMap,
        backgroundMeans,
        backgroundRows,
        weights,
        biases,
      },
      rawImportances,
    };
  }

  if (algorithm === 'linear_regression') {
    const { weights, bias } = trainLinearRegression(XTrain, yTrain);
    const rawImportances = weights.map((w) => Math.abs(w));
    return {
      payload: {
        kind: algorithm,
        taskType,
        expandedFeatureNames: prep.expandedFeatureNames,
        originalFeatureMap: prep.originalFeatureMap,
        backgroundMeans,
        backgroundRows,
        weights: [weights],
        biases: [bias],
      },
      rawImportances,
    };
  }

  if (algorithm === 'decision_tree') {
    const rawImportances = new Array(d).fill(0);
    const tree = trainDecisionTree(XTrain, yTrain, taskType, numClasses, {
      maxDepth: 6,
      minSamplesSplit: 6,
      importancesOut: rawImportances,
    });
    return {
      payload: {
        kind: algorithm,
        taskType,
        classLabels,
        positiveClass,
        expandedFeatureNames: prep.expandedFeatureNames,
        originalFeatureMap: prep.originalFeatureMap,
        backgroundMeans,
        backgroundRows,
        tree,
      },
      rawImportances,
    };
  }

  if (algorithm === 'random_forest') {
    const { forest, importances } = trainRandomForest(XTrain, yTrain, taskType, numClasses, seed, 28);
    return {
      payload: {
        kind: algorithm,
        taskType,
        classLabels,
        positiveClass,
        expandedFeatureNames: prep.expandedFeatureNames,
        originalFeatureMap: prep.originalFeatureMap,
        backgroundMeans,
        backgroundRows,
        forest,
      },
      rawImportances: importances,
    };
  }

  // Gradient Boosting
  const { baseScore, trees, importances } = trainGradientBoosting(XTrain, yTrain, taskType, numClasses, 32, 0.12);
  return {
    payload: {
      kind: 'gradient_boosting',
      taskType,
      classLabels,
      positiveClass,
      expandedFeatureNames: prep.expandedFeatureNames,
      originalFeatureMap: prep.originalFeatureMap,
      backgroundMeans,
      backgroundRows,
      gbBaseScore: baseScore,
      gbLearningRate: 0.12,
      gbTrees: trees,
    },
    rawImportances: importances,
  };
}

export function trainPredictiveModels(params: {
  datasetId: string;
  datasetName: string;
  rows: DataRow[];
  targetColumn: string;
  featureColumns: string[];
  taskType: MLTaskType;
  algorithms: ModelAlgorithmId[];
  testSplitRatio: number;
  cvFolds: number;
  seed: number;
}): {
  models: TrainedModelArtifact[];
  bestModelId: string;
  leakageNotes: string[];
} {
  const {
    datasetId,
    datasetName,
    rows,
    targetColumn,
    featureColumns,
    taskType,
    algorithms,
    testSplitRatio,
    cvFolds,
    seed,
  } = params;

  // Filter rows where target is non-missing
  const validRows = rows.filter((r) => !isMissing(r[targetColumn]));
  if (validRows.length < 20) {
    throw new Error('At least 20 valid non-missing target rows are required to train models.');
  }

  // Determine feature types from valid rows (only type detection; numeric stats are fit inside train split!)
  const numericFeatures: string[] = [];
  const categoricalFeatures: string[] = [];
  for (const col of featureColumns) {
    if (col === targetColumn) continue;
    const vals = validRows.map((r) => r[col]).filter((v) => !isMissing(v));
    if (vals.length === 0) continue;
    const numCount = vals.filter((v) => parseNumeric(v) !== null).length;
    if (numCount / vals.length >= 0.8) numericFeatures.push(col);
    else categoricalFeatures.push(col);
  }
  const cleanFeatureCols = [...numericFeatures, ...categoricalFeatures];
  if (cleanFeatureCols.length === 0) {
    throw new Error('No usable feature columns remain after excluding the target column.');
  }

  // Encode target
  let yEncoded: number[] = [];
  let classLabels: string[] | undefined;
  let positiveClass: string | undefined;
  let positiveClassIdx = 1;

  if (taskType === 'classification') {
    const rawLabels = validRows.map((r) => String(r[targetColumn]));
    const counts = new Map<string, number>();
    for (const l of rawLabels) counts.set(l, (counts.get(l) ?? 0) + 1);
    classLabels = Array.from(counts.keys()).sort();
    if (classLabels.length < 2) {
      throw new Error('Classification requires at least 2 distinct target classes.');
    }
    if (classLabels.length > 15) {
      throw new Error(
        `Target "${targetColumn}" has ${classLabels.length} unique categories. Consider Regression or grouping rare classes.`
      );
    }
    // Pick minority or semantic positive label for binary ROC-AUC
    if (classLabels.length === 2) {
      const semanticPos = classLabels.find((l) =>
        /churn|flag|yes|true|1|readmit|left|positive|high|fraud/i.test(l)
      );
      positiveClass =
        semanticPos ??
        (counts.get(classLabels[0])! <= counts.get(classLabels[1])! ? classLabels[0] : classLabels[1]);
      positiveClassIdx = classLabels.indexOf(positiveClass);
    }
    yEncoded = rawLabels.map((l) => classLabels!.indexOf(l));
  } else {
    const filteredPairs: { row: DataRow; y: number }[] = [];
    for (const r of validRows) {
      const n = parseNumeric(r[targetColumn]);
      if (n !== null) filteredPairs.push({ row: r, y: n });
    }
    if (filteredPairs.length < 20) {
      throw new Error('Regression requires at least 20 rows with numeric target values.');
    }
    validRows.splice(0, validRows.length, ...filteredPairs.map((p) => p.row));
    yEncoded = filteredPairs.map((p) => p.y);
  }

  // Shuffled train / test split
  const shuffled = shuffleIndices(validRows.length, seed);
  const testCount = Math.max(5, Math.round(validRows.length * testSplitRatio));
  const splitPoint = validRows.length - testCount;
  const trainIdx = shuffled.slice(0, splitPoint);
  const testIdx = shuffled.slice(splitPoint);

  const trainRows = trainIdx.map((i) => validRows[i]);
  const testRows = testIdx.map((i) => validRows[i]);
  const yTrain = trainIdx.map((i) => yEncoded[i]);
  const yTest = testIdx.map((i) => yEncoded[i]);

  // Fit preprocessor strictly on trainRows to prevent data leakage
  const prep = fitPreprocessor(trainRows, cleanFeatureCols, numericFeatures, categoricalFeatures);
  const XTrain = transformRows(trainRows, prep);
  const XTest = transformRows(testRows, prep);

  const models: TrainedModelArtifact[] = [];

  for (const algo of algorithms) {
    if (taskType === 'classification' && algo === 'linear_regression') continue;
    if (taskType === 'regression' && algo === 'logistic_regression') continue;

    const { payload, rawImportances } = fitSingleAlgorithm(
      algo,
      XTrain,
      yTrain,
      taskType,
      prep,
      classLabels,
      positiveClass,
      seed
    );

    // Aggregate expanded importances back to original feature columns
    const origImp = new Array(cleanFeatureCols.length).fill(0);
    for (let j = 0; j < rawImportances.length; j++) {
      const origIdx = prep.originalFeatureMap[j];
      if (origIdx >= 0) origImp[origIdx] += rawImportances[j];
    }
    const maxImp = Math.max(1e-9, ...origImp);

    // Directional correlation with target on training set
    const featureImportances: FeatureImportanceItem[] = cleanFeatureCols
      .map((feat, idx) => {
        let dir = 0;
        if (numericFeatures.includes(feat)) {
          const xs = trainRows.map((r) => parseNumeric(r[feat]) ?? prep.imputedNumerics[feat]);
          const ys = yTrain.map((v) => (taskType === 'classification' ? (v === positiveClassIdx ? 1 : 0) : v));
          const mx = xs.reduce((s, a) => s + a, 0) / xs.length;
          const my = ys.reduce((s, a) => s + a, 0) / ys.length;
          let num = 0;
          let dx = 0;
          let dy = 0;
          for (let i = 0; i < xs.length; i++) {
            num += (xs[i] - mx) * (ys[i] - my);
            dx += (xs[i] - mx) ** 2;
            dy += (ys[i] - my) ** 2;
          }
          dir = dx * dy > 1e-12 ? num / Math.sqrt(dx * dy) : 0;
        }
        return {
          feature: feat,
          importance: Math.round((origImp[idx] / maxImp) * 10000) / 10000,
          signedDirection: Math.round(dir * 1000) / 1000,
        };
      })
      .sort((a, b) => b.importance - a.importance);

    // Evaluate on held-out test set
    let classificationMetrics: ClassificationMetrics | undefined;
    let regressionMetrics: RegressionMetrics | undefined;

    if (taskType === 'classification' && classLabels) {
      const yPred: number[] = [];
      const probMatrix: number[][] = [];
      for (let i = 0; i < XTest.length; i++) {
        const res = predictVector(payload, XTest[i]);
        yPred.push(res.value);
        probMatrix.push(res.probs ?? new Array(classLabels.length).fill(1 / classLabels.length));
      }
      classificationMetrics = computeClassificationMetrics(
        yTest,
        yPred,
        probMatrix,
        classLabels,
        positiveClassIdx
      );
    } else {
      const yPred = XTest.map((x) => predictVector(payload, x).value);
      regressionMetrics = computeRegressionMetrics(yTest, yPred);
    }

    // K-fold CV on training split (fitting preprocessor per fold to keep zero leakage!)
    const folds = Math.max(2, Math.min(cvFolds, 5, Math.floor(trainRows.length / 6)));
    const foldScores: number[] = [];
    for (let f = 0; f < folds; f++) {
      const valFoldRows: DataRow[] = [];
      const trFoldRows: DataRow[] = [];
      const valFoldY: number[] = [];
      const trFoldY: number[] = [];
      for (let i = 0; i < trainRows.length; i++) {
        if (i % folds === f) {
          valFoldRows.push(trainRows[i]);
          valFoldY.push(yTrain[i]);
        } else {
          trFoldRows.push(trainRows[i]);
          trFoldY.push(yTrain[i]);
        }
      }
      const foldPrep = fitPreprocessor(trFoldRows, cleanFeatureCols, numericFeatures, categoricalFeatures);
      const foldXTr = transformRows(trFoldRows, foldPrep);
      const foldXVal = transformRows(valFoldRows, foldPrep);
      const { payload: foldPayload } = fitSingleAlgorithm(
        algo,
        foldXTr,
        trFoldY,
        taskType,
        foldPrep,
        classLabels,
        positiveClass,
        seed + f + 1
      );
      if (taskType === 'classification') {
        let ok = 0;
        for (let i = 0; i < foldXVal.length; i++) {
          if (predictVector(foldPayload, foldXVal[i]).value === valFoldY[i]) ok++;
        }
        foldScores.push(ok / Math.max(1, foldXVal.length));
      } else {
        const preds = foldXVal.map((x) => predictVector(foldPayload, x).value);
        foldScores.push(computeRegressionMetrics(valFoldY, preds).r2);
      }
    }
    const cvMean = foldScores.reduce((s, v) => s + v, 0) / Math.max(1, foldScores.length);
    const cvStd = Math.sqrt(
      foldScores.reduce((s, v) => s + (v - cvMean) ** 2, 0) / Math.max(1, foldScores.length)
    );

    const limitations: string[] = [
      `Trained on ${trainRows.length} rows and evaluated on ${testRows.length} held-out rows; generalization outside the observed feature range is uncertain.`,
      'Model captures statistical associations in the sample data, not causal mechanisms.',
    ];
    if (algo === 'logistic_regression' || algo === 'linear_regression') {
      limitations.push('Linear model assumes additive, monotonic feature effects unless nonlinear interactions are engineered.');
    } else if (algo === 'decision_tree') {
      limitations.push('Single decision trees create axis-aligned step boundaries and can exhibit higher variance than ensembles.');
    }
    if (validRows.length < 250) {
      limitations.push(`Modest dataset size (${validRows.length} rows) increases variance across cross-validation folds.`);
    }

    models.push({
      id: `mdl_${algo}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: `${ALGORITHM_LABELS[algo]} (${targetColumn})`,
      datasetId,
      datasetName,
      algorithm: algo,
      algorithmLabel: ALGORITHM_LABELS[algo],
      taskType,
      targetColumn,
      featureColumns: cleanFeatureCols,
      numericFeatures,
      categoricalFeatures,
      positiveClass,
      classLabels,
      testSplitRatio,
      cvFolds: folds,
      cvScoreMean: Math.round(cvMean * 10000) / 10000,
      cvScoreStd: Math.round(cvStd * 10000) / 10000,
      cvMetricName: taskType === 'classification' ? 'Accuracy' : 'R²',
      trainRows: trainRows.length,
      testRows: testRows.length,
      classificationMetrics,
      regressionMetrics,
      featureImportances,
      limitations,
      preprocessingSummary: {
        imputedNumerics: prep.imputedNumerics,
        imputedCategoricals: prep.imputedCategoricals,
        scalers: prep.scalers,
        encodedCategories: prep.encodedCategories,
      },
      serializedModel: payload,
      createdAt: new Date().toISOString(),
    });
  }

  // Pick best model by F1/Accuracy or R²
  let best = models[0];
  for (const m of models) {
    if (taskType === 'classification') {
      const scoreM = (m.classificationMetrics?.f1Score ?? 0) + (m.classificationMetrics?.accuracy ?? 0);
      const scoreB = (best.classificationMetrics?.f1Score ?? 0) + (best.classificationMetrics?.accuracy ?? 0);
      if (scoreM > scoreB) best = m;
    } else {
      if ((m.regressionMetrics?.r2 ?? -999) > (best.regressionMetrics?.r2 ?? -999)) best = m;
    }
  }

  return {
    models,
    bestModelId: best?.id ?? '',
    leakageNotes: [
      'Train/test split performed prior to any preprocessing.',
      'Median/mode imputers, z-score scalers, and one-hot category vocabularies were fitted exclusively on the training partition.',
      `Cross-validation (${cvFolds}-fold) re-fitted preprocessing inside every fold independently.`,
    ],
  };
}

// ============================================================================
// Single Record Prediction + Local SHAP Attribution
// ============================================================================

export function predictWithModel(
  model: TrainedModelArtifact,
  inputRow: Record<string, string | number | boolean | null>
): PredictionResponse {
  const payload = model.serializedModel as SerializedPayload;
  const prep: PreprocessorState = {
    numericFeatures: model.numericFeatures,
    categoricalFeatures: model.categoricalFeatures,
    imputedNumerics: model.preprocessingSummary.imputedNumerics,
    imputedCategoricals: model.preprocessingSummary.imputedCategoricals,
    scalers: model.preprocessingSummary.scalers,
    encodedCategories: model.preprocessingSummary.encodedCategories,
    expandedFeatureNames: payload.expandedFeatureNames,
    originalFeatureMap: payload.originalFeatureMap,
  };

  const [xVec] = transformRows([inputRow], prep);
  const pred = predictVector(payload, xVec);

  const targetClassIdx =
    model.taskType === 'classification' && model.classLabels && model.positiveClass
      ? Math.max(0, model.classLabels.indexOf(model.positiveClass))
      : 0;

  const evalScalar = (vec: number[]): number => {
    const r = predictVector(payload, vec);
    if (model.taskType === 'regression') return r.value;
    return r.probs ? r.probs[targetClassIdx] : 0;
  };

  const bgRows = payload.backgroundRows.length > 0 ? payload.backgroundRows : [payload.backgroundMeans];
  const baseValue = bgRows.reduce((s, b) => s + evalScalar(b), 0) / bgRows.length;
  const currentScalar = evalScalar(xVec);

  // Interventional Shapley approximation per original feature
  const origShap = new Array(model.featureColumns.length).fill(0);

  if (
    (payload.kind === 'linear_regression' || payload.kind === 'logistic_regression') &&
    payload.weights
  ) {
    // Exact linear Shapley in standardized/log-odds space scaled cleanly to output delta
    const w =
      payload.kind === 'linear_regression'
        ? payload.weights[0]
        : payload.weights[targetClassIdx];
    const rawContribs = xVec.map((xi, j) => w[j] * (xi - payload.backgroundMeans[j]));
    const sumRaw = rawContribs.reduce((s, c) => s + c, 0);
    const delta = currentScalar - baseValue;
    const scale = Math.abs(sumRaw) > 1e-8 ? delta / sumRaw : 1;
    for (let j = 0; j < rawContribs.length; j++) {
      const origIdx = payload.originalFeatureMap[j];
      if (origIdx >= 0) origShap[origIdx] += rawContribs[j] * scale;
    }
  } else {
    // Tree / Ensemble: Average marginal contribution (averaging baseline-to-instance and instance-to-baseline sweeps across background samples)
    for (let fIdx = 0; fIdx < model.featureColumns.length; fIdx++) {
      const expandedColsForFeat: number[] = [];
      for (let j = 0; j < payload.originalFeatureMap.length; j++) {
        if (payload.originalFeatureMap[j] === fIdx) expandedColsForFeat.push(j);
      }
      let contribSum = 0;
      const sampleCount = Math.min(12, bgRows.length);
      for (let b = 0; b < sampleCount; b++) {
        const bg = bgRows[b];
        // Forward: bg with fIdx set to xVec
        const bgPlus = [...bg];
        for (const j of expandedColsForFeat) bgPlus[j] = xVec[j];
        const forward = evalScalar(bgPlus) - evalScalar(bg);

        // Backward: xVec with fIdx set to bg
        const xMinus = [...xVec];
        for (const j of expandedColsForFeat) xMinus[j] = bg[j];
        const backward = currentScalar - evalScalar(xMinus);

        contribSum += 0.5 * (forward + backward);
      }
      origShap[fIdx] = contribSum / Math.max(1, sampleCount);
    }
    // Additive normalization so contributions sum strictly to (currentScalar - baseValue)
    const sumShap = origShap.reduce((s, v) => s + v, 0);
    const targetDelta = currentScalar - baseValue;
    if (Math.abs(sumShap) > 1e-9) {
      const factor = targetDelta / sumShap;
      for (let i = 0; i < origShap.length; i++) origShap[i] *= factor;
    }
  }

  const shapContributions = model.featureColumns
    .map((feature, idx) => {
      const rawVal = inputRow[feature];
      const safeVal: string | number | null =
        typeof rawVal === 'boolean' ? String(rawVal) : (rawVal ?? null);
      return {
        feature,
        rawValue: safeVal,
        contribution: Math.round(origShap[idx] * 10000) / 10000,
      };
    })
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));

  const topDrivers = shapContributions.slice(0, 3);
  const driverText = topDrivers
    .map(
      (d) =>
        `"${d.feature}" (${d.rawValue ?? 'missing'}, ${d.contribution >= 0 ? '+' : ''}${d.contribution.toFixed(3)})`
    )
    .join(', ');

  if (model.taskType === 'classification' && model.classLabels) {
    const predictedLabel = model.classLabels[pred.value] ?? model.classLabels[0];
    const probs = pred.probs ?? new Array(model.classLabels.length).fill(1 / model.classLabels.length);
    const classProbabilities = model.classLabels.map((label, i) => ({
      label,
      probability: Math.round(probs[i] * 10000) / 10000,
    }));
    const targetProb = probs[targetClassIdx];
    const plainLanguageExplanation = `Model predicts "${predictedLabel}" (${(probs[pred.value] * 100).toFixed(1)}% confidence; P(${model.positiveClass ?? predictedLabel}) = ${(targetProb * 100).toFixed(1)}% vs baseline ${(baseValue * 100).toFixed(1)}%). Primary contributing inputs: ${driverText}.`;
    return {
      predictedValue: predictedLabel,
      probability: Math.round(targetProb * 10000) / 10000,
      classProbabilities,
      shapContributions,
      baseValue: Math.round(baseValue * 10000) / 10000,
      plainLanguageExplanation,
    };
  }

  const predNum = Math.round(pred.value * 1000) / 1000;
  const plainLanguageExplanation = `Model predicts ${model.targetColumn} = ${predNum} (vs training baseline ${baseValue.toFixed(2)}). Largest shifts came from ${driverText}.`;
  return {
    predictedValue: predNum,
    shapContributions,
    baseValue: Math.round(baseValue * 1000) / 1000,
    plainLanguageExplanation,
  };
}

// ============================================================================
// Global & Local Explainability Report (Module 5)
// ============================================================================

export function computeExplainability(
  model: TrainedModelArtifact,
  rows: DataRow[]
): ExplainabilityResult {
  const sampleStep = Math.max(1, Math.floor(rows.length / 30));
  const evalRows = rows.filter((_, i) => i % sampleStep === 0).slice(0, 30);

  const absTotals: Record<string, number> = {};
  for (const f of model.featureColumns) absTotals[f] = 0;

  const sampleExplanations = evalRows.map((row, idx) => {
    const res = predictWithModel(model, row);
    for (const c of res.shapContributions) {
      absTotals[c.feature] = (absTotals[c.feature] ?? 0) + Math.abs(c.contribution);
    }
    const rawTarget = row[model.targetColumn];
    return {
      rowIndex: idx * sampleStep,
      actualTarget: typeof rawTarget === 'boolean' ? String(rawTarget) : (rawTarget ?? null),
      predictedValue: res.predictedValue,
      probability: res.probability,
      baseValue: res.baseValue,
      contributions: res.shapContributions.map((c) => ({
        feature: c.feature,
        value: c.rawValue,
        shapValue: c.contribution,
      })),
      narrative: res.plainLanguageExplanation,
    };
  });

  const impMap = new Map(model.featureImportances.map((f) => [f.feature, f]));
  const globalFeatures = model.featureColumns
    .map((feature) => {
      const meanAbsShap =
        evalRows.length > 0 ? Math.round((absTotals[feature] / evalRows.length) * 10000) / 10000 : 0;
      const imp = impMap.get(feature);
      const dir = imp?.signedDirection ?? 0;
      const dirText =
        Math.abs(dir) < 0.08
          ? 'non-linear or mixed association'
          : dir > 0
          ? 'generally moves predictions upward as values increase'
          : 'generally moves predictions downward as values increase';
      return {
        feature,
        meanAbsShap,
        modelImportance: imp?.importance ?? 0,
        directionCorrelation: dir,
        summaryText: `Mean |SHAP| impact of ${meanAbsShap.toFixed(4)}; ${dirText} (r = ${dir.toFixed(2)}).`,
      };
    })
    .sort((a, b) => b.meanAbsShap - a.meanAbsShap);

  return {
    modelId: model.id,
    modelName: model.name,
    globalFeatures,
    sampleExplanations: sampleExplanations.slice(0, 12),
    causationDisclaimer:
      'Important: Feature importance and SHAP attributions quantify how inputs influence this statistical model’s predictions. They reflect observational correlation in the training data and do NOT prove cause-and-effect relationships.',
  };
}
