import React, { useMemo, useState } from 'react';
import { Download, Loader2, Play, ShieldAlert } from 'lucide-react';
import { HistogramChart, ScatterPlotChart } from '../components/Charts';
import { ActiveDataset, AnomalyAlgorithm, AnomalyResult, PageId } from '../types/nexus';
import { downloadCsv } from '../utils/exportCsv';

interface AnomalyPageProps {
  dataset: ActiveDataset | null;
  result: AnomalyResult | null;
  defaultContamination: number;
  loading: boolean;
  error: string | null;
  onRunAnomaly: (algorithm: AnomalyAlgorithm, contamination: number) => Promise<void>;
  onNavigate: (page: PageId) => void;
}

export function AnomalyPage({
  dataset,
  result,
  defaultContamination,
  loading,
  error,
  onRunAnomaly,
  onNavigate,
}: AnomalyPageProps) {
  const [algorithm, setAlgorithm] = useState<AnomalyAlgorithm>('isolation_forest');
  const [contamination, setContamination] = useState<number>(defaultContamination);
  const [filterMode, setFilterMode] = useState<'flagged' | 'all'>('flagged');

  const displayRecords = useMemo(() => {
    if (!result) return [];
    const list =
      filterMode === 'flagged' ? result.records.filter((r) => r.isAnomaly) : result.records;
    return list.slice(0, 60);
  }, [result, filterMode]);

  if (!dataset) {
    return (
      <div className="nexus-surface rounded-xl p-10 text-center space-y-3">
        <h2 className="text-lg font-semibold text-white">No Dataset Loaded for Anomaly Detection</h2>
        <p className="text-sm text-slate-400">
          Load a dataset to scan for multivariate outliers using Isolation Forest, Local Outlier Factor, or Z-Score.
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Anomaly Intelligence</h1>
          <p className="text-xs text-slate-400 mt-1">
            {dataset.meta.name} · Multivariate outlier scoring, PCA separation, and flagged record export
          </p>
        </div>
        {result && result.anomalyCount > 0 && (
          <button
            onClick={() => {
              const flagged = result.records
                .filter((r) => r.isAnomaly)
                .map((r) => ({
                  row_index: r.rowIndex + 1,
                  anomaly_score: r.score,
                  reason: r.reason,
                  ...r.row,
                }));
              downloadCsv(`${dataset.meta.id}_flagged_anomalies.csv`, flagged);
            }}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-400/20 text-xs font-medium text-white cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-300" />
            <span>Download Flagged Records</span>
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Controls */}
      <section className="nexus-surface rounded-xl p-5 flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Detection Algorithm</label>
            <select
              value={algorithm}
              onChange={(e) => setAlgorithm(e.target.value as AnomalyAlgorithm)}
              className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white"
            >
              <option value="isolation_forest">Isolation Forest</option>
              <option value="lof">Local Outlier Factor (LOF)</option>
              <option value="statistical_zscore">Statistical Multivariate Z-Score</option>
            </select>
          </div>

          <div className="w-56">
            <label className="block text-xs text-slate-400 mb-1.5">
              Expected Contamination ({(contamination * 100).toFixed(0)}%)
            </label>
            <input
              type="range"
              min={0.01}
              max={0.2}
              step={0.01}
              value={contamination}
              onChange={(e) => setContamination(Number(e.target.value))}
              className="w-full accent-cyan-400"
            />
          </div>
        </div>

        <button
          disabled={loading}
          onClick={() => onRunAnomaly(algorithm, contamination)}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
          <span>{loading ? 'Scanning Records...' : 'Detect Anomalies'}</span>
        </button>
      </section>

      {result && (
        <>
          {/* Summary Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="nexus-surface rounded-xl p-4">
              <div className="text-xs text-slate-400">Records Evaluated</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-white mt-1">
                {result.totalRows.toLocaleString()}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">{result.featureColumns.length} numeric dimensions</div>
            </div>
            <div className="nexus-surface rounded-xl p-4">
              <div className="text-xs text-slate-400">Flagged Anomalies</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-rose-400 mt-1">
                {result.anomalyCount}
              </div>
              <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                {result.anomalyPct.toFixed(1)}% of dataset
              </div>
            </div>
            <div className="nexus-surface rounded-xl p-4">
              <div className="text-xs text-slate-400">Score Threshold</div>
              <div className="text-2xl font-semibold font-mono tabular-nums text-cyan-300 mt-1">
                {result.scoreThreshold.toFixed(3)}
              </div>
              <div className="text-[11px] text-slate-400 mt-1">Cutoff quantile</div>
            </div>
            <div className="nexus-surface rounded-xl p-4">
              <div className="text-xs text-slate-400">Strongest Shift</div>
              <div className="text-sm font-semibold text-white mt-1 truncate">
                {result.featureDeviationSummary[0]?.feature ?? '—'}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-amber-300 mt-1">
                {result.featureDeviationSummary[0]
                  ? `${result.featureDeviationSummary[0].zShift >= 0 ? '+' : ''}${result.featureDeviationSummary[0].zShift.toFixed(2)}σ vs normal`
                  : ''}
              </div>
            </div>
          </div>

          {/* Scatter & Score Histogram */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 nexus-surface rounded-xl p-5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <h2 className="text-sm font-semibold text-white">Normal vs. Anomalous Projection (2D PCA)</h2>
                <span className="text-slate-400">Blue = Normal · Rose = Flagged Anomaly</span>
              </div>
              <ScatterPlotChart
                points={result.records.slice(0, 450).map((r) => ({
                  x: r.projectionX,
                  y: r.projectionY,
                  color: r.isAnomaly ? '#F43F5E' : '#3B82F6',
                  radius: r.isAnomaly ? 4.8 : 2.8,
                  label: `Row #${r.rowIndex + 1} · Score ${r.score.toFixed(3)} · ${r.isAnomaly ? 'Anomaly' : 'Normal'}`,
                }))}
                xLabel="Principal Component 1"
                yLabel="Principal Component 2"
                height={270}
              />
            </div>

            <div className="lg:col-span-5 nexus-surface rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Anomaly Score Distribution</h2>
              <HistogramChart bins={result.scoreDistribution} barColor="#F43F5E" xLabel="Anomaly Score (0–1)" />
            </div>
          </div>

          {/* Feature Deviation Comparison */}
          <div className="nexus-surface rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800/80">
              <h2 className="text-sm font-semibold text-white">Normal vs. Anomalous Feature Means</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 bg-slate-900/40">
                    <th className="py-2.5 px-4 font-medium">Feature</th>
                    <th className="py-2.5 px-4 font-medium text-right">Normal Mean</th>
                    <th className="py-2.5 px-4 font-medium text-right">Anomalous Mean</th>
                    <th className="py-2.5 px-4 font-medium text-right">Standardized Shift</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                  {result.featureDeviationSummary.map((f) => (
                    <tr key={f.feature}>
                      <td className="py-2 px-4 text-white">{f.feature}</td>
                      <td className="py-2 px-4 text-right text-slate-300">{f.meanNormal.toFixed(2)}</td>
                      <td className="py-2 px-4 text-right text-rose-300">{f.meanAnomaly.toFixed(2)}</td>
                      <td className="py-2 px-4 text-right text-amber-300">
                        {f.zShift >= 0 ? '+' : ''}
                        {f.zShift.toFixed(2)}σ
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Flagged Records Table */}
          <div className="nexus-surface rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                <span>Scored Records</span>
              </h2>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800">
                <button
                  onClick={() => setFilterMode('flagged')}
                  className={`px-3 py-1 rounded text-xs cursor-pointer ${
                    filterMode === 'flagged' ? 'bg-blue-600 text-white' : 'text-slate-400'
                  }`}
                >
                  Flagged Only ({result.anomalyCount})
                </button>
                <button
                  onClick={() => setFilterMode('all')}
                  className={`px-3 py-1 rounded text-xs cursor-pointer ${
                    filterMode === 'all' ? 'bg-blue-600 text-white' : 'text-slate-400'
                  }`}
                >
                  Top 60 All
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 bg-slate-900/40">
                    <th className="py-2.5 px-3 font-medium">Row</th>
                    <th className="py-2.5 px-3 font-medium text-right">Score</th>
                    <th className="py-2.5 px-3 font-medium">Status</th>
                    <th className="py-2.5 px-3 font-medium">Primary Driver</th>
                    {result.featureColumns.slice(0, 4).map((col) => (
                      <th key={col} className="py-2.5 px-3 font-mono text-right">
                        {col}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                  {displayRecords.map((rec) => (
                    <tr key={rec.rowIndex} className="hover:bg-slate-800/30">
                      <td className="py-2 px-3 text-slate-400">#{rec.rowIndex + 1}</td>
                      <td className="py-2 px-3 text-right text-rose-300 font-semibold">
                        {rec.score.toFixed(3)}
                      </td>
                      <td className="py-2 px-3 font-sans">
                        <span className={rec.isAnomaly ? 'text-rose-400 font-medium' : 'text-slate-400'}>
                          {rec.isAnomaly ? 'Anomalous' : 'Normal'}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-sans text-slate-300 max-w-xs truncate">
                        {rec.reason}
                      </td>
                      {result.featureColumns.slice(0, 4).map((col) => (
                        <td key={col} className="py-2 px-3 text-right text-slate-200">
                          {rec.row[col] === null ? '—' : String(rec.row[col])}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
