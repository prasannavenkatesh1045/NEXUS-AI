import React, { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Database, FileSpreadsheet, Loader2, Upload } from 'lucide-react';
import { ActiveDataset, DatasetMetadata, PageId } from '../types/nexus';

interface DatasetsPageProps {
  samples: DatasetMetadata[];
  activeDataset: ActiveDataset | null;
  loading: boolean;
  error: string | null;
  onSelectSample: (id: string) => Promise<void>;
  onUploadFile: (file: File) => Promise<void>;
  onNavigate: (page: PageId) => void;
}

export function DatasetsPage({
  samples,
  activeDataset,
  loading,
  error,
  onSelectSample,
  onUploadFile,
  onNavigate,
}: DatasetsPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    await onUploadFile(files[0]);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Dataset Workspace</h1>
          <p className="text-sm text-slate-400 mt-1">
            Upload a CSV or Excel workbook (up to 15 MB / 8,000 rows) or choose a curated domain dataset below.
          </p>
        </div>
        {activeDataset && (
          <button
            onClick={() => onNavigate('intelligence')}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Inspect Active Dataset
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 flex items-start gap-3 text-sm text-rose-200">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-medium">Dataset Operation Error</div>
            <div className="text-xs text-rose-300 mt-0.5">{error}</div>
          </div>
        </div>
      )}

      {/* Upload Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setDragActive(false);
          await handleFiles(e.dataTransfer.files);
        }}
        className={`nexus-surface rounded-xl p-8 text-center transition-colors ${
          dragActive ? 'border-cyan-400 bg-cyan-950/20' : ''
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.xlsx,.xls"
          className="hidden"
          onChange={(e) => handleFiles(e.target.files)}
        />
        <div className="max-w-lg mx-auto space-y-3">
          <div className="w-11 h-11 rounded-lg bg-blue-500/15 border border-cyan-400/25 flex items-center justify-center mx-auto">
            {loading ? (
              <Loader2 className="w-5 h-5 text-cyan-300 animate-spin" />
            ) : (
              <Upload className="w-5 h-5 text-cyan-300" />
            )}
          </div>
          <h2 className="text-base font-semibold text-white">Upload CSV or Excel Dataset</h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Drag and drop a <span className="font-mono text-slate-300">.csv</span>,{' '}
            <span className="font-mono text-slate-300">.xlsx</span>, or{' '}
            <span className="font-mono text-slate-300">.xls</span> file here, or click to browse. Columns are
            automatically profiled and type-inferred on ingestion.
          </p>
          <div className="pt-1">
            <button
              disabled={loading}
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-400/25 text-white text-xs font-medium transition-colors disabled:opacity-50 cursor-pointer"
            >
              {loading ? 'Processing File...' : 'Choose File from Computer'}
            </button>
          </div>
        </div>
      </div>

      {/* Built-in Sample Datasets */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Built-In Domain Datasets</h2>
            <p className="text-xs text-slate-400">
              Clearly labelled synthetic benchmarks spanning 7 real-world domains with controlled missingness and anomalies.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-400">{samples.length} datasets available</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {samples.map((s) => {
            const isActive = activeDataset?.meta.id === s.id;
            return (
              <div
                key={s.id}
                className={`nexus-surface rounded-xl p-5 flex flex-col justify-between gap-4 transition-colors ${
                  isActive ? 'border-cyan-400/60' : ''
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="text-cyan-300 font-medium">{s.domain}</span>
                    <span className="font-mono tabular-nums">
                      {s.rowCount} rows · {s.columnCount} cols
                    </span>
                  </div>
                  <h3 className="text-base font-semibold text-white flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-blue-400 shrink-0" />
                    <span className="truncate">{s.name}</span>
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">{s.description}</p>
                  <div className="text-[11px] text-slate-400 pt-1">
                    <span className="text-slate-500">Source:</span> {s.sourceLabel}
                    <span className="mx-1.5">·</span>
                    <span className="text-slate-500">Suitable:</span> {s.suitableAnalyses.join(', ')}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-3">
                  {s.recommendedTarget ? (
                    <span className="text-[11px] font-mono text-slate-400 truncate">
                      Target: {s.recommendedTarget}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500">Multi-target</span>
                  )}
                  <button
                    disabled={loading}
                    onClick={() => onSelectSample(s.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      isActive
                        ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                        : 'bg-blue-600 hover:bg-blue-500 text-white'
                    }`}
                  >
                    {isActive ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Active</span>
                      </>
                    ) : (
                      <>
                        <Database className="w-3.5 h-3.5" />
                        <span>Load Dataset</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
