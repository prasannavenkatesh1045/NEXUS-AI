import React, { useMemo, useState } from 'react';
import { BarChart3, Lightbulb, RefreshCw } from 'lucide-react';
import {
  BoxPlotChart,
  CorrelationHeatmap,
  HistogramChart,
  HorizontalBarChart,
  LineSeriesChart,
  ScatterPlotChart,
} from '../components/Charts';
import { parseNumeric } from '../engine/profiler';
import { ActiveDataset, EDAResult, PageId } from '../types/nexus';

interface EdaPageProps {
  dataset: ActiveDataset | null;
  eda: EDAResult | null;
  loading: boolean;
  onRefreshEda: () => Promise<void>;
  onNavigate: (page: PageId) => void;
}

export function EdaPage({ dataset, eda, loading, onRefreshEda, onNavigate }: EdaPageProps) {
  const [selectedNumCol, setSelectedNumCol] = useState<string>('');
  const [scatterX, setScatterX] = useState<string>('');
  const [scatterY, setScatterY] = useState<string>('');
  const [selectedCatCol, setSelectedCatCol] = useState<string>('');

  const activeNumCol =
    selectedNumCol && eda?.numericColumns.includes(selectedNumCol)
      ? selectedNumCol
      : eda?.numericColumns[0] ?? '';

  const activeX =
    scatterX && eda?.numericColumns.includes(scatterX)
      ? scatterX
      : eda?.numericColumns[0] ?? '';

  const activeY =
    scatterY && eda?.numericColumns.includes(scatterY)
      ? scatterY
      : eda?.numericColumns[1] ?? eda?.numericColumns[0] ?? '';

  const activeCat =
    selectedCatCol && eda?.categoricalColumns.includes(selectedCatCol)
      ? selectedCatCol
      : eda?.categoricalColumns[0] ?? '';

  const scatterPoints = useMemo(() => {
    if (!dataset || !activeX || !activeY) return [];
    const step = Math.max(1, Math.floor(dataset.rows.length / 260));
    return dataset.rows
      .filter((_, idx) => idx % step === 0)
      .map((r, idx) => {
        const xv = parseNumeric(r[activeX]);
        const yv = parseNumeric(r[activeY]);
        if (xv === null || yv === null) return null;
        return {
          x: xv,
          y: yv,
          label: `Row #${idx * step + 1}`,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);
  }, [dataset, activeX, activeY]);

  if (!dataset || !eda) {
    return (
      <div className="nexus-surface rounded-xl p-10 text-center space-y-3">
        <h2 className="text-lg font-semibold text-white">No Dataset Available for EDA</h2>
        <p className="text-sm text-slate-400">
          Load a dataset to automatically generate descriptive statistics, distributions, correlations, and insights.
        </p>
        <button
          onClick={() => onNavigate('datasets')}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
        >
          Select Dataset
        </button>
      </div>
    );
  }

  const boxPlotItems = eda.numericColumns.slice(0, 6).map((col) => ({
    name: col,
    ...eda.boxPlots[col],
  }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Automated Exploratory Data Analysis</h1>
          <p className="text-xs text-slate-400 mt-1">
            {dataset.meta.name} · Statistical distributions, correlations, outliers, and automated observations
          </p>
        </div>
        <button
          disabled={loading}
          onClick={onRefreshEda}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-400/20 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-cyan-300 ${loading ? 'animate-spin' : ''}`} />
          <span>Recompute EDA</span>
        </button>
      </div>

      {/* Automated Observations */}
      <section className="nexus-surface rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <Lightbulb className="w-4 h-4 text-cyan-300" />
          <span>Automated Data Observations</span>
        </h2>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-300 leading-relaxed">
          {eda.observations.map((obs, idx) => (
            <li key={idx} className="p-3 rounded-lg bg-slate-900/60 border border-slate-800/80">
              {obs}
            </li>
          ))}
        </ul>
      </section>

      {/* Distribution Histogram & Box Plots */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="nexus-surface rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-cyan-300" />
              <span>Numeric Distribution Histogram</span>
            </h2>
            {eda.numericColumns.length > 0 && (
              <select
                value={activeNumCol}
                onChange={(e) => setSelectedNumCol(e.target.value)}
                className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
              >
                {eda.numericColumns.map((col) => (
                  <option key={col} value={col}>
                    {col}
                  </option>
                ))}
              </select>
            )}
          </div>
          {activeNumCol && (
            <HistogramChart bins={eda.histograms[activeNumCol] ?? []} xLabel={activeNumCol} />
          )}
        </div>

        <div className="nexus-surface rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Tukey Box Plots &amp; Outliers</h2>
            <span className="text-[11px] text-slate-400">Whiskers = 1.5×IQR · Amber = Outliers</span>
          </div>
          <BoxPlotChart data={boxPlotItems} />
        </div>
      </div>

      {/* Correlation Heatmap & Interactive Feature Relationship Scatter */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <div className="xl:col-span-7 nexus-surface rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">Pearson Correlation Heatmap</h2>
          <CorrelationHeatmap
            columns={eda.correlationMatrix.columns}
            values={eda.correlationMatrix.values}
          />
        </div>

        <div className="xl:col-span-5 nexus-surface rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Feature Relationship Scatter</h2>
            <div className="flex items-center gap-2">
              <select
                value={activeX}
                onChange={(e) => setScatterX(e.target.value)}
                className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-[11px] text-white max-w-[120px]"
              >
                {eda.numericColumns.map((c) => (
                  <option key={c} value={c}>
                    X: {c}
                  </option>
                ))}
              </select>
              <select
                value={activeY}
                onChange={(e) => setScatterY(e.target.value)}
                className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-[11px] text-white max-w-[120px]"
              >
                {eda.numericColumns.map((c) => (
                  <option key={c} value={c}>
                    Y: {c}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <ScatterPlotChart points={scatterPoints} xLabel={activeX} yLabel={activeY} height={260} />
        </div>
      </div>

      {/* Time-Series Trend (if datetime column present) */}
      {eda.trendSeries && (
        <div className="nexus-surface rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">
              Time-Series Trend Analysis ({eda.trendSeries.valueColumn} over {eda.trendSeries.dateColumn})
            </h2>
            <span className="text-xs text-slate-400">Raw values vs 7-point moving average</span>
          </div>
          <LineSeriesChart
            xLabels={eda.trendSeries.points.map((p) => p.label)}
            series={[
              {
                name: eda.trendSeries.valueColumn,
                color: '#3B82F6',
                values: eda.trendSeries.points.map((p) => p.value),
              },
              {
                name: '7-Point Moving Avg',
                color: '#22D3EE',
                values: eda.trendSeries.points.map((p) => p.movingAvg),
                dashed: true,
              },
            ]}
          />
        </div>
      )}

      {/* Categorical Analysis, Missing Values, and Outlier Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="nexus-surface rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Categorical Breakdown</h2>
            {eda.categoricalColumns.length > 0 && (
              <select
                value={activeCat}
                onChange={(e) => setSelectedCatCol(e.target.value)}
                className="rounded bg-slate-900 border border-slate-700 px-2 py-1 text-xs text-white max-w-[140px]"
              >
                {eda.categoricalColumns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            )}
          </div>
          {activeCat && eda.categoricalDistributions[activeCat] ? (
            <HorizontalBarChart
              items={eda.categoricalDistributions[activeCat].map((item) => ({
                label: item.value,
                value: item.count,
                formatted: `${item.count} (${item.pct.toFixed(1)}%)`,
              }))}
            />
          ) : (
            <div className="text-xs text-slate-400 py-6">No categorical columns detected in this dataset.</div>
          )}
        </div>

        <div className="nexus-surface rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">Missingness by Column</h2>
          <HorizontalBarChart
            items={eda.missingByColumn
              .slice()
              .sort((a, b) => b.missingCount - a.missingCount)
              .slice(0, 8)
              .map((m) => ({
                label: m.column,
                value: m.missingPct,
                formatted: `${m.missingCount} (${m.missingPct.toFixed(1)}%)`,
              }))}
          />
        </div>

        <div className="nexus-surface rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">Outlier Summary (IQR &amp; Z &gt; 3)</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-1.5 font-medium">Column</th>
                  <th className="py-1.5 font-medium text-right">IQR</th>
                  <th className="py-1.5 font-medium text-right">Z &gt; 3</th>
                  <th className="py-1.5 font-medium text-right">%</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {eda.outlierSummary.map((o) => (
                  <tr key={o.column}>
                    <td className="py-2 text-slate-200 truncate max-w-[130px]">{o.column}</td>
                    <td className="py-2 text-right text-amber-300">{o.iqrOutliers}</td>
                    <td className="py-2 text-right text-slate-300">{o.zOutliers}</td>
                    <td className="py-2 text-right text-slate-400">{o.pct.toFixed(1)}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
