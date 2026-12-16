import { AnomalyAlgorithm, AnomalyRecord, AnomalyResult, DataRow } from '../types/nexus';
import { buildHistogram } from './eda';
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

interface IsoNode {
  size: number;
  splitFeature?: number;
  splitValue?: number;
  left?: IsoNode;
  right?: IsoNode;
}

function cFactor(n: number): number {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  return 2 * (Math.log(n - 1) + 0.5772156649) - (2 * (n - 1)) / n;
}

function buildIsoTree(data: number[][], depth: number, maxDepth: number, rng: () => number): IsoNode {
  const n = data.length;
  if (depth >= maxDepth || n <= 1) return { size: n };
  const d = data[0].length;
  const f = Math.floor(rng() * d);
  let min = data[0][f];
  let max = data[0][f];
  for (let i = 1; i < n; i++) {
    if (data[i][f] < min) min = data[i][f];
    if (data[i][f] > max) max = data[i][f];
  }
  if (Math.abs(max - min) < 1e-9) return { size: n };
  const splitValue = min + rng() * (max - min);
  const leftData: number[][] = [];
  const rightData: number[][] = [];
  for (const row of data) {
    if (row[f] < splitValue) leftData.push(row);
    else rightData.push(row);
  }
  return {
    size: n,
    splitFeature: f,
    splitValue,
    left: buildIsoTree(leftData, depth + 1, maxDepth, rng),
    right: buildIsoTree(rightData, depth + 1, maxDepth, rng),
  };
}

function pathLength(x: number[], node: IsoNode, depth: number): number {
  if (!node.left || !node.right || node.splitFeature === undefined || node.splitValue === undefined) {
    return depth + cFactor(node.size);
  }
  if (x[node.splitFeature] < node.splitValue) return pathLength(x, node.left, depth + 1);
  return pathLength(x, node.right, depth + 1);
}

// Fast 2D PCA for anomaly scatter plot
export function project2D(X: number[][]): { coords: [number, number][]; varianceExplained: [number, number] } {
  const n = X.length;
  const d = X[0]?.length ?? 0;
  if (n === 0 || d === 0) return { coords: [], varianceExplained: [0, 0] };
  if (d === 1) return { coords: X.map((r) => [r[0], 0]), varianceExplained: [100, 0] };

  // Covariance matrix (d x d)
  const cov = Array.from({ length: d }, () => new Array(d).fill(0));
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < d; a++) {
      for (let b = a; b < d; b++) {
        cov[a][b] += X[i][a] * X[i][b];
      }
    }
  }
  const denom = Math.max(1, n - 1);
  let totalVar = 0;
  for (let a = 0; a < d; a++) {
    for (let b = a; b < d; b++) {
      cov[a][b] /= denom;
      cov[b][a] = cov[a][b];
    }
    totalVar += cov[a][a];
  }

  const powerIteration = (mat: number[][]): { vec: number[]; eig: number } => {
    let v = Array.from({ length: d }, (_, i) => ((i % 2 === 0 ? 1 : -0.7) / Math.sqrt(d)));
    for (let iter = 0; iter < 35; iter++) {
      const next = new Array(d).fill(0);
      for (let r = 0; r < d; r++) {
        for (let c = 0; c < d; c++) next[r] += mat[r][c] * v[c];
      }
      const norm = Math.sqrt(next.reduce((s, val) => s + val * val, 0));
      if (norm < 1e-12) break;
      v = next.map((val) => val / norm);
    }
    const mv = new Array(d).fill(0);
    for (let r = 0; r < d; r++) for (let c = 0; c < d; c++) mv[r] += mat[r][c] * v[c];
    const eig = v.reduce((s, val, idx) => s + val * mv[idx], 0);
    return { vec: v, eig: Math.max(0, eig) };
  };

  const pc1 = powerIteration(cov);
  // Deflate covariance matrix
  const cov2 = cov.map((row, r) => row.map((val, c) => val - pc1.eig * pc1.vec[r] * pc1.vec[c]));
  const pc2 = powerIteration(cov2);

  const coords: [number, number][] = X.map((row) => [
    row.reduce((s, v, j) => s + v * pc1.vec[j], 0),
    row.reduce((s, v, j) => s + v * pc2.vec[j], 0),
  ]);

  const v1 = totalVar > 1e-9 ? Math.round((pc1.eig / totalVar) * 1000) / 10 : 50;
  const v2 = totalVar > 1e-9 ? Math.round((pc2.eig / totalVar) * 1000) / 10 : 25;
  return { coords, varianceExplained: [v1, v2] };
}

export function detectAnomalies(params: {
  rows: DataRow[];
  columns: string[];
  algorithm: AnomalyAlgorithm;
  contamination: number; // e.g., 0.05
  seed?: number;
}): AnomalyResult {
  const { rows, columns, algorithm, contamination, seed = 42 } = params;

  // Select numeric columns
  const numericCols = columns.filter((c) => {
    const vals = rows.map((r) => r[c]).filter((v) => !isMissing(v));
    if (vals.length === 0) return false;
    return vals.filter((v) => parseNumeric(v) !== null).length / vals.length >= 0.85;
  });

  if (numericCols.length === 0) {
    throw new Error('Anomaly detection requires at least one numeric feature column.');
  }

  // Standardize features (median-imputed)
  const rawMatrix: number[][] = rows.map(() => new Array(numericCols.length).fill(0));
  const stats: { mean: number; std: number; median: number }[] = [];

  for (let cIdx = 0; cIdx < numericCols.length; cIdx++) {
    const col = numericCols[cIdx];
    const valid = rows.map((r) => parseNumeric(r[col])).filter((v): v is number => v !== null);
    const sorted = [...valid].sort((a, b) => a - b);
    const med = sorted.length > 0 ? quantile(sorted, 0.5) : 0;
    const filled = rows.map((r) => parseNumeric(r[col]) ?? med);
    const mean = filled.reduce((s, x) => s + x, 0) / Math.max(1, filled.length);
    const std = Math.sqrt(
      filled.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, filled.length - 1)
    );
    const safeStd = std > 1e-8 ? std : 1;
    stats.push({ mean, std: safeStd, median: med });
    for (let i = 0; i < rows.length; i++) {
      rawMatrix[i][cIdx] = (filled[i] - mean) / safeStd;
    }
  }

  const n = rawMatrix.length;
  let scores = new Array(n).fill(0);

  if (algorithm === 'isolation_forest') {
    const rng = createRng(seed);
    const nTrees = 80;
    const sampleSize = Math.min(256, n);
    const maxDepth = Math.ceil(Math.log2(Math.max(2, sampleSize)));
    const forest: IsoNode[] = [];
    for (let t = 0; t < nTrees; t++) {
      const sample: number[][] = [];
      for (let i = 0; i < sampleSize; i++) {
        sample.push(rawMatrix[Math.floor(rng() * n)]);
      }
      forest.push(buildIsoTree(sample, 0, maxDepth, rng));
    }
    const cPsi = Math.max(1e-6, cFactor(sampleSize));
    scores = rawMatrix.map((x) => {
      const avgPath = forest.reduce((s, tree) => s + pathLength(x, tree, 0), 0) / nTrees;
      return Math.pow(2, -avgPath / cPsi);
    });
  } else if (algorithm === 'lof') {
    const k = Math.max(3, Math.min(12, n - 1));
    const distMat: number[][] = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let sq = 0;
        for (let d = 0; d < numericCols.length; d++) {
          const diff = rawMatrix[i][d] - rawMatrix[j][d];
          sq += diff * diff;
        }
        const dist = Math.sqrt(sq);
        distMat[i][j] = dist;
        distMat[j][i] = dist;
      }
    }
    const kDist = new Array(n).fill(0);
    const kNeighbors: number[][] = new Array(n);
    for (let i = 0; i < n; i++) {
      const sorted = distMat[i]
        .map((dist, idx) => ({ dist, idx }))
        .filter((x) => x.idx !== i)
        .sort((a, b) => a.dist - b.dist);
      kDist[i] = sorted[k - 1].dist;
      kNeighbors[i] = sorted.slice(0, k).map((x) => x.idx);
    }
    const lrd = new Array(n).fill(1);
    for (let i = 0; i < n; i++) {
      let sumReach = 0;
      for (const nb of kNeighbors[i]) {
        sumReach += Math.max(kDist[nb], distMat[i][nb]);
      }
      lrd[i] = sumReach > 1e-9 ? k / sumReach : 1;
    }
    const rawLof = new Array(n).fill(1);
    for (let i = 0; i < n; i++) {
      let sumRatio = 0;
      for (const nb of kNeighbors[i]) sumRatio += lrd[nb] / Math.max(1e-9, lrd[i]);
      rawLof[i] = sumRatio / k;
    }
    // Map LOF (>=1 normal, >1.5 outlier) smoothly to [0,1]
    scores = rawLof.map((v) => 1 / (1 + Math.exp(-2.2 * (v - 1.35))));
  } else {
    // Statistical Robust Z-score / Mahalanobis-diagonal L2 + max-Z composite
    scores = rawMatrix.map((x) => {
      const maxZ = Math.max(...x.map((v) => Math.abs(v)));
      const rmsZ = Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
      const composite = 0.6 * maxZ + 0.4 * rmsZ;
      return 1 / (1 + Math.exp(-1.5 * (composite - 2.3)));
    });
  }

  const sortedScores = [...scores].sort((a, b) => a - b);
  const threshold = quantile(sortedScores, 1 - contamination);
  const { coords } = project2D(rawMatrix);

  const records: AnomalyRecord[] = rows.map((row, idx) => {
    const score = Math.round(scores[idx] * 10000) / 10000;
    const isAnomaly = score >= threshold;
    // Identify top deviating feature
    let worstCol = numericCols[0];
    let worstZ = 0;
    for (let c = 0; c < numericCols.length; c++) {
      const z = rawMatrix[idx][c];
      if (Math.abs(z) > Math.abs(worstZ)) {
        worstZ = z;
        worstCol = numericCols[c];
      }
    }
    const reason = isAnomaly
      ? `Extreme deviation in "${worstCol}" (${worstZ >= 0 ? '+' : ''}${worstZ.toFixed(2)}σ from mean)`
      : `Within nominal multivariate distribution (peak ${worstZ >= 0 ? '+' : ''}${worstZ.toFixed(2)}σ)`;

    return {
      rowIndex: idx,
      score,
      isAnomaly,
      reason,
      row,
      projectionX: Math.round((coords[idx]?.[0] ?? 0) * 1000) / 1000,
      projectionY: Math.round((coords[idx]?.[1] ?? 0) * 1000) / 1000,
    };
  });

  const anomalyRecords = records.filter((r) => r.isAnomaly);
  const normalRecords = records.filter((r) => !r.isAnomaly);

  const featureDeviationSummary = numericCols
    .map((feat, cIdx) => {
      const meanNorm =
        normalRecords.length > 0
          ? normalRecords.reduce(
              (s, r) => s + (parseNumeric(r.row[feat]) ?? stats[cIdx].median),
              0
            ) / normalRecords.length
          : stats[cIdx].mean;
      const meanAnom =
        anomalyRecords.length > 0
          ? anomalyRecords.reduce(
              (s, r) => s + (parseNumeric(r.row[feat]) ?? stats[cIdx].median),
              0
            ) / anomalyRecords.length
          : stats[cIdx].mean;
      const zShift = (meanAnom - meanNorm) / stats[cIdx].std;
      return {
        feature: feat,
        meanNormal: Math.round(meanNorm * 100) / 100,
        meanAnomaly: Math.round(meanAnom * 100) / 100,
        zShift: Math.round(zShift * 100) / 100,
      };
    })
    .sort((a, b) => Math.abs(b.zShift) - Math.abs(a.zShift));

  const algoNames: Record<AnomalyAlgorithm, string> = {
    isolation_forest: 'Isolation Forest (80 Trees)',
    lof: 'Local Outlier Factor (k-NN Density)',
    statistical_zscore: 'Multivariate Statistical Z-Score',
  };

  return {
    algorithm,
    algorithmLabel: algoNames[algorithm],
    contamination,
    totalRows: n,
    anomalyCount: anomalyRecords.length,
    anomalyPct: Math.round((anomalyRecords.length / Math.max(1, n)) * 1000) / 10,
    scoreThreshold: Math.round(threshold * 10000) / 10000,
    featureColumns: numericCols,
    records: [...records].sort((a, b) => b.score - a.score),
    scoreDistribution: buildHistogram(scores, 12),
    featureDeviationSummary,
  };
}
