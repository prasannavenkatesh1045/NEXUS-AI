import React, { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, Server, Trash2 } from 'lucide-react';
import { TrainedModelArtifact, WorkspaceSettings } from '../types/nexus';

interface SettingsPageProps {
  settings: WorkspaceSettings;
  savedModels: TrainedModelArtifact[];
  onUpdateSettings: (next: WorkspaceSettings) => void;
  onDeleteSavedModel: (id: string) => Promise<void>;
  onLoadSavedModel: (model: TrainedModelArtifact) => void;
}

interface HealthInfo {
  status: string;
  engine: string;
  pythonServiceConfigured: boolean;
  pythonServiceHealthy: boolean;
  maxUploadMb: number;
  maxRows: number;
}

export function SettingsPage({
  settings,
  savedModels,
  onUpdateSettings,
  onDeleteSavedModel,
  onLoadSavedModel,
}: SettingsPageProps) {
  const [health, setHealth] = useState<HealthInfo | null>(null);
  const [checking, setChecking] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const checkHealth = async () => {
    setChecking(true);
    try {
      const resp = await fetch('/api/health');
      if (resp.ok) {
        setHealth((await resp.json()) as HealthInfo);
      }
    } finally {
      setChecking(false);
    }
  };

  useEffect(() => {
    checkHealth();
  }, []);

  const handleSave = () => {
    onUpdateSettings(settings);
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-white">Workspace Settings &amp; Engine Architecture</h1>
        <p className="text-xs text-slate-400 mt-1">
          Configure modeling defaults, inspect backend compute runtime, and manage saved model artifacts.
        </p>
      </div>

      {savedNotice && (
        <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/30 p-3 flex items-center gap-2 text-xs text-cyan-200">
          <CheckCircle2 className="w-4 h-4" />
          <span>Workspace settings saved locally.</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Modeling Defaults */}
        <section className="lg:col-span-6 nexus-surface rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">ML &amp; Analytics Defaults</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-slate-400 mb-1">Default Test Split Ratio</label>
              <input
                type="number"
                min={0.1}
                max={0.4}
                step={0.05}
                value={settings.defaultTestSplit}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, defaultTestSplit: Number(e.target.value) || 0.2 })
                }
                className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Default CV Folds</label>
              <select
                value={settings.defaultCvFolds}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, defaultCvFolds: Number(e.target.value) })
                }
                className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs font-mono text-white"
              >
                <option value={2}>2 Folds</option>
                <option value={3}>3 Folds</option>
                <option value={5}>5 Folds</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Random Seed</label>
              <input
                type="number"
                value={settings.randomSeed}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, randomSeed: Number(e.target.value) || 42 })
                }
                className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs font-mono text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-400 mb-1">Default Anomaly Contamination</label>
              <input
                type="number"
                min={0.01}
                max={0.25}
                step={0.01}
                value={settings.anomalyContamination}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    anomalyContamination: Number(e.target.value) || 0.05,
                  })
                }
                className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs font-mono text-white"
              />
            </div>
          </div>
          <button
            onClick={handleSave}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
          >
            Save Preferences
          </button>
        </section>

        {/* Runtime & Python Microservice Status */}
        <section className="lg:col-span-6 nexus-surface rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Server className="w-4 h-4 text-cyan-300" />
              <span>Analytics Backend Runtime</span>
            </h2>
            <button
              onClick={checkHealth}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${checking ? 'animate-spin' : ''}`} />
              <span>Verify</span>
            </button>
          </div>
          {health ? (
            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1.5 border-b border-slate-800/80">
                <span className="text-slate-400">Active Compute Engine</span>
                <span className="text-cyan-300 font-medium">{health.engine}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800/80">
                <span className="text-slate-400">Upload &amp; Processing Limits</span>
                <span className="font-mono tabular-nums text-slate-200">
                  {health.maxUploadMb} MB · {health.maxRows.toLocaleString()} rows
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-slate-800/80">
                <span className="text-slate-400">Optional Python FastAPI Service</span>
                <span className="font-mono text-slate-300">
                  {health.pythonServiceConfigured
                    ? health.pythonServiceHealthy
                      ? 'Connected'
                      : 'Configured (Offline)'
                    : 'Standalone Node.js Active'}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
                Core ML algorithms (Logistic/Ridge Regression, CART Decision Trees, Random Forest, Gradient
                Boosting, Isolation Forest, LOF, K-Means++, Hierarchical Ward, PCA, and SHAP attributions) execute
                natively on the Node.js server with zero external API keys required. An optional Python scikit-learn
                service is provided in <span className="font-mono text-slate-300">python_service/main.py</span>.
              </p>
            </div>
          ) : (
            <div className="text-xs text-slate-400">Checking backend runtime...</div>
          )}
        </section>
      </div>

      {/* Saved Models Manager */}
      <section className="nexus-surface rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/80">
          <h2 className="text-sm font-semibold text-white">Saved Models Repository ({savedModels.length})</h2>
        </div>
        {savedModels.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-400">
            No models saved yet. Train a model in Predictive AI and click &ldquo;Save Model&rdquo; to persist it here.
          </div>
        ) : (
          <div className="divide-y divide-slate-800/70">
            {savedModels.map((m) => (
              <div key={m.id} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-white">{m.name}</div>
                  <div className="text-[11px] text-slate-400 font-mono tabular-nums">
                    Dataset: {m.datasetName} · {m.cvMetricName} CV {m.cvScoreMean.toFixed(3)} · Saved{' '}
                    {new Date(m.createdAt).toLocaleDateString()}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => onLoadSavedModel(m)}
                    className="px-3 py-1.5 rounded bg-blue-600 hover:bg-blue-500 text-xs text-white cursor-pointer"
                  >
                    Load Into Workspace
                  </button>
                  <button
                    onClick={() => onDeleteSavedModel(m.id)}
                    className="p-1.5 rounded bg-slate-800 hover:bg-rose-900/60 text-slate-300 hover:text-rose-200 cursor-pointer"
                    aria-label="Delete saved model"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
