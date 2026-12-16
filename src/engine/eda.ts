import { DataRow, DatasetProfile, EDAResult, HistogramBin } from '../types/nexus';
import { isMissing, parseNumeric, quantile } from './profiler';

function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = xs.length;
  if (n < 3) return 0;
  const meanX = xs.reduce((s, v) => s + v, 0) / n;
  const meanY = ys.reduce((s, v) => s + v, 0) / n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const a = xs[i] - meanX;
    const b = ys[i] - meanY;
    num += a * b;
    dx += a * a;
    dy += b * b;
  }
  const den = Math.sqrt(dx * dy);
  return den > 1e-12 ? num / den : 0;
}

export function buildHistogram(values: number[], binCount = 14): HistogramBin[] {
  if (values.length === 0) return [];
  let min = values[0];
  let max = values[0];
  for (const v of values) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (Math.abs(max - min) < 1e-9) {
    return [{ label: `${min.toFixed(2)}`, min, max, count: values.length }];
  }
  const width = (max - min) / binCount;
  const bins: HistogramBin[] = [];
  for (let i = 0; i < binCount; i++) {
    const bMin = min + i * width;
    const bMax = i === binCount - 1 ? max : min + (i + 1) * width;
    bins.push({
      label: `${bMin.toFixed(1)}–${bMax.toFixed(1)}`,
      min: bMin,
      max: bMax,
      count: 0,
    });
  }
  for (const v of values) {
    const idx = Math.min(binCount - 1, Math.max(0, Math.floor((v - min) / width)));
    bins[idx].count++;
  }
  return bins;
}

export function computeEDA(rows: DataRow[], profile: DatasetProfile): EDAResult {
  const numericColumns = profile.columns.filter((c) => c.detectedType === 'numeric').map((c) => c.name);
  const categoricalColumns = profile.columns
    .filter((c) => c.detectedType === 'categorical' || c.detectedType === 'boolean')
    .map((c) => c.name);
  const datetimeColumns = profile.columns.filter((c) => c.detectedType === 'datetime').map((c) => c.name);

  const histograms: EDAResult['histograms'] = {};
  const boxPlots: EDAResult['boxPlots'] = {};
  const outlierSummary: EDAResult['outlierSummary'] = [];

  for (const col of numericColumns) {
    const vals = rows.map((r) => parseNumeric(r[col])).filter((v): v is number => v !== null);
    histograms[col] = buildHistogram(vals, 14);
    if (vals.length > 0) {
      const sorted = [...vals].sort((a, b) => a - b);
      const q1 = quantile(sorted, 0.25);
      const median = quantile(sorted, 0.5);
      const q3 = quantile(sorted, 0.75);
      const iqr = q3 - q1;
      const lo = q1 - 1.5 * iqr;
      const hi = q3 + 1.5 * iqr;
      const mean = vals.reduce((s, x) => s + x, 0) / vals.length;
      const std = Math.sqrt(vals.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, vals.length - 1));
      const iqrOutliers = iqr > 0 ? vals.filter((x) => x < lo || x > hi) : [];
      const zOutliers = std > 1e-9 ? vals.filter((x) => Math.abs((x - mean) / std) > 3) : [];
      const inliers = iqr > 0 ? sorted.filter((x) => x >= lo && x <= hi) : sorted;
      boxPlots[col] = {
        min: inliers.length > 0 ? inliers[0] : sorted[0],
        q1,
        median,
        q3,
        max: inliers.length > 0 ? inliers[inliers.length - 1] : sorted[sorted.length - 1],
        outliers: iqrOutliers.slice(0, 40),
      };
      outlierSummary.push({
        column: col,
        iqrOutliers: iqrOutliers.length,
        zOutliers: zOutliers.length,
        pct: vals.length > 0 ? (iqrOutliers.length / vals.length) * 100 : 0,
      });
    }
  }

  // Correlation Matrix
  const corrCols = numericColumns.slice(0, 12);
  const corrValues: number[][] = corrCols.map(() => new Array(corrCols.length).fill(0));
  for (let i = 0; i < corrCols.length; i++) {
    corrValues[i][i] = 1;
    for (let j = i + 1; j < corrCols.length; j++) {
      const xs: number[] = [];
      const ys: number[] = [];
      for (const r of rows) {
        const a = parseNumeric(r[corrCols[i]]);
        const b = parseNumeric(r[corrCols[j]]);
        if (a !== null && b !== null) {
          xs.push(a);
          ys.push(b);
        }
      }
      const c = Math.round(pearsonCorrelation(xs, ys) * 1000) / 1000;
      corrValues[i][j] = c;
      corrValues[j][i] = c;
    }
  }

  // Categorical Distributions
  const categoricalDistributions: EDAResult['categoricalDistributions'] = {};
  for (const col of categoricalColumns) {
    const counts = new Map<string, number>();
    let total = 0;
    for (const r of rows) {
      if (!isMissing(r[col])) {
        const k = String(r[col]);
        counts.set(k, (counts.get(k) ?? 0) + 1);
        total++;
      }
    }
    categoricalDistributions[col] = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([value, count]) => ({
        value,
        count,
        pct: total > 0 ? (count / total) * 100 : 0,
      }));
  }

  const missingByColumn = profile.columns.map((c) => ({
    column: c.name,
    missingCount: c.missingCount,
    missingPct: Math.round(c.missingPct * 100) / 100,
  }));

  // Trend analysis if datetime exists
  let trendSeries: EDAResult['trendSeries'];
  if (datetimeColumns.length > 0 && numericColumns.length > 0) {
    const dateCol = datetimeColumns[0];
    const valueCol = numericColumns[numericColumns.length - 1];
    const valid = rows
      .filter((r) => !isMissing(r[dateCol]) && parseNumeric(r[valueCol]) !== null)
      .map((r) => ({
        label: String(r[dateCol]),
        ts: Date.parse(String(r[dateCol])),
        value: parseNumeric(r[valueCol]) as number,
      }))
      .filter((p) => !Number.isNaN(p.ts))
      .sort((a, b) => a.ts - b.ts);

    if (valid.length >= 5) {
      // Sample down to at most 90 points for crisp rendering while computing 7-point moving avg
      const step = Math.max(1, Math.floor(valid.length / 90));
      const pts: { label: string; value: number; movingAvg: number }[] = [];
      for (let i = 0; i < valid.length; i += step) {
        const winStart = Math.max(0, i - 6);
        const slice = valid.slice(winStart, i + 1);
        const ma = slice.reduce((s, p) => s + p.value, 0) / slice.length;
        pts.push({
          label: valid[i].label,
          value: Math.round(valid[i].value * 100) / 100,
          movingAvg: Math.round(ma * 100) / 100,
        });
      }
      trendSeries = { dateColumn: dateCol, valueColumn: valueCol, points: pts };
    }
  }

  // Generate actual data-grounded observations
  const observations: string[] = [];
  observations.push(
    `Dataset contains ${profile.rowCount.toLocaleString()} records across ${profile.columnCount} columns (${numericColumns.length} numeric, ${categoricalColumns.length} categorical, ${datetimeColumns.length} datetime). Overall data quality score is ${profile.qualityScore.toFixed(1)}/100.`
  );

  // Strongest correlation pair
  let bestPair: { a: string; b: string; r: number } | null = null;
  for (let i = 0; i < corrCols.length; i++) {
    for (let j = i + 1; j < corrCols.length; j++) {
      const r = corrValues[i][j];
      if (!bestPair || Math.abs(r) > Math.abs(bestPair.r)) {
        bestPair = { a: corrCols[i], b: corrCols[j], r };
      }
    }
  }
  if (bestPair && Math.abs(bestPair.r) >= 0.15) {
    const strength = Math.abs(bestPair.r) >= 0.7 ? 'strong' : Math.abs(bestPair.r) >= 0.4 ? 'moderate' : 'mild';
    const dir = bestPair.r >= 0 ? 'positive' : 'negative';
    observations.push(
      `Strongest linear association is a ${strength} ${dir} correlation between "${bestPair.a}" and "${bestPair.b}" (r = ${bestPair.r.toFixed(3)}).`
    );
  }

  // Skewed columns
  const skewed = profile.columns
    .filter((c) => c.detectedType === 'numeric' && typeof c.skewness === 'number' && Math.abs(c.skewness) > 1.0)
    .sort((a, b) => Math.abs(b.skewness ?? 0) - Math.abs(a.skewness ?? 0));
  if (skewed.length > 0) {
    const top = skewed[0];
    observations.push(
      `"${top.name}" shows notable ${((top.skewness ?? 0) > 0 ? 'right' : 'left')} skewness (skew = ${(top.skewness ?? 0).toFixed(2)}), indicating median (${top.median?.toFixed(2)}) better represents the central tendency than mean (${top.mean?.toFixed(2)}).`
    );
  }

  // Outliers
  const highOutliers = [...outlierSummary].sort((a, b) => b.iqrOutliers - a.iqrOutliers)[0];
  if (highOutliers && highOutliers.iqrOutliers > 0) {
    observations.push(
      `"${highOutliers.column}" contains ${highOutliers.iqrOutliers} statistical IQR outliers (${highOutliers.pct.toFixed(1)}% of valid rows), making it a strong candidate for anomaly inspection or winsorization.`
    );
  }

  // Missingness
  const mostMissing = [...missingByColumn].sort((a, b) => b.missingCount - a.missingCount)[0];
  if (mostMissing && mostMissing.missingCount > 0) {
    observations.push(
      `Highest missingness occurs in "${mostMissing.column}" with ${mostMissing.missingCount} missing entries (${mostMissing.missingPct.toFixed(1)}%).`
    );
  } else {
    observations.push('No missing values remain in the active dataset across any column.');
  }

  // Trend observation
  if (trendSeries && trendSeries.points.length >= 6) {
    const first = trendSeries.points[0].movingAvg;
    const last = trendSeries.points[trendSeries.points.length - 1].movingAvg;
    const pctChange = first !== 0 ? ((last - first) / Math.abs(first)) * 100 : 0;
    observations.push(
      `Time-series trend of "${trendSeries.valueColumn}" across "${trendSeries.dateColumn}" moves from a 7-point moving average of ${first.toFixed(1)} to ${last.toFixed(1)} (${pctChange >= 0 ? '+' : ''}${pctChange.toFixed(1)}%).`
    );
  }

  return {
    numericColumns,
    categoricalColumns,
    datetimeColumns,
    histograms,
    boxPlots,
    correlationMatrix: { columns: corrCols, values: corrValues },
    categoricalDistributions,
    missingByColumn,
    outlierSummary,
    trendSeries,
    observations,
  };
}
