import React, { useState } from 'react';
import { HistogramBin } from '../types/nexus';

export const CLUSTER_COLORS = [
  '#38BDF8', // sky cyan
  '#3B82F6', // electric blue
  '#10B981', // emerald
  '#F59E0B', // amber
  '#A855F7', // violet
  '#F43F5E', // rose
  '#14B8A6', // teal
  '#EC4899', // pink
];

// ============================================================================
// 1. Histogram Bar Chart
// ============================================================================
export function HistogramChart({
  bins,
  height = 240,
  barColor = '#38BDF8',
  xLabel,
}: {
  bins: HistogramBin[];
  height?: number;
  barColor?: string;
  xLabel?: string;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  if (bins.length === 0) {
    return <div className="text-xs text-slate-400 py-10 text-center">No numeric values to plot.</div>;
  }
  const maxCount = Math.max(1, ...bins.map((b) => b.count));
  const w = 560;
  const h = height;
  const padL = 40;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const barW = plotW / bins.length;

  return (
    <div className="relative w-full">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto overflow-visible">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => {
          const y = padT + plotH * (1 - t);
          return (
            <g key={t}>
              <line x1={padL} x2={w - padR} y1={y} y2={y} stroke="rgba(148,163,184,0.12)" />
              <text
                x={padL - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {Math.round(maxCount * t)}
              </text>
            </g>
          );
        })}
        {bins.map((b, i) => {
          const bh = (b.count / maxCount) * plotH;
          const x = padL + i * barW + 2;
          const y = padT + plotH - bh;
          const isHovered = hoverIdx === i;
          return (
            <g
              key={b.label + i}
              onMouseEnter={() => setHoverIdx(i)}
              onMouseLeave={() => setHoverIdx(null)}
              className="cursor-pointer"
            >
              <rect
                x={x}
                y={y}
                width={Math.max(2, barW - 4)}
                height={Math.max(1, bh)}
                rx={2}
                fill={barColor}
                fillOpacity={isHovered ? 0.95 : 0.72}
              />
            </g>
          );
        })}
        <text
          x={padL}
          y={h - 10}
          className="fill-slate-400 text-[10px] font-mono tabular-nums"
        >
          {bins[0].min.toFixed(1)}
        </text>
        {xLabel && (
          <text x={padL + plotW / 2} y={h - 10} textAnchor="middle" className="fill-slate-400 text-[10px]">
            {xLabel}
          </text>
        )}
        <text
          x={w - padR}
          y={h - 10}
          textAnchor="end"
          className="fill-slate-400 text-[10px] font-mono tabular-nums"
        >
          {bins[bins.length - 1].max.toFixed(1)}
        </text>
      </svg>
      {hoverIdx !== null && bins[hoverIdx] && (
        <div className="mt-1 text-xs text-cyan-200 font-mono tabular-nums flex items-center justify-between px-2 py-1 rounded bg-slate-900/90 border border-cyan-500/20">
          <span>Range: {bins[hoverIdx].label}</span>
          <span>Count: {bins[hoverIdx].count}</span>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 2. Box Plot Chart (Single or Multi-column)
// ============================================================================
export function BoxPlotChart({
  data,
}: {
  data: { name: string; min: number; q1: number; median: number; q3: number; max: number; outliers: number[] }[];
}) {
  if (data.length === 0) {
    return <div className="text-xs text-slate-400 py-8 text-center">No numeric distributions available.</div>;
  }

  return (
    <div className="space-y-3">
      {data.map((item) => {
        const allVals = [item.min, item.max, ...item.outliers];
        const lo = Math.min(...allVals);
        const hi = Math.max(...allVals);
        const span = Math.max(1e-9, hi - lo);
        const pct = (v: number) => ((v - lo) / span) * 100;

        return (
          <div key={item.name} className="space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-200 truncate max-w-[200px]">{item.name}</span>
              <span className="font-mono tabular-nums text-slate-400 text-[11px]">
                Q1 {item.q1.toFixed(1)} · Med {item.median.toFixed(1)} · Q3 {item.q3.toFixed(1)}
              </span>
            </div>
            <div className="relative h-7 rounded bg-slate-900/80 border border-slate-800/80 px-2">
              {/* Whisker line */}
              <div
                className="absolute top-1/2 h-[2px] bg-slate-500 -translate-y-1/2"
                style={{ left: `${pct(item.min)}%`, width: `${Math.max(1, pct(item.max) - pct(item.min))}%` }}
              />
              {/* Min & Max caps */}
              <div
                className="absolute top-1.5 bottom-1.5 w-[2px] bg-slate-400"
                style={{ left: `${pct(item.min)}%` }}
              />
              <div
                className="absolute top-1.5 bottom-1.5 w-[2px] bg-slate-400"
                style={{ left: `${pct(item.max)}%` }}
              />
              {/* IQR Box */}
              <div
                className="absolute top-1 bottom-1 rounded-sm bg-blue-500/35 border border-cyan-400/70"
                style={{ left: `${pct(item.q1)}%`, width: `${Math.max(1.5, pct(item.q3) - pct(item.q1))}%` }}
              />
              {/* Median line */}
              <div
                className="absolute top-0.5 bottom-0.5 w-[2.5px] bg-cyan-300"
                style={{ left: `${pct(item.median)}%` }}
              />
              {/* Outliers */}
              {item.outliers.slice(0, 20).map((o, idx) => (
                <div
                  key={idx}
                  title={`Outlier: ${o.toFixed(2)}`}
                  className="absolute top-1/2 w-1.5 h-1.5 rounded-full bg-amber-400 -translate-x-1/2 -translate-y-1/2"
                  style={{ left: `${pct(o)}%` }}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ============================================================================
// 3. Correlation Heatmap
// ============================================================================
export function CorrelationHeatmap({
  columns,
  values,
}: {
  columns: string[];
  values: number[][];
}) {
  const [hovered, setHovered] = useState<{ i: number; j: number; r: number } | null>(null);
  if (columns.length < 2) {
    return <div className="text-xs text-slate-400 py-8 text-center">Need at least 2 numeric columns.</div>;
  }

  const colorFor = (r: number) => {
    if (r >= 0) {
      const alpha = 0.12 + Math.abs(r) * 0.72;
      return `rgba(34, 211, 238, ${alpha.toFixed(2)})`;
    }
    const alpha = 0.12 + Math.abs(r) * 0.72;
    return `rgba(244, 63, 94, ${alpha.toFixed(2)})`;
  };

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto">
        <div
          className="inline-grid gap-1 min-w-max"
          style={{ gridTemplateColumns: `120px repeat(${columns.length}, minmax(44px, 1fr))` }}
        >
          <div />
          {columns.map((c) => (
            <div
              key={c}
              title={c}
              className="text-[10px] font-mono text-slate-400 truncate px-1 text-center pb-1 max-w-[68px]"
            >
              {c}
            </div>
          ))}
          {columns.map((rowCol, i) => (
            <React.Fragment key={rowCol}>
              <div
                title={rowCol}
                className="text-[11px] font-mono text-slate-300 truncate pr-2 flex items-center justify-end"
              >
                {rowCol}
              </div>
              {columns.map((colCol, j) => {
                const r = values[i]?.[j] ?? 0;
                return (
                  <div
                    key={`${i}_${j}`}
                    onMouseEnter={() => setHovered({ i, j, r })}
                    onMouseLeave={() => setHovered(null)}
                    style={{ backgroundColor: colorFor(r) }}
                    className="h-9 min-w-[44px] rounded flex items-center justify-center text-[10px] font-mono tabular-nums text-white border border-white/5 transition-transform hover:scale-105 cursor-default"
                  >
                    {r.toFixed(2)}
                  </div>
                );
              })}
            </React.Fragment>
          ))}
        </div>
      </div>
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Scale: -1.0 (negative, rose) to +1.0 (positive, cyan)</span>
        {hovered && (
          <span className="font-mono tabular-nums text-cyan-300">
            {columns[hovered.i]} × {columns[hovered.j]}: r = {hovered.r.toFixed(3)}
          </span>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 4. Interactive Scatter Plot (EDA / PCA / Anomaly / Residuals)
// ============================================================================
export interface ScatterPoint {
  x: number;
  y: number;
  color?: string;
  radius?: number;
  label?: string;
}

export function ScatterPlotChart({
  points,
  xLabel,
  yLabel,
  height = 280,
  diagonalLine = false,
}: {
  points: ScatterPoint[];
  xLabel: string;
  yLabel: string;
  height?: number;
  diagonalLine?: boolean;
}) {
  const [hovered, setHovered] = useState<ScatterPoint | null>(null);
  if (points.length === 0) {
    return <div className="text-xs text-slate-400 py-10 text-center">No points to plot.</div>;
  }

  const w = 560;
  const h = height;
  const padL = 48;
  const padR = 20;
  const padT = 18;
  const padB = 36;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  let minX = Math.min(...xs);
  let maxX = Math.max(...xs);
  let minY = Math.min(...ys);
  let maxY = Math.max(...ys);

  if (diagonalLine) {
    const lo = Math.min(minX, minY);
    const hi = Math.max(maxX, maxY);
    minX = lo;
    minY = lo;
    maxX = hi;
    maxY = hi;
  }

  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);

  const sx = (v: number) => padL + ((v - minX) / spanX) * plotW;
  const sy = (v: number) => padT + plotH - ((v - minY) / spanY) * plotH;

  return (
    <div className="space-y-1.5">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto overflow-visible">
        {[0, 0.5, 1].map((t) => {
          const yVal = minY + t * spanY;
          const yPos = sy(yVal);
          return (
            <g key={t}>
              <line x1={padL} x2={w - padR} y1={yPos} y2={yPos} stroke="rgba(148,163,184,0.12)" />
              <text
                x={padL - 6}
                y={yPos + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {yVal.toFixed(1)}
              </text>
            </g>
          );
        })}
        {diagonalLine && (
          <line
            x1={sx(minX)}
            y1={sy(minY)}
            x2={sx(maxX)}
            y2={sy(maxY)}
            stroke="rgba(34,211,238,0.45)"
            strokeDasharray="4 4"
            strokeWidth={1.5}
          />
        )}
        {points.map((pt, idx) => (
          <circle
            key={idx}
            cx={sx(pt.x)}
            cy={sy(pt.y)}
            r={pt.radius ?? 3.6}
            fill={pt.color ?? '#38BDF8'}
            fillOpacity={0.82}
            stroke="rgba(6,11,24,0.65)"
            strokeWidth={0.7}
            onMouseEnter={() => setHovered(pt)}
            onMouseLeave={() => setHovered(null)}
            className="cursor-pointer transition-opacity hover:fill-opacity-100"
          />
        ))}
        <text x={padL + plotW / 2} y={h - 6} textAnchor="middle" className="fill-slate-400 text-[10px]">
          {xLabel}
        </text>
        <text
          x={12}
          y={padT + plotH / 2}
          textAnchor="middle"
          transform={`rotate(-90 12 ${padT + plotH / 2})`}
          className="fill-slate-400 text-[10px]"
        >
          {yLabel}
        </text>
      </svg>
      <div className="min-h-[24px] text-xs font-mono tabular-nums text-cyan-200 px-2 py-1 rounded bg-slate-900/70 border border-slate-800 flex items-center justify-between">
        <span>{hovered?.label ?? 'Hover any point to inspect coordinates'}</span>
        {hovered && (
          <span>
            ({hovered.x.toFixed(2)}, {hovered.y.toFixed(2)})
          </span>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 5. Line / Dual Line Chart (Trends, ROC, Elbow, What-If Sensitivity)
// ============================================================================
export function LineSeriesChart({
  series,
  xLabels,
  yLabel,
  height = 230,
  diagonalBaseline = false,
}: {
  series: { name: string; color: string; values: number[]; dashed?: boolean }[];
  xLabels: string[];
  yLabel?: string;
  height?: number;
  diagonalBaseline?: boolean;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const n = xLabels.length;
  if (n === 0 || series.length === 0) {
    return <div className="text-xs text-slate-400 py-8 text-center">No series data available.</div>;
  }

  const allVals = series.flatMap((s) => s.values);
  const minY = Math.min(...allVals);
  const maxY = Math.max(...allVals);
  const padMin = minY === maxY ? minY - 1 : minY;
  const spanY = Math.max(1e-6, maxY - padMin);

  const w = 560;
  const h = height;
  const padL = 48;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const sx = (i: number) => (n === 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW);
  const sy = (v: number) => padT + plotH - ((v - padMin) / spanY) * plotH;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-4 text-xs">
        {series.map((s) => (
          <div key={s.name} className="flex items-center gap-1.5 text-slate-300">
            <span className="inline-block w-3 h-0.5" style={{ backgroundColor: s.color }} />
            <span>{s.name}</span>
          </div>
        ))}
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto overflow-visible">
        {[0, 0.5, 1].map((t) => {
          const val = padMin + t * spanY;
          const y = sy(val);
          return (
            <g key={t}>
              <line x1={padL} x2={w - padR} y1={y} y2={y} stroke="rgba(148,163,184,0.12)" />
              <text
                x={padL - 6}
                y={y + 3}
                textAnchor="end"
                className="fill-slate-400 text-[10px] font-mono tabular-nums"
              >
                {Math.abs(val) >= 100 ? val.toFixed(0) : val.toFixed(2)}
              </text>
            </g>
          );
        })}
        {diagonalBaseline && (
          <line
            x1={padL}
            y1={padT + plotH}
            x2={w - padR}
            y2={padT}
            stroke="rgba(148,163,184,0.35)"
            strokeDasharray="4 4"
          />
        )}
        {series.map((s) => {
          const pathD = s.values
            .map((v, i) => `${i === 0 ? 'M' : 'L'} ${sx(i).toFixed(1)} ${sy(v).toFixed(1)}`)
            .join(' ');
          return (
            <g key={s.name}>
              <path
                d={pathD}
                fill="none"
                stroke={s.color}
                strokeWidth={2.2}
                strokeDasharray={s.dashed ? '5 4' : undefined}
              />
              {s.values.length <= 35 &&
                s.values.map((v, i) => (
                  <circle
                    key={i}
                    cx={sx(i)}
                    cy={sy(v)}
                    r={hoverIdx === i ? 4.5 : 2.8}
                    fill={s.color}
                    onMouseEnter={() => setHoverIdx(i)}
                    onMouseLeave={() => setHoverIdx(null)}
                    className="cursor-pointer"
                  />
                ))}
            </g>
          );
        })}
        {/* Invisible hover columns for dense time series */}
        {xLabels.map((_, i) => (
          <rect
            key={i}
            x={sx(i) - plotW / Math.max(2, n * 2)}
            y={padT}
            width={plotW / Math.max(1, n)}
            height={plotH}
            fill="transparent"
            onMouseEnter={() => setHoverIdx(i)}
            onMouseLeave={() => setHoverIdx(null)}
          />
        ))}
        <text x={padL} y={h - 10} className="fill-slate-400 text-[10px] font-mono">
          {xLabels[0]}
        </text>
        {yLabel && (
          <text x={padL + plotW / 2} y={h - 10} textAnchor="middle" className="fill-slate-400 text-[10px]">
            {yLabel}
          </text>
        )}
        <text x={w - padR} y={h - 10} textAnchor="end" className="fill-slate-400 text-[10px] font-mono">
          {xLabels[n - 1]}
        </text>
      </svg>
      {hoverIdx !== null && (
        <div className="text-xs font-mono tabular-nums text-cyan-200 px-2 py-1 rounded bg-slate-900/80 border border-cyan-500/20 flex flex-wrap gap-4">
          <span>Point: {xLabels[hoverIdx]}</span>
          {series.map((s) => (
            <span key={s.name}>
              {s.name}: {s.values[hoverIdx]?.toFixed(3)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// 6. Horizontal Bar Chart (Standard or Diverging SHAP)
// ============================================================================
export function HorizontalBarChart({
  items,
  diverging = false,
}: {
  items: { label: string; value: number; formatted?: string; subLabel?: string }[];
  diverging?: boolean;
}) {
  if (items.length === 0) return null;
  const maxAbs = Math.max(1e-6, ...items.map((i) => Math.abs(i.value)));

  return (
    <div className="space-y-2.5">
      {items.map((item) => {
        const pct = Math.min(100, (Math.abs(item.value) / maxAbs) * 100);
        const isPos = item.value >= 0;
        return (
          <div key={item.label} className="space-y-1">
            <div className="flex items-center justify-between text-xs gap-2">
              <span className="text-slate-200 truncate" title={item.label}>
                {item.label}
                {item.subLabel && <span className="text-slate-400 ml-1.5 font-mono">({item.subLabel})</span>}
              </span>
              <span
                className={`font-mono tabular-nums shrink-0 ${
                  diverging ? (isPos ? 'text-cyan-300' : 'text-amber-300') : 'text-slate-300'
                }`}
              >
                {item.formatted ?? item.value.toFixed(3)}
              </span>
            </div>
            {diverging ? (
              <div className="relative h-2.5 rounded bg-slate-900/90 overflow-hidden">
                <div className="absolute left-1/2 top-0 bottom-0 w-px bg-slate-600" />
                <div
                  className={`absolute top-0 bottom-0 rounded-sm ${isPos ? 'bg-cyan-400' : 'bg-amber-400'}`}
                  style={
                    isPos
                      ? { left: '50%', width: `${pct / 2}%` }
                      : { right: '50%', width: `${pct / 2}%` }
                  }
                />
              </div>
            ) : (
              <div className="h-2 rounded bg-slate-900/90 overflow-hidden">
                <div
                  className="h-full rounded bg-gradient-to-r from-blue-500 to-cyan-400"
                  style={{ width: `${pct}%` }}
                />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ============================================================================
// 7. Confusion Matrix Grid
// ============================================================================
export function ConfusionMatrixGrid({
  labels,
  matrix,
}: {
  labels: string[];
  matrix: number[][];
}) {
  const maxVal = Math.max(1, ...matrix.flat());
  return (
    <div className="overflow-x-auto">
      <div className="text-[11px] text-slate-400 mb-2">Rows: Actual Class · Columns: Predicted Class</div>
      <table className="border-collapse text-xs font-mono tabular-nums">
        <thead>
          <tr>
            <th className="p-2 text-left text-slate-400 font-normal">Actual \ Pred</th>
            {labels.map((l) => (
              <th key={l} className="p-2 text-center text-slate-300 font-medium max-w-[100px] truncate">
                {l}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((rowLbl, rIdx) => (
            <tr key={rowLbl}>
              <td className="p-2 text-slate-300 font-medium max-w-[110px] truncate">{rowLbl}</td>
              {labels.map((colLbl, cIdx) => {
                const count = matrix[rIdx]?.[cIdx] ?? 0;
                const intensity = count / maxVal;
                const isDiag = rIdx === cIdx;
                const bg = isDiag
                  ? `rgba(34, 211, 238, ${(0.12 + intensity * 0.55).toFixed(2)})`
                  : `rgba(244, 63, 94, ${(0.06 + intensity * 0.45).toFixed(2)})`;
                return (
                  <td
                    key={colLbl}
                    style={{ backgroundColor: bg }}
                    className="p-2.5 text-center border border-slate-800/80 text-white font-semibold min-w-[68px]"
                  >
                    {count}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
