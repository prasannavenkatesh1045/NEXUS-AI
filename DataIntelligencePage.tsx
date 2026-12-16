import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Loader2,
  Search,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { ActiveDataset, CleaningSuggestion, PageId } from '../types/nexus';
import { downloadCsv } from '../utils/exportCsv';

interface DataIntelligencePageProps {
  dataset: ActiveDataset | null;
  cleaningLoading: boolean;
  onClean: (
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
  ) => Promise<void>;
  onNavigate: (page: PageId) => void;
}

export function DataIntelligencePage({
  dataset,
  cleaningLoading,
  onClean,
  onNavigate,
}: DataIntelligencePageProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [pageIdx, setPageIdx] = useState(0);
  const [selectedCol, setSelectedCol] = useState<string>('');
  const [selectedOp, setSelectedOp] = useState<
    | 'impute_median'
    | 'impute_mean'
    | 'impute_mode'
    | 'drop_missing_rows'
    | 'convert_numeric'
    | 'convert_categorical'
    | 'clip_outliers'
  >('impute_median');

  const pageSize = 15;

  const filteredRows = useMemo(() => {
    if (!dataset) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!q) return dataset.rows;
    return dataset.rows.filter((row) =>
      dataset.columns.some((col) => String(row[col] ?? '').toLowerCase().includes(q))
    );
  }, [dataset, searchQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const safePage = Math.min(pageIdx, totalPages - 1);
  const visibleRows = filteredRows.slice(safePage * pageSize, (safePage + 1) * pageSize);

  if (!dataset) {
    return (
      <div className="nexus-surface rounded-xl p-10 text-center space-y-3">
        <h2 className="text-lg font-semibold text-white">No Active Dataset Loaded</h2>
        <p className="text-sm text-slate-400">
          Upload a CSV/Excel file or select a sample dataset to inspect column types, quality score, and cleaning tools.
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

  const { profile } = dataset;
  const activeColName = selectedCol || dataset.columns[0] || '';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Smart Data Intelligence</h1>
          <p className="text-xs text-slate-400 mt-1">
            {dataset.meta.name} · {dataset.meta.domain} · Real-time schema profiling and cleaning
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() =>
              downloadCsv(
                `${dataset.meta.id}_cleaned.csv`,
                dataset.rows,
                dataset.columns
              )
            }
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-400/20 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-cyan-300" />
            <span>Download Cleaned CSV</span>
          </button>
          <button
            onClick={() => onNavigate('eda')}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Run EDA
          </button>
        </div>
      </div>

      {/* Quality & Summary KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="nexus-surface rounded-xl p-4">
          <div className="text-xs text-slate-400">Data Quality Score</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-cyan-300 mt-1">
            {profile.qualityScore.toFixed(1)} <span className="text-xs text-slate-400">/ 100</span>
          </div>
          <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
            Comp {profile.qualityBreakdown.completenessScore}% · Uniq {profile.qualityBreakdown.uniquenessScore}%
          </div>
        </div>
        <div className="nexus-surface rounded-xl p-4">
          <div className="text-xs text-slate-400">Rows</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-white mt-1">
            {profile.rowCount.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Active records</div>
        </div>
        <div className="nexus-surface rounded-xl p-4">
          <div className="text-xs text-slate-400">Columns</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-white mt-1">
            {profile.columnCount}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
            {profile.columns.filter((c) => c.detectedType === 'numeric').length} num ·{' '}
            {profile.columns.filter((c) => c.detectedType === 'categorical').length} cat
          </div>
        </div>
        <div className="nexus-surface rounded-xl p-4">
          <div className="text-xs text-slate-400">Missing Values</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-amber-300 mt-1">
            {profile.missingCells.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
            {profile.missingPct.toFixed(2)}% of total cells
          </div>
        </div>
        <div className="nexus-surface rounded-xl p-4">
          <div className="text-xs text-slate-400">Duplicate Rows</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-white mt-1">
            {profile.duplicateRows}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Exact row matches</div>
        </div>
      </div>

      {/* Automated Cleaning Suggestions + Manual Cleaning Studio */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 nexus-surface rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-300" />
              <span>Suggested Data-Cleaning Operations</span>
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {profile.suggestions.length} detected
            </span>
          </div>

          {profile.suggestions.length === 0 ? (
            <div className="py-6 text-center text-xs text-emerald-300 flex items-center justify-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              <span>Dataset is clean. No missing values, duplicates, or type issues detected.</span>
            </div>
          ) : (
            <div className="divide-y divide-slate-800/80">
              {profile.suggestions.map((s: CleaningSuggestion) => (
                <div key={s.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs text-slate-200">{s.issue}</div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Priority: <span className="capitalize">{s.severity}</span>
                      {s.column ? ` · Column: ${s.column}` : ''}
                    </div>
                  </div>
                  <button
                    disabled={cleaningLoading}
                    onClick={() => onClean(s.operation, s.column)}
                    className="px-3 py-1.5 rounded-lg bg-blue-600/90 hover:bg-blue-500 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                  >
                    {cleaningLoading ? 'Applying...' : s.actionLabel}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-5 nexus-surface rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Wand2 className="w-4 h-4 text-cyan-300" />
            <span>Manual Cleaning Workbench</span>
          </h2>
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Target Column</label>
              <select
                value={activeColName}
                onChange={(e) => setSelectedCol(e.target.value)}
                className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
              >
                {dataset.columns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Operation</label>
              <select
                value={selectedOp}
                onChange={(e) => setSelectedOp(e.target.value as typeof selectedOp)}
                className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-400"
              >
                <option value="impute_median">Impute Missing with Median (Numeric)</option>
                <option value="impute_mean">Impute Missing with Mean (Numeric)</option>
                <option value="impute_mode">Impute Missing with Mode (Most Frequent)</option>
                <option value="drop_missing_rows">Drop Rows Missing This Column</option>
                <option value="convert_numeric">Convert Column to Numeric</option>
                <option value="convert_categorical">Convert Column to Categorical Text</option>
                <option value="clip_outliers">Winsorize Outliers (1.5 × IQR)</option>
              </select>
            </div>
            <div className="flex items-center gap-2 pt-1">
              <button
                disabled={cleaningLoading}
                onClick={() => onClean(selectedOp, activeColName)}
                className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer"
              >
                {cleaningLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Apply Operation</span>
              </button>
              <button
                disabled={cleaningLoading || profile.duplicateRows === 0}
                onClick={() => onClean('drop_duplicates', null)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Deduplicate</span>
              </button>
            </div>
          </div>

          {dataset.cleaningHistory.length > 0 && (
            <div className="pt-3 border-t border-slate-800 space-y-1.5">
              <div className="text-[11px] font-medium text-slate-400">Applied History</div>
              <ul className="space-y-1 max-h-28 overflow-y-auto text-[11px] text-slate-300 font-mono">
                {dataset.cleaningHistory.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Column Schema & Statistics Table */}
      <div className="nexus-surface rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white">Column Schema &amp; Statistical Profile</h2>
          <span className="text-xs text-slate-400">Auto-detected types and summary metrics</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-900/40">
                <th className="py-2.5 px-4 font-medium">Column</th>
                <th className="py-2.5 px-4 font-medium">Detected Type</th>
                <th className="py-2.5 px-4 font-medium text-right">Missing</th>
                <th className="py-2.5 px-4 font-medium text-right">Unique</th>
                <th className="py-2.5 px-4 font-medium text-right">Mean / Mode</th>
                <th className="py-2.5 px-4 font-medium text-right">Median / Top %</th>
                <th className="py-2.5 px-4 font-medium text-right">Min – Max</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {profile.columns.map((c) => (
                <tr key={c.name} className="hover:bg-slate-800/30">
                  <td className="py-2.5 px-4 font-mono text-white font-medium">{c.name}</td>
                  <td className="py-2.5 px-4 text-cyan-300 capitalize">{c.detectedType}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-300">
                    {c.missingCount} ({c.missingPct.toFixed(1)}%)
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-300">
                    {c.uniqueCount}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-300">
                    {c.detectedType === 'numeric'
                      ? c.mean?.toFixed(2) ?? '—'
                      : c.topValues?.[0]?.value ?? '—'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-300">
                    {c.detectedType === 'numeric'
                      ? c.median?.toFixed(2) ?? '—'
                      : c.topValues?.[0]
                      ? `${c.topValues[0].pct.toFixed(1)}%`
                      : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-400">
                    {c.detectedType === 'numeric' && c.min !== undefined && c.max !== undefined
                      ? `${c.min.toFixed(1)} – ${c.max.toFixed(1)}`
                      : 'Categorical'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Interactive Dataset Table Preview */}
      <div className="nexus-surface rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-white">Interactive Dataset Preview</h2>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPageIdx(0);
              }}
              placeholder="Filter rows..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-900/40">
                <th className="py-2.5 px-3 font-mono text-[11px]">#</th>
                {dataset.columns.map((col) => (
                  <th key={col} className="py-2.5 px-3 font-mono whitespace-nowrap">
                    {col}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
              {visibleRows.map((row, idx) => (
                <tr key={idx} className="hover:bg-slate-800/30">
                  <td className="py-2 px-3 text-slate-500">{safePage * pageSize + idx + 1}</td>
                  {dataset.columns.map((col) => (
                    <td key={col} className="py-2 px-3 text-slate-200 whitespace-nowrap">
                      {row[col] === null || row[col] === undefined ? (
                        <span className="text-amber-400/80 italic">null</span>
                      ) : (
                        String(row[col])
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-5 py-3 border-t border-slate-800/80 flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums">
          <span>
            Showing {visibleRows.length} of {filteredRows.length} rows (Page {safePage + 1} / {totalPages})
          </span>
          <div className="flex items-center gap-2">
            <button
              disabled={safePage === 0}
              onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-white disabled:opacity-40 cursor-pointer"
            >
              Prev
            </button>
            <button
              disabled={safePage >= totalPages - 1}
              onClick={() => setPageIdx((p) => Math.min(totalPages - 1, p + 1))}
              className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-white disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
