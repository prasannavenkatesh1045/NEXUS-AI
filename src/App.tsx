import React, { useEffect, useState } from 'react';
import {
  BarChart3,
  BrainCircuit,
  Database,
  FileSpreadsheet,
  FileText,
  Home,
  Layers,
  Menu,
  Settings,
  ShieldAlert,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import { OverviewPage } from './pages/OverviewPage';
import { DatasetsPage } from './pages/DatasetsPage';
import { DataIntelligencePage } from './pages/DataIntelligencePage';
import { EdaPage } from './pages/EdaPage';
import { PredictiveAiPage } from './pages/PredictiveAiPage';
import { AnomalyPage } from './pages/AnomalyPage';
import { ExplainableAiPage } from './pages/ExplainableAiPage';
import { ClusteringPage } from './pages/ClusteringPage';
import { DecisionPage } from './pages/DecisionPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { generateIntelligencePdf } from './engine/pdfReport';
import type {
  ActiveDataset,
  AnomalyAlgorithm,
  AnomalyResult,
  ClusteringAlgorithm,
  ClusteringResult,
  DatasetMetadata,
  EDAResult,
  ExplainabilityResult,
  MLTaskType,
  ModelAlgorithmId,
  PageId,
  PredictionResponse,
  ScenarioComparisonResult,
  TrainedModelArtifact,
  WorkspaceSettings,
} from './types/nexus';

const SETTINGS_STORAGE_KEY = 'nexus_ai_workspace_settings_v1';

const DEFAULT_SETTINGS: WorkspaceSettings = {
  maxUploadRows: 8000,
  defaultTestSplit: 0.2,
  defaultCvFolds: 3,
  randomSeed: 42,
  anomalyContamination: 0.05,
  pythonServiceUrl: '',
  usePythonBackend: false,
};

const NAV_ITEMS: {
  id: PageId;
  label: string;
  group: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', label: 'Overview', group: 'Workspace', icon: Home },
  { id: 'datasets', label: 'Datasets', group: 'Workspace', icon: FileSpreadsheet },
  { id: 'intelligence', label: 'Data Intelligence', group: 'Modules', icon: Database },
  { id: 'eda', label: 'Exploratory Analysis', group: 'Modules', icon: BarChart3 },
  { id: 'predictive', label: 'Predictive AI', group: 'Modules', icon: BrainCircuit },
  { id: 'anomaly', label: 'Anomaly Intelligence', group: 'Modules', icon: ShieldAlert },
  { id: 'explainable', label: 'Explainable AI', group: 'Modules', icon: Sparkles },
  { id: 'clustering', label: 'Clustering & PCA', group: 'Modules', icon: Layers },
  { id: 'decision', label: 'Decision Intelligence', group: 'Modules', icon: Sliders },
  { id: 'reports', label: 'Intelligence Reports', group: 'Output', icon: FileText },
  { id: 'settings', label: 'Settings', group: 'Output', icon: Settings },
];

export default function App() {
  const [activePage, setActivePage] = useState<PageId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [samples, setSamples] = useState<DatasetMetadata[]>([]);
  const [dataset, setDataset] = useState<ActiveDataset | null>(null);
  const [datasetLoading, setDatasetLoading] = useState(false);
  const [datasetError, setDatasetError] = useState<string | null>(null);

  const [cleaningLoading, setCleaningLoading] = useState(false);
  const [eda, setEda] = useState<EDAResult | null>(null);
  const [edaLoading, setEdaLoading] = useState(false);

  const [trainedModels, setTrainedModels] = useState<TrainedModelArtifact[]>([]);
  const [activeModel, setActiveModel] = useState<TrainedModelArtifact | null>(null);
  const [savedModels, setSavedModels] = useState<TrainedModelArtifact[]>([]);
  const [leakageNotes, setLeakageNotes] = useState<string[]>([]);
  const [trainLoading, setTrainLoading] = useState(false);
  const [trainError, setTrainError] = useState<string | null>(null);

  const [anomaly, setAnomaly] = useState<AnomalyResult | null>(null);
  const [anomalyLoading, setAnomalyLoading] = useState(false);
  const [anomalyError, setAnomalyError] = useState<string | null>(null);

  const [explainability, setExplainability] = useState<ExplainabilityResult | null>(null);
  const [explainLoading, setExplainLoading] = useState(false);

  const [clustering, setClustering] = useState<ClusteringResult | null>(null);
  const [clusterLoading, setClusterLoading] = useState(false);
  const [clusterError, setClusterError] = useState<string | null>(null);

  const [scenario, setScenario] = useState<ScenarioComparisonResult | null>(null);

  const [settings, setSettings] = useState<WorkspaceSettings>(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      // ignore storage failure
    }
    return DEFAULT_SETTINGS;
  });

  const handleUpdateSettings = (next: WorkspaceSettings) => {
    setSettings(next);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const fetchEda = async (ds: ActiveDataset) => {
    setEdaLoading(true);
    try {
      const resp = await fetch('/api/ml/eda', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows: ds.rows, columns: ds.columns }),
      });
      if (resp.ok) {
        const data = (await resp.json()) as { eda: EDAResult };
        setEda(data.eda);
      }
    } finally {
      setEdaLoading(false);
    }
  };

  const fetchSavedModels = async () => {
    try {
      const resp = await fetch('/api/workspace/models');
      if (resp.ok) {
        const data = (await resp.json()) as { models: TrainedModelArtifact[] };
        setSavedModels(data.models);
      }
    } catch {
      // ignore
    }
  };

  const resetDownstreamAnalyses = () => {
    setTrainedModels([]);
    setActiveModel(null);
    setLeakageNotes([]);
    setAnomaly(null);
    setExplainability(null);
    setClustering(null);
    setScenario(null);
  };

  const selectSampleDataset = async (id: string) => {
    setDatasetLoading(true);
    setDatasetError(null);
    try {
      const resp = await fetch(`/api/datasets/samples/${encodeURIComponent(id)}`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to load sample dataset.');
      const active = data as ActiveDataset;
      setDataset(active);
      resetDownstreamAnalyses();
      await fetchEda(active);
    } catch (err) {
      setDatasetError(err instanceof Error ? err.message : 'Failed to load dataset.');
    } finally {
      setDatasetLoading(false);
    }
  };

  // Boot: load sample list, saved models, and initialize default dataset
  useEffect(() => {
    (async () => {
      try {
        const resp = await fetch('/api/datasets/samples');
        if (resp.ok) {
          const data = (await resp.json()) as { samples: DatasetMetadata[] };
          setSamples(data.samples);
          if (data.samples.length > 0) {
            // Load Customer Churn as rich initial default dataset
            const defaultSample =
              data.samples.find((s) => s.id === 'customer_churn') ?? data.samples[0];
            await selectSampleDataset(defaultSample.id);
          }
        }
      } catch {
        // ignore boot failure
      }
      await fetchSavedModels();
    })();
  }, []);

  const handleUploadFile = async (file: File) => {
    setDatasetLoading(true);
    setDatasetError(null);
    try {
      const form = new FormData();
      form.append('file', file);
      const resp = await fetch('/api/upload', { method: 'POST', body: form });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Failed to parse uploaded file.');
      const active = data as ActiveDataset;
      setDataset(active);
      resetDownstreamAnalyses();
      await fetchEda(active);
      setActivePage('intelligence');
    } catch (err) {
      setDatasetError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setDatasetLoading(false);
    }
  };

  const handleCleanOperation = async (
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
  ) => {
    if (!dataset) return;
    setCleaningLoading(true);
    try {
      const resp = await fetch('/api/datasets/clean', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rows: dataset.rows,
          columns: dataset.columns,
          operation,
          targetColumn,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Cleaning failed.');
      const updated: ActiveDataset = {
        ...dataset,
        meta: {
          ...dataset.meta,
          rowCount: data.rows.length,
        },
        rows: data.rows,
        profile: data.profile,
        cleaningHistory: [...dataset.cleaningHistory, data.logMessage],
      };
      setDataset(updated);
      await fetchEda(updated);
    } finally {
      setCleaningLoading(false);
    }
  };

  const computeModelExplain = async (model: TrainedModelArtifact, ds: ActiveDataset) => {
    setExplainLoading(true);
    try {
      const resp = await fetch('/api/ml/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model, rows: ds.rows }),
      });
      if (resp.ok) {
        const exp = (await resp.json()) as ExplainabilityResult;
        setExplainability(exp);
      }
    } finally {
      setExplainLoading(false);
    }
  };

  const handleTrainModels = async (params: {
    targetColumn: string;
    featureColumns: string[];
    taskType: MLTaskType;
    algorithms: ModelAlgorithmId[];
    testSplitRatio: number;
    cvFolds: number;
  }) => {
    if (!dataset) return;
    setTrainLoading(true);
    setTrainError(null);
    try {
      const resp = await fetch('/api/ml/train', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          datasetId: dataset.meta.id,
          datasetName: dataset.meta.name,
          rows: dataset.rows,
          targetColumn: params.targetColumn,
          featureColumns: params.featureColumns,
          taskType: params.taskType,
          algorithms: params.algorithms,
          testSplitRatio: params.testSplitRatio,
          cvFolds: params.cvFolds,
          seed: settings.randomSeed,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Training failed.');
      const models = data.models as TrainedModelArtifact[];
      setTrainedModels(models);
      setLeakageNotes(data.leakageNotes ?? []);
      const best = models.find((m) => m.id === data.bestModelId) ?? models[0] ?? null;
      setActiveModel(best);
      if (best) {
        await computeModelExplain(best, dataset);
      }
    } catch (err) {
      setTrainError(err instanceof Error ? err.message : 'Model training error.');
    } finally {
      setTrainLoading(false);
    }
  };

  const handleSelectActiveModel = async (model: TrainedModelArtifact) => {
    setActiveModel(model);
    if (dataset) {
      await computeModelExplain(model, dataset);
    }
  };

  const handlePredict = async (
    model: TrainedModelArtifact,
    inputRow: Record<string, string | number | boolean | null>
  ): Promise<PredictionResponse> => {
    const resp = await fetch('/api/ml/predict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, inputRow }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || 'Prediction failed.');
    return data as PredictionResponse;
  };

  const handleSaveModel = async (model: TrainedModelArtifact) => {
    const resp = await fetch('/api/workspace/models', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(model),
    });
    if (resp.ok) {
      await fetchSavedModels();
    }
  };

  const handleDeleteSavedModel = async (id: string) => {
    const resp = await fetch(`/api/workspace/models/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    if (resp.ok) {
      setSavedModels((prev) => prev.filter((m) => m.id !== id));
    }
  };

  const handleLoadSavedModel = async (model: TrainedModelArtifact) => {
    setTrainedModels((prev) => (prev.some((m) => m.id === model.id) ? prev : [model, ...prev]));
    setActiveModel(model);
    if (dataset) {
      await computeModelExplain(model, dataset);
    }
    setActivePage('predictive');
  };

  const handleRunAnomaly = async (algorithm: AnomalyAlgorithm, contamination: number) => {
    if (!dataset) return;
    setAnomalyLoading(true);
    setAnomalyError(null);
    try {
      const resp = await fetch('/api/ml/anomaly', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rows: dataset.rows,
          columns: dataset.columns,
          algorithm,
          contamination,
          seed: settings.randomSeed,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Anomaly detection failed.');
      setAnomaly(data as AnomalyResult);
    } catch (err) {
      setAnomalyError(err instanceof Error ? err.message : 'Anomaly detection error.');
    } finally {
      setAnomalyLoading(false);
    }
  };

  const handleRunClustering = async (params: {
    algorithm: ClusteringAlgorithm;
    k: number;
    selectedFeatures: string[];
  }) => {
    if (!dataset) return;
    setClusterLoading(true);
    setClusterError(null);
    try {
      const resp = await fetch('/api/ml/cluster', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rows: dataset.rows,
          columns: dataset.columns,
          selectedFeatures: params.selectedFeatures,
          algorithm: params.algorithm,
          k: params.k,
          seed: settings.randomSeed,
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || 'Clustering failed.');
      setClustering(data as ClusteringResult);
    } catch (err) {
      setClusterError(err instanceof Error ? err.message : 'Clustering error.');
    } finally {
      setClusterLoading(false);
    }
  };

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === activePage)?.label ?? 'Overview';

  const navigateTo = (page: PageId) => {
    setActivePage(page);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#060B18] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#080F22] border-r border-sky-400/15 z-30">
        <div className="h-14 px-5 flex items-center border-b border-sky-400/15">
          <button
            onClick={() => navigateTo('overview')}
            className="text-lg font-display font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            NEXUS <span className="text-cyan-400">AI</span>
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {['Workspace', 'Modules', 'Output'].map((group) => (
            <div key={group} className="space-y-1">
              <div className="px-3 text-[11px] font-medium text-slate-500">{group}</div>
              {NAV_ITEMS.filter((i) => i.group === group).map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-blue-600/20 text-cyan-300 border border-cyan-400/30'
                        : 'text-slate-300 hover:text-white hover:bg-slate-800/50 border border-transparent'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-cyan-300' : 'text-slate-400'}`} />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-4 border-t border-sky-400/15 text-[11px] text-slate-400 space-y-1">
          <div className="text-slate-300 font-medium truncate">
            {dataset ? dataset.meta.name : 'No active dataset'}
          </div>
          <div className="font-mono tabular-nums text-slate-500">
            {dataset
              ? `${dataset.profile.rowCount} rows · ${dataset.profile.columnCount} cols`
              : 'Ready to load'}
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-64 max-w-[80vw] bg-[#080F22] border-r border-sky-400/15 flex flex-col h-full z-10">
            <div className="h-14 px-5 flex items-center justify-between border-b border-sky-400/15">
              <span className="text-lg font-display font-bold text-white">
                NEXUS <span className="text-cyan-400">AI</span>
              </span>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white"
                aria-label="Close navigation"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activePage === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => navigateTo(item.id)}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-medium ${
                      active
                        ? 'bg-blue-600/20 text-cyan-300 border border-cyan-400/30'
                        : 'text-slate-300 hover:bg-slate-800/50'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar (3-zone contract) */}
        <header className="sticky top-0 z-20 h-14 nexus-glass border-b border-sky-400/15 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-slate-300 hover:bg-slate-800"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-sm font-medium text-slate-300 truncate">
              <span className="text-slate-500">NEXUS AI</span>
              <span className="mx-2 text-slate-600">/</span>
              <span className="text-white">{currentNavLabel}</span>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums truncate">
            {dataset ? (
              <>
                <span className="text-slate-300 font-sans truncate max-w-[180px]">{dataset.meta.name}</span>
                <span>·</span>
                <span>
                  {dataset.profile.rowCount}×{dataset.profile.columnCount}
                </span>
                <span>·</span>
                <span className="text-cyan-300">Q {dataset.profile.qualityScore.toFixed(0)}</span>
              </>
            ) : (
              <span>No dataset loaded</span>
            )}
          </div>

          <div className="shrink-0">
            {activePage === 'reports' && dataset ? (
              <button
                onClick={() =>
                  generateIntelligencePdf({
                    dataset,
                    eda,
                    models: trainedModels,
                    activeModel,
                    anomaly,
                    explainability,
                    clustering,
                    scenario,
                  })
                }
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Export PDF
              </button>
            ) : (
              <button
                onClick={() => navigateTo('datasets')}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Switch Dataset
              </button>
            )}
          </div>
        </header>

        {/* Active Page Viewport */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1400px] w-full mx-auto">
          {activePage === 'overview' && (
            <OverviewPage
              dataset={dataset}
              eda={eda}
              models={trainedModels}
              activeModel={activeModel}
              anomaly={anomaly}
              explainability={explainability}
              clustering={clustering}
              scenario={scenario}
              onNavigate={navigateTo}
            />
          )}

          {activePage === 'datasets' && (
            <DatasetsPage
              samples={samples}
              activeDataset={dataset}
              loading={datasetLoading}
              error={datasetError}
              onSelectSample={selectSampleDataset}
              onUploadFile={handleUploadFile}
              onNavigate={navigateTo}
            />
          )}

          {activePage === 'intelligence' && (
            <DataIntelligencePage
              dataset={dataset}
              cleaningLoading={cleaningLoading}
              onClean={handleCleanOperation}
              onNavigate={navigateTo}
            />
          )}

          {activePage === 'eda' && (
            <EdaPage
              dataset={dataset}
              eda={eda}
              loading={edaLoading}
              onRefreshEda={async () => {
                if (dataset) await fetchEda(dataset);
              }}
              onNavigate={navigateTo}
            />
          )}

          {activePage === 'predictive' && (
            <PredictiveAiPage
              dataset={dataset}
              trainedModels={trainedModels}
              activeModel={activeModel}
              savedModels={savedModels}
              leakageNotes={leakageNotes}
              defaultTestSplit={settings.defaultTestSplit}
              defaultCvFolds={settings.defaultCvFolds}
              loading={trainLoading}
              error={trainError}
              onTrain={handleTrainModels}
              onSelectModel={handleSelectActiveModel}
              onPredict={handlePredict}
              onSaveModel={handleSaveModel}
              onLoadSavedModel={handleLoadSavedModel}
              onImportModelFile={async (m) => {
                await handleLoadSavedModel(m);
              }}
              onNavigate={navigateTo}
            />
          )}

          {activePage === 'anomaly' && (
            <AnomalyPage
              dataset={dataset}
              result={anomaly}
              defaultContamination={settings.anomalyContamination}
              loading={anomalyLoading}
              error={anomalyError}
              onRunAnomaly={handleRunAnomaly}
              onNavigate={navigateTo}
            />
          )}

          {activePage === 'explainable' && (
            <ExplainableAiPage
              dataset={dataset}
              activeModel={activeModel}
              explainability={explainability}
              loading={explainLoading}
              onRefreshExplain={async () => {
                if (activeModel && dataset) await computeModelExplain(activeModel, dataset);
              }}
              onNavigate={navigateTo}
            />
          )}

          {activePage === 'clustering' && (
            <ClusteringPage
              dataset={dataset}
              result={clustering}
              loading={clusterLoading}
              error={clusterError}
              onRunClustering={handleRunClustering}
              onNavigate={navigateTo}
            />
          )}

          {activePage === 'decision' && (
            <DecisionPage
              dataset={dataset}
              activeModel={activeModel}
              scenario={scenario}
              onScenarioUpdate={setScenario}
              onNavigate={navigateTo}
            />
          )}

          {activePage === 'reports' && (
            <ReportsPage
              dataset={dataset}
              eda={eda}
              models={trainedModels}
              activeModel={activeModel}
              anomaly={anomaly}
              explainability={explainability}
              clustering={clustering}
              scenario={scenario}
              onNavigate={navigateTo}
            />
          )}

          {activePage === 'settings' && (
            <SettingsPage
              settings={settings}
              savedModels={savedModels}
              onUpdateSettings={handleUpdateSettings}
              onDeleteSavedModel={handleDeleteSavedModel}
              onLoadSavedModel={handleLoadSavedModel}
            />
          )}
        </main>
      </div>
    </div>
  );
}
