import { ClusterProfile, ClusteringAlgorithm, ClusteringResult, DataRow } from '../types/nexus';
import { project2D } from './anomaly';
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

function sqDist(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return s;
}

function runKMeans(
  X: number[][],
  k: number,
  seed: number
): { assignments: number[]; centroids: number[][]; inertia: number } {
  const n = X.length;
  const d = X[0].length;
  const rng = createRng(seed);

  // K-Means++ initialization
  const centroids: number[][] = [[...X[Math.floor(rng() * n)]]];
  for (let c = 1; c < k; c++) {
    const dists = X.map((pt) => {
      let minD = Infinity;
      for (const cent of centroids) {
        const dd = sqDist(pt, cent);
        if (dd < minD) minD = dd;
      }
      return minD;
    });
    const total = dists.reduce((s, v) => s + v, 0);
    let r = rng() * total;
    let picked = 0;
    for (let i = 0; i < n; i++) {
      r -= dists[i];
      if (r <= 0) {
        picked = i;
        break;
      }
    }
    centroids.push([...X[picked]]);
  }

  let assignments = new Array(n).fill(0);
  for (let iter = 0; iter < 40; iter++) {
    let changed = false;
    for (let i = 0; i < n; i++) {
      let bestC = 0;
      let bestD = Infinity;
      for (let c = 0; c < k; c++) {
        const dd = sqDist(X[i], centroids[c]);
        if (dd < bestD) {
          bestD = dd;
          bestC = c;
        }
      }
      if (assignments[i] !== bestC) {
        assignments[i] = bestC;
        changed = true;
      }
    }

    const counts = new Array(k).fill(0);
    const sums = Array.from({ length: k }, () => new Array(d).fill(0));
    for (let i = 0; i < n; i++) {
      const c = assignments[i];
      counts[c]++;
      for (let j = 0; j < d; j++) sums[c][j] += X[i][j];
    }
    for (let c = 0; c < k; c++) {
      if (counts[c] > 0) {
        for (let j = 0; j < d; j++) centroids[c][j] = sums[c][j] / counts[c];
      }
    }
    if (!changed) break;
  }

  let inertia = 0;
  for (let i = 0; i < n; i++) {
    inertia += sqDist(X[i], centroids[assignments[i]]);
  }
  return { assignments, centroids, inertia };
}

function runHierarchical(
  X: number[][],
  k: number
): { assignments: number[]; centroids: number[][]; inertia: number } {
  const n = X.length;
  const d = X[0].length;
  // Subsample cleanly to max 220 representative points for O(m^2) agglomerative clustering, then assign all points to resulting centroids
  const step = Math.max(1, Math.floor(n / 220));
  const subIndices = Array.from({ length: n }, (_, i) => i).filter((i) => i % step === 0).slice(0, 220);

  let clusters: { members: number[]; centroid: number[] }[] = subIndices.map((idx) => ({
    members: [idx],
    centroid: [...X[idx]],
  }));

  while (clusters.length > k) {
    let bestI = 0;
    let bestJ = 1;
    let bestCost = Infinity;
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        // Ward linkage merge cost
        const nA = clusters[i].members.length;
        const nB = clusters[j].members.length;
        const cost = ((nA * nB) / (nA + nB)) * sqDist(clusters[i].centroid, clusters[j].centroid);
        if (cost < bestCost) {
          bestCost = cost;
          bestI = i;
          bestJ = j;
        }
      }
    }
    const a = clusters[bestI];
    const b = clusters[bestJ];
    const mergedMembers = [...a.members, ...b.members];
    const mergedCentroid = new Array(d).fill(0);
    for (const mIdx of mergedMembers) {
      for (let j = 0; j < d; j++) mergedCentroid[j] += X[mIdx][j];
    }
    for (let j = 0; j < d; j++) mergedCentroid[j] /= mergedMembers.length;

    clusters = clusters.filter((_, idx) => idx !== bestI && idx !== bestJ);
    clusters.push({ members: mergedMembers, centroid: mergedCentroid });
  }

  const centroids = clusters.map((c) => c.centroid);
  const assignments = X.map((pt) => {
    let bestC = 0;
    let bestD = Infinity;
    for (let c = 0; c < centroids.length; c++) {
      const dd = sqDist(pt, centroids[c]);
      if (dd < bestD) {
        bestD = dd;
        bestC = c;
      }
    }
    return bestC;
  });

  let inertia = 0;
  for (let i = 0; i < n; i++) inertia += sqDist(X[i], centroids[assignments[i]]);
  return { assignments, centroids, inertia };
}

function computeSilhouette(X: number[][], assignments: number[], k: number): number {
  const n = X.length;
  if (k <= 1 || n <= k) return 0;
  // Subsample up to 240 rows for O(m^2) exact silhouette calculation
  const step = Math.max(1, Math.floor(n / 240));
  const sampleIdx = Array.from({ length: n }, (_, i) => i).filter((i) => i % step === 0);

  let sumSil = 0;
  let validCount = 0;

  for (const i of sampleIdx) {
    const ownC = assignments[i];
    let aSum = 0;
    let aCount = 0;
    const bSums = new Array(k).fill(0);
    const bCounts = new Array(k).fill(0);

    for (const j of sampleIdx) {
      if (i === j) continue;
      const dist = Math.sqrt(sqDist(X[i], X[j]));
      const c = assignments[j];
      if (c === ownC) {
        aSum += dist;
        aCount++;
      } else {
        bSums[c] += dist;
        bCounts[c]++;
      }
    }
    if (aCount === 0) continue;
    const a = aSum / aCount;
    let b = Infinity;
    for (let c = 0; c < k; c++) {
      if (c !== ownC && bCounts[c] > 0) {
        const avg = bSums[c] / bCounts[c];
        if (avg < b) b = avg;
      }
    }
    if (!Number.isFinite(b)) continue;
    sumSil += (b - a) / Math.max(a, b, 1e-9);
    validCount++;
  }

  return validCount > 0 ? Math.round((sumSil / validCount) * 10000) / 10000 : 0;
}

export function runClustering(params: {
  rows: DataRow[];
  columns: string[];
  selectedFeatures?: string[];
  algorithm: ClusteringAlgorithm;
  k: number;
  seed?: number;
}): ClusteringResult {
  const { rows, columns, selectedFeatures, algorithm, k, seed = 42 } = params;

  const numericCols = (selectedFeatures && selectedFeatures.length > 0 ? selectedFeatures : columns).filter(
    (c) => {
      const vals = rows.map((r) => r[c]).filter((v) => !isMissing(v));
      if (vals.length === 0) return false;
      return vals.filter((v) => parseNumeric(v) !== null).length / vals.length >= 0.85;
    }
  );

  if (numericCols.length < 2) {
    throw new Error('Clustering and PCA require at least 2 numeric columns.');
  }

  const n = rows.length;
  const rawMatrix: number[][] = rows.map(() => new Array(numericCols.length).fill(0));
  const scaledMatrix: number[][] = rows.map(() => new Array(numericCols.length).fill(0));
  const colStats: { mean: number; std: number }[] = [];

  for (let cIdx = 0; cIdx < numericCols.length; cIdx++) {
    const col = numericCols[cIdx];
    const valid = rows.map((r) => parseNumeric(r[col])).filter((v): v is number => v !== null);
    const med = valid.length > 0 ? quantile([...valid].sort((a, b) => a - b), 0.5) : 0;
    const filled = rows.map((r) => parseNumeric(r[col]) ?? med);
    const mean = filled.reduce((s, x) => s + x, 0) / Math.max(1, filled.length);
    const std = Math.sqrt(
      filled.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, filled.length - 1)
    );
    const safeStd = std > 1e-8 ? std : 1;
    colStats.push({ mean, std: safeStd });
    for (let i = 0; i < n; i++) {
      rawMatrix[i][cIdx] = filled[i];
      scaledMatrix[i][cIdx] = (filled[i] - mean) / safeStd;
    }
  }

  const safeK = Math.max(2, Math.min(8, k, n - 1));

  // Main clustering run
  const mainResult =
    algorithm === 'kmeans'
      ? runKMeans(scaledMatrix, safeK, seed)
      : runHierarchical(scaledMatrix, safeK);
  const silhouetteScore = computeSilhouette(scaledMatrix, mainResult.assignments, safeK);

  // Elbow curve for k = 2..7
  const elbowCurve: { k: number; inertia: number; silhouette: number }[] = [];
  const maxK = Math.min(7, n - 1);
  for (let ek = 2; ek <= maxK; ek++) {
    const res =
      ek === safeK
        ? mainResult
        : algorithm === 'kmeans'
        ? runKMeans(scaledMatrix, ek, seed)
        : runHierarchical(scaledMatrix, ek);
    const sil = ek === safeK ? silhouetteScore : computeSilhouette(scaledMatrix, res.assignments, ek);
    elbowCurve.push({
      k: ek,
      inertia: Math.round(res.inertia * 100) / 100,
      silhouette: sil,
    });
  }

  // 2D PCA projection
  const { coords, varianceExplained } = project2D(scaledMatrix);

  const points = rows.map((row, idx) => ({
    rowIndex: idx,
    clusterId: mainResult.assignments[idx],
    pc1: Math.round((coords[idx]?.[0] ?? 0) * 1000) / 1000,
    pc2: Math.round((coords[idx]?.[1] ?? 0) * 1000) / 1000,
    row,
  }));

  // Build Cluster Profiles in original units
  const profiles: ClusterProfile[] = [];
  for (let c = 0; c < safeK; c++) {
    const memberIdx = mainResult.assignments
      .map((a, idx) => (a === c ? idx : -1))
      .filter((idx) => idx !== -1);
    const centroid: Record<string, number> = {};
    const distinguishingFeatures: { feature: string; zScore: number; mean: number }[] = [];

    for (let j = 0; j < numericCols.length; j++) {
      const col = numericCols[j];
      const meanRaw =
        memberIdx.length > 0
          ? memberIdx.reduce((s, idx) => s + rawMatrix[idx][j], 0) / memberIdx.length
          : colStats[j].mean;
      centroid[col] = Math.round(meanRaw * 100) / 100;
      const zScore = (meanRaw - colStats[j].mean) / colStats[j].std;
      distinguishingFeatures.push({
        feature: col,
        zScore: Math.round(zScore * 100) / 100,
        mean: Math.round(meanRaw * 100) / 100,
      });
    }
    distinguishingFeatures.sort((a, b) => Math.abs(b.zScore) - Math.abs(a.zScore));

    const topTrait = distinguishingFeatures[0];
    const traitTag =
      topTrait && Math.abs(topTrait.zScore) >= 0.35
        ? `${topTrait.zScore > 0 ? 'High' : 'Low'} ${topTrait.feature}`
        : 'Balanced Profile';

    profiles.push({
      clusterId: c,
      label: `Cluster ${c + 1} (${traitTag})`,
      size: memberIdx.length,
      pct: Math.round((memberIdx.length / Math.max(1, n)) * 1000) / 10,
      centroid,
      distinguishingFeatures: distinguishingFeatures.slice(0, 5),
    });
  }

  return {
    algorithm,
    algorithmLabel:
      algorithm === 'kmeans' ? 'K-Means++ Clustering' : 'Agglomerative Hierarchical Clustering (Ward)',
    k: safeK,
    featureColumns: numericCols,
    silhouetteScore,
    inertia: Math.round(mainResult.inertia * 100) / 100,
    elbowCurve,
    pcaVarianceExplained: varianceExplained,
    points,
    profiles,
    assignments: mainResult.assignments,
  };
}
