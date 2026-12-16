import {
  CleaningSuggestion,
  ColumnProfile,
  ColumnType,
  DataRow,
  DatasetProfile,
} from '../types/nexus';

export function isMissing(val: unknown): boolean {
  if (val === null || val === undefined) return true;
  if (typeof val === 'number') return Number.isNaN(val) || !Number.isFinite(val);
  if (typeof val === 'string') {
    const t = val.trim().toLowerCase();
    return t === '' || t === 'null' || t === 'nan' || t === 'na' || t === 'n/a' || t === 'undefined';
  }
  return false;
}

export function parseNumeric(val: unknown): number | null {
  if (isMissing(val)) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  const cleaned = String(val).replace(/[$,%\s,]/g, '');
  if (cleaned === '') return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

function isLikelyDate(val: unknown): boolean {
  if (typeof val !== 'string') return false;
  const s = val.trim();
  if (s.length < 8 || s.length > 30) return false;
  if (/^\d+(\.\d+)?$/.test(s)) return false;
  if (!/[-/:T]/.test(s)) return false;
  const t = Date.parse(s);
  return !Number.isNaN(t);
}

export function quantile(sortedAsc: number[], p: number): number {
  if (sortedAsc.length === 0) return 0;
  if (sortedAsc.length === 1) return sortedAsc[0];
  const idx = (sortedAsc.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  const w = idx - lo;
  return sortedAsc[lo] * (1 - w) + sortedAsc[hi] * w;
}

export function detectColumnType(values: unknown[]): ColumnType {
  const nonNull = values.filter((v) => !isMissing(v));
  if (nonNull.length === 0) return 'categorical';

  let boolCount = 0;
  let numCount = 0;
  let dateCount = 0;

  for (const v of nonNull) {
    if (typeof v === 'boolean') {
      boolCount++;
      continue;
    }
    const str = String(v).trim().toLowerCase();
    if (str === 'true' || str === 'false') {
      boolCount++;
      continue;
    }
    if (isLikelyDate(v)) {
      dateCount++;
      continue;
    }
    if (parseNumeric(v) !== null) {
      numCount++;
    }
  }

  const ratio = (c: number) => c / nonNull.length;
  if (ratio(boolCount) >= 0.9) return 'boolean';
  if (ratio(dateCount) >= 0.8) return 'datetime';
  if (ratio(numCount) >= 0.8) return 'numeric';
  return 'categorical';
}

export function normalizeRowValues(rows: DataRow[], columns: string[]): { rows: DataRow[]; columnTypes: Record<string, ColumnType> } {
  const columnTypes: Record<string, ColumnType> = {};
  for (const col of columns) {
    columnTypes[col] = detectColumnType(rows.map((r) => r[col]));
  }
  const normalized = rows.map((row) => {
    const out: DataRow = {};
    for (const col of columns) {
      const val = row[col];
      if (isMissing(val)) {
        out[col] = null;
      } else if (columnTypes[col] === 'numeric') {
        const n = parseNumeric(val);
        out[col] = n !== null ? n : String(val).trim();
      } else if (columnTypes[col] === 'boolean') {
        if (typeof val === 'boolean') out[col] = val;
        else out[col] = String(val).trim().toLowerCase() === 'true';
      } else {
        out[col] = String(val).trim();
      }
    }
    return out;
  });
  return { rows: normalized, columnTypes };
}

export function profileDataset(rows: DataRow[], columns: string[]): DatasetProfile {
  const rowCount = rows.length;
  const columnCount = columns.length;
  const totalCells = rowCount * columnCount;

  // Count duplicate rows
  const seen = new Set<string>();
  let duplicateRows = 0;
  for (const r of rows) {
    const key = columns.map((c) => (isMissing(r[c]) ? '__NULL__' : String(r[c]))).join('\u0001');
    if (seen.has(key)) duplicateRows++;
    else seen.add(key);
  }

  let totalMissing = 0;
  let totalTypeMismatches = 0;
  const colProfiles: ColumnProfile[] = [];
  const suggestions: CleaningSuggestion[] = [];

  if (duplicateRows > 0) {
    suggestions.push({
      id: 'sug_duplicates',
      column: null,
      severity: duplicateRows > rowCount * 0.03 ? 'high' : 'medium',
      issue: `${duplicateRows} exact duplicate row${duplicateRows === 1 ? '' : 's'} detected`,
      actionLabel: 'Remove Duplicates',
      operation: 'drop_duplicates',
    });
  }

  for (const col of columns) {
    const rawValues = rows.map((r) => r[col]);
    const detectedType = detectColumnType(rawValues);
    const missingCount = rawValues.filter((v) => isMissing(v)).length;
    totalMissing += missingCount;
    const missingPct = rowCount > 0 ? (missingCount / rowCount) * 100 : 0;

    const nonMissing = rawValues.filter((v) => !isMissing(v));
    const uniqueSet = new Set(nonMissing.map((v) => String(v)));
    const uniqueCount = uniqueSet.size;
    const sampleValues = nonMissing.slice(0, 4);

    const profile: ColumnProfile = {
      name: col,
      detectedType,
      missingCount,
      missingPct,
      uniqueCount,
      sampleValues,
    };

    if (detectedType === 'numeric') {
      const nums: number[] = [];
      let nonNumericStrCount = 0;
      for (const v of nonMissing) {
        const n = parseNumeric(v);
        if (n !== null) nums.push(n);
        else nonNumericStrCount++;
      }
      totalTypeMismatches += nonNumericStrCount;

      if (nonNumericStrCount > 0) {
        suggestions.push({
          id: `sug_convert_${col}`,
          column: col,
          severity: 'medium',
          issue: `${col}: ${nonNumericStrCount} non-numeric string value(s) in a numeric column`,
          actionLabel: 'Coerce to Numeric',
          operation: 'convert_numeric',
        });
      }

      if (nums.length > 0) {
        const sorted = [...nums].sort((a, b) => a - b);
        const min = sorted[0];
        const max = sorted[sorted.length - 1];
        const mean = nums.reduce((s, x) => s + x, 0) / nums.length;
        const variance = nums.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, nums.length - 1);
        const std = Math.sqrt(variance);
        const q1 = quantile(sorted, 0.25);
        const median = quantile(sorted, 0.5);
        const q3 = quantile(sorted, 0.75);
        const iqr = q3 - q1;
        const loFence = q1 - 1.5 * iqr;
        const hiFence = q3 + 1.5 * iqr;
        const outlierCount = iqr > 0 ? nums.filter((x) => x < loFence || x > hiFence).length : 0;

        let skew = 0;
        if (std > 1e-9 && nums.length > 2) {
          const m3 = nums.reduce((s, x) => s + ((x - mean) / std) ** 3, 0) / nums.length;
          skew = m3;
        }

        profile.min = min;
        profile.max = max;
        profile.mean = mean;
        profile.median = median;
        profile.std = std;
        profile.q1 = q1;
        profile.q3 = q3;
        profile.iqr = iqr;
        profile.skewness = skew;
        profile.outlierCount = outlierCount;

        if (outlierCount > Math.max(3, rowCount * 0.04)) {
          suggestions.push({
            id: `sug_outlier_${col}`,
            column: col,
            severity: 'low',
            issue: `${col}: ${outlierCount} IQR outliers beyond [${loFence.toFixed(1)}, ${hiFence.toFixed(1)}]`,
            actionLabel: 'Winsorize Outliers (IQR)',
            operation: 'clip_outliers',
          });
        }
      }

      if (missingCount > 0) {
        suggestions.push({
          id: `sug_missing_${col}`,
          column: col,
          severity: missingPct > 10 ? 'high' : 'medium',
          issue: `${col}: ${missingCount} missing value(s) (${missingPct.toFixed(1)}%)`,
          actionLabel: 'Impute with Median',
          operation: 'impute_median',
        });
      }
    } else {
      const counts = new Map<string, number>();
      for (const v of nonMissing) {
        const key = String(v);
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      profile.topValues = Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 8)
        .map(([value, count]) => ({
          value,
          count,
          pct: nonMissing.length > 0 ? (count / nonMissing.length) * 100 : 0,
        }));

      if (missingCount > 0) {
        suggestions.push({
          id: `sug_missing_cat_${col}`,
          column: col,
          severity: missingPct > 10 ? 'high' : 'medium',
          issue: `${col}: ${missingCount} missing categorical value(s) (${missingPct.toFixed(1)}%)`,
          actionLabel: 'Impute with Mode',
          operation: 'impute_mode',
        });
      }
    }

    colProfiles.push(profile);
  }

  const missingPct = totalCells > 0 ? (totalMissing / totalCells) * 100 : 0;
  const completenessScore = Math.max(0, Math.min(100, 100 - missingPct * 2.2));
  const uniquenessScore =
    rowCount > 0 ? Math.max(0, Math.min(100, 100 - (duplicateRows / rowCount) * 200)) : 100;
  const validityScore =
    totalCells > 0 ? Math.max(0, Math.min(100, 100 - (totalTypeMismatches / totalCells) * 400)) : 100;

  const qualityScore = Math.round(
    (completenessScore * 0.5 + uniquenessScore * 0.25 + validityScore * 0.25) * 10
  ) / 10;

  return {
    rowCount,
    columnCount,
    totalCells,
    missingCells: totalMissing,
    missingPct,
    duplicateRows,
    qualityScore,
    qualityBreakdown: {
      completenessScore: Math.round(completenessScore * 10) / 10,
      uniquenessScore: Math.round(uniquenessScore * 10) / 10,
      validityScore: Math.round(validityScore * 10) / 10,
    },
    columns: colProfiles,
    suggestions,
  };
}

export function applyCleaningOperation(
  rows: DataRow[],
  columns: string[],
  operation:
    | 'drop_duplicates'
    | 'impute_median'
    | 'impute_mean'
    | 'impute_mode'
    | 'drop_missing_rows'
    | 'convert_numeric'
    | 'clip_outliers'
    | 'convert_categorical',
  targetColumn: string | null
): { rows: DataRow[]; logMessage: string } {
  const nextRows = rows.map((r) => ({ ...r }));

  if (operation === 'drop_duplicates') {
    const seen = new Set<string>();
    const deduped: DataRow[] = [];
    for (const r of nextRows) {
      const key = columns.map((c) => (isMissing(r[c]) ? '__NULL__' : String(r[c]))).join('\u0001');
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(r);
      }
    }
    const removed = nextRows.length - deduped.length;
    return {
      rows: deduped,
      logMessage: `Removed ${removed} duplicate row${removed === 1 ? '' : 's'}`,
    };
  }

  if (operation === 'drop_missing_rows') {
    const filtered = nextRows.filter((r) => {
      if (targetColumn) return !isMissing(r[targetColumn]);
      return columns.every((c) => !isMissing(r[c]));
    });
    const removed = nextRows.length - filtered.length;
    return {
      rows: filtered,
      logMessage: targetColumn
        ? `Dropped ${removed} rows with missing values in "${targetColumn}"`
        : `Dropped ${removed} rows containing missing values`,
    };
  }

  if (!targetColumn) {
    return { rows: nextRows, logMessage: 'No column selected for operation' };
  }

  if (operation === 'convert_numeric') {
    let converted = 0;
    let nulled = 0;
    for (const r of nextRows) {
      if (isMissing(r[targetColumn])) continue;
      const n = parseNumeric(r[targetColumn]);
      if (n !== null) {
        if (typeof r[targetColumn] !== 'number') converted++;
        r[targetColumn] = n;
      } else {
        r[targetColumn] = null;
        nulled++;
      }
    }
    return {
      rows: nextRows,
      logMessage: `Converted "${targetColumn}" to numeric (${converted} parsed, ${nulled} invalid set to null)`,
    };
  }

  if (operation === 'convert_categorical') {
    for (const r of nextRows) {
      if (!isMissing(r[targetColumn])) {
        r[targetColumn] = String(r[targetColumn]);
      }
    }
    return {
      rows: nextRows,
      logMessage: `Converted "${targetColumn}" values to categorical text`,
    };
  }

  if (operation === 'impute_median' || operation === 'impute_mean') {
    const nums = nextRows
      .map((r) => parseNumeric(r[targetColumn]))
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
    if (nums.length === 0) {
      return { rows: nextRows, logMessage: `Skipped "${targetColumn}": no valid numeric values` };
    }
    const fillValue =
      operation === 'impute_median'
        ? Math.round(quantile(nums, 0.5) * 1000) / 1000
        : Math.round((nums.reduce((s, x) => s + x, 0) / nums.length) * 1000) / 1000;
    let filled = 0;
    for (const r of nextRows) {
      if (isMissing(r[targetColumn])) {
        r[targetColumn] = fillValue;
        filled++;
      }
    }
    return {
      rows: nextRows,
      logMessage: `Imputed ${filled} missing value(s) in "${targetColumn}" with ${operation === 'impute_median' ? 'median' : 'mean'} (${fillValue})`,
    };
  }

  if (operation === 'impute_mode') {
    const counts = new Map<string, number>();
    for (const r of nextRows) {
      if (!isMissing(r[targetColumn])) {
        const k = String(r[targetColumn]);
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
    const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    if (sorted.length === 0) {
      return { rows: nextRows, logMessage: `Skipped "${targetColumn}": no non-missing values` };
    }
    const mode = sorted[0][0];
    let filled = 0;
    for (const r of nextRows) {
      if (isMissing(r[targetColumn])) {
        r[targetColumn] = mode;
        filled++;
      }
    }
    return {
      rows: nextRows,
      logMessage: `Imputed ${filled} missing value(s) in "${targetColumn}" with mode ("${mode}")`,
    };
  }

  if (operation === 'clip_outliers') {
    const nums = nextRows
      .map((r) => parseNumeric(r[targetColumn]))
      .filter((v): v is number => v !== null)
      .sort((a, b) => a - b);
    if (nums.length < 4) {
      return { rows: nextRows, logMessage: `Not enough numeric values in "${targetColumn}"` };
    }
    const q1 = quantile(nums, 0.25);
    const q3 = quantile(nums, 0.75);
    const iqr = q3 - q1;
    const lo = q1 - 1.5 * iqr;
    const hi = q3 + 1.5 * iqr;
    let clipped = 0;
    for (const r of nextRows) {
      const n = parseNumeric(r[targetColumn]);
      if (n !== null) {
        if (n < lo) {
          r[targetColumn] = Math.round(lo * 100) / 100;
          clipped++;
        } else if (n > hi) {
          r[targetColumn] = Math.round(hi * 100) / 100;
          clipped++;
        }
      }
    }
    return {
      rows: nextRows,
      logMessage: `Winsorized ${clipped} IQR outlier(s) in "${targetColumn}" to [${lo.toFixed(2)}, ${hi.toFixed(2)}]`,
    };
  }

  return { rows: nextRows, logMessage: 'Operation completed' };
}
