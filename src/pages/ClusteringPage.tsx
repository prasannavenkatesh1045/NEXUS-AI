import React, { useEffect, useState } from 'react';
import { Download, Layers, Loader2, Play } from 'lucide-react';
import { CLUSTER_COLORS, LineSeriesChart, ScatterPlotChart } from '../components/Charts';
import { ActiveDataset, ClusteringAlgorithm, ClusteringResult, PageId } from '../types/nexus';
import { downloadCsv } from '../utils/exportCsv';

interface ClusteringPageProps {
  dataset: ActiveDataset | null;
  result: ClusteringResult | null;
  loading: boolean;
  error: string | null;
  onRunClustering: (params: {
    algorithm: ClusteringAlgorithm;
    k: number;
    selectedFeatures: string[];
  }) => Promise<void>;
  onNavigate: (page: PageId) => void;
}

export function ClusteringPage({
  dataset,
  result,
  loading,
  error,
  onRunClustering,
  onNavigate,
}: ClusteringPageProps) {
  const [algorithm, setAlgorithm] = useState<ClusteringAlgorithm>('kmeans');
  const [k, setK] = useState<number>(3);
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);

  useEffect(() => {
    if (!dataset) return;
    const nums = dataset.profile.columns
      .filter((c) => c.detectedType === 'numeric')
      .map((c) => c.name);
    setSelectedFeatures(nums);
  }, [dataset?.meta.id]);

  if (!dataset) {
    return (
      <div className="nexus-surface rounded-xl p-10 text-center space-y-3">
        <h2 className="text-lg font-semibold text-white">No Dataset Loaded for Clustering</h2>
        <p className="text-sm text-slate-400">
          Load a dataset to discover latent customer or operational segments via K-Means++, Hierarchical clustering, and PCA.
        </p>
        <button
          onClick={() => onNavigate('datasets')}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
        >
          Go to Dataset Workspace
        </button>
      </div>
    );
  }

  const numericCols = dataset.profile.columns
    .filter((c) => c.detectedType === 'numeric')
    .map((c) => c.name);

  const toggleFeature = (col: string) => {
    setSelectedFeatures((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Pattern Discovery &amp; Segmentation</h1>
          <p className="text-xs text-slate-400 mt-1">
            {dataset.meta.name} · K-Means++, Hierarchical Ward clustering, PCA projection, Elbow, and Silhouette evaluation
          </p>
        </div>
        {result && (
          <button
            onClick={() => {
              const exported = result.points.map((pt) => ({
                row_index: pt.rowIndex + 1,
                cluster_id: pt.clusterId + 1,
                pc1: pt.pc1,
                pc2: pt.pc2,
                ...pt.row,
              }));
              downloadCsv(`${dataset.meta.id}_clusters_k${result.k}.csv`, exported);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-400/20 text-xs font-medium text-white cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-300" />
            <span>Download Cluster Assignments</span>
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Controls */}
      <section className="nexus-surface rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1.5">Clustering Method</label>
              <select
                value={algorithm}
                onChange={(e) => setAlgorithm(e.target.value as ClusteringAlgorithm)}
                className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white"
              >
                <option value="kmeans">K-Means++ Clustering</option>
                <option value="hierarchical">Hierarchical Clustering (Ward)</option>
              </select>
            </div>
            <div className="w-48">
              <label className="block text-xs text-slate-400 mb-1.5">Number of Clusters (k = {k})</label>
              <input
                type="range"
                min={2}
                max={8}
                step={1}
                value={k}
                onChange={(e) => setK(Number(e.target.value))}
                className="w-full accent-cyan-400"
              />
            </div>
          </div>

          <button
            disabled={loading || selectedFeatures.length < 2}
            onClick={() => onRunClustering({ algorithm, k, selectedFeatures })}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>{loading ? 'Clustering & PCA...' : 'Run Segmentation'}</span>
          </button>
        </div>

        <div className="pt-2 border-t border-slate-800/80">
          <div className="text-xs text-slate-400 mb-2">
            Numeric Features Included ({selectedFeatures.length} of {numericCols.length})
          </div>
          <div className="flex flex-wrap gap-2">
            {numericCols.map((col) => {
              const checked = selectedFeatures.includes(col);
              return (
                <label
                  key={col}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs cursor-pointer ${
                    checked
                      ? 'bg-slate-800 text-cyan-200 border border-cyan-500/30'
                      : 'bg-slate-950/60 text-slate-500 border border-slate-800'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleFeature(col)}
                    className="accent-cyan-400"
                  />
                  <span className="font-mono">{col}</span>
                </label>
              );
            })}
          </div>
        </div>
      </section>

      {result && (
        <>
          {/* Metrics Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="nexus-surface rounded-xl p-4">
              <div className="text-xs text-slate-400">Silhouette Score</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-cyan-300 mt-1">
                {result.silhouetteScore.toFixed(3)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">
                Range -1 to +1 (higher = tighter, well-separated clusters)
              </div>
            </div>
            <div className="nexus-surface rounded-xl p-4">
              <div className="text-xs text-slate-400">Within-Cluster Inertia (WCSS)</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-white mt-1">
                {result.inertia.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Standardized feature space</div>
            </div>
            <div className="nexus-surface rounded-xl p-4">
              <div className="text-xs text-slate-400">PCA 2D Variance Captured</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-white mt-1">
                {(result.pcaVarianceExplained[0] + result.pcaVarianceExplained[1]).toFixed(1)}%
              </div>
              <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                PC1: {result.pcaVarianceExplained[0]}% · PC2: {result.pcaVarianceExplained[1]}%
              </div>
            </div>
          </div>

          {/* PCA Cluster Scatter & Elbow / Silhouette Curves */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 nexus-surface rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">2D PCA Cluster Visualization</h2>
                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                  {result.profiles.map((p) => (
                    <span key={p.clusterId} className="inline-flex items-center gap-1.5 text-slate-300">
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: CLUSTER_COLORS[p.clusterId % CLUSTER_COLORS.length] }}
                      />
                      <span>C{p.clusterId + 1}</span>
                    </span>
                  ))}
                </div>
              </div>
              <ScatterPlotChart
                points={result.points.slice(0, 450).map((pt) => ({
                  x: pt.pc1,
                  y: pt.pc2,
                  color: CLUSTER_COLORS[pt.clusterId % CLUSTER_COLORS.length],
                  label: `Row #${pt.rowIndex + 1} · Cluster ${pt.clusterId + 1}`,
                }))}
                xLabel={`PC1 (${result.pcaVarianceExplained[0]}% var)`}
                yLabel={`PC2 (${result.pcaVarianceExplained[1]}% var)`}
                height={275}
              />
            </div>

            <div className="lg:col-span-5 nexus-surface rounded-xl p-5 space-y-4">
              <div>
                <h2 className="text-sm font-semibold text-white">Elbow Method (Inertia by k)</h2>
                <LineSeriesChart
                  xLabels={result.elbowCurve.map((e) => `k=${e.k}`)}
                  series={[
                    {
                      name: 'Inertia (WCSS)',
                      color: '#3B82F6',
                      values: result.elbowCurve.map((e) => e.inertia),
                    },
                  ]}
                  height={130}
                />
              </div>
              <div className="pt-2 border-t border-slate-800/80">
                <h2 className="text-sm font-semibold text-white">Silhouette Score by k</h2>
                <LineSeriesChart
                  xLabels={result.elbowCurve.map((e) => `k=${e.k}`)}
                  series={[
                    {
                      name: 'Silhouette',
                      color: '#22D3EE',
                      values: result.elbowCurve.map((e) => e.silhouette),
                    },
                  ]}
                  height={130}
                />
              </div>
            </div>
          </div>

          {/* Cluster Profiles */}
          <div className="nexus-surface rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800/80 flex items-center gap-2">
              <Layers className="w-4 h-4 text-cyan-300" />
              <h2 className="text-sm font-semibold text-white">Cluster Profiles &amp; Centroids</h2>
            </div>
            <div className="divide-y divide-slate-800/70">
              {result.profiles.map((p) => (
                <div key={p.clusterId} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: CLUSTER_COLORS[p.clusterId % CLUSTER_COLORS.length] }}
                      />
                      <span className="text-sm font-semibold text-white">{p.label}</span>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-cyan-300">
                      {p.size} records ({p.pct.toFixed(1)}%)
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    {p.distinguishingFeatures.map((df) => (
                      <div key={df.feature} className="p-2.5 rounded-lg bg-slate-900/60 border border-slate-800">
                        <div className="text-[11px] font-mono text-slate-400 truncate">{df.feature}</div>
                        <div className="text-sm font-mono tabular-nums text-white mt-0.5">
                          {df.mean.toFixed(2)}
                        </div>
                        <div
                          className={`text-[11px] font-mono tabular-nums ${
                            df.zScore >= 0 ? 'text-cyan-300' : 'text-amber-300'
                          }`}
                        >
                          {df.zScore >= 0 ? '+' : ''}
                          {df.zScore.toFixed(2)}σ vs avg
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
