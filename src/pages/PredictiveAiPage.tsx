import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BrainCircuit,
  Download,
  FolderOpen,
  Loader2,
  Play,
  Save,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  ConfusionMatrixGrid,
  HorizontalBarChart,
  LineSeriesChart,
  ScatterPlotChart,
} from '../components/Charts';
import {
  ActiveDataset,
  MLTaskType,
  ModelAlgorithmId,
  PageId,
  PredictionResponse,
  TrainedModelArtifact,
} from '../types/nexus';
import { downloadJson } from '../utils/exportCsv';

interface PredictiveAiPageProps {
  dataset: ActiveDataset | null;
  trainedModels: TrainedModelArtifact[];
  activeModel: TrainedModelArtifact | null;
  savedModels: TrainedModelArtifact[];
  leakageNotes: string[];
  defaultTestSplit: number;
  defaultCvFolds: number;
  loading: boolean;
  error: string | null;
  onTrain: (params: {
    targetColumn: string;
    featureColumns: string[];
    taskType: MLTaskType;
    algorithms: ModelAlgorithmId[];
    testSplitRatio: number;
    cvFolds: number;
  }) => Promise<void>;
  onSelectModel: (model: TrainedModelArtifact) => void;
  onPredict: (
    model: TrainedModelArtifact,
    inputs: Record<string, string | number | boolean | null>
  ) => Promise<PredictionResponse>;
  onSaveModel: (model: TrainedModelArtifact) => Promise<void>;
  onLoadSavedModel: (model: TrainedModelArtifact) => void;
  onImportModelFile: (model: TrainedModelArtifact) => Promise<void>;
  onNavigate: (page: PageId) => void;
}

export function PredictiveAiPage({
  dataset,
  trainedModels,
  activeModel,
  savedModels,
  leakageNotes,
  defaultTestSplit,
  defaultCvFolds,
  loading,
  error,
  onTrain,
  onSelectModel,
  onPredict,
  onSaveModel,
  onLoadSavedModel,
  onImportModelFile,
  onNavigate,
}: PredictiveAiPageProps) {
  const [targetColumn, setTargetColumn] = useState<string>('');
  const [taskType, setTaskType] = useState<MLTaskType>('classification');
  const [selectedFeatures, setSelectedFeatures] = useState<string[]>([]);
  const [selectedAlgos, setSelectedAlgos] = useState<ModelAlgorithmId[]>([
    'logistic_regression',
    'decision_tree',
    'random_forest',
    'gradient_boosting',
  ]);
  const [testSplit, setTestSplit] = useState<number>(defaultTestSplit);
  const [cvFolds, setCvFolds] = useState<number>(defaultCvFolds);

  const [predictInputs, setPredictInputs] = useState<Record<string, string | number>>({});
  const [predictionResult, setPredictionResult] = useState<PredictionResponse | null>(null);
  const [predictLoading, setPredictLoading] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const modelFileRef = useRef<HTMLInputElement | null>(null);

  // Sync defaults when dataset changes
  useEffect(() => {
    if (!dataset) return;
    const recTarget =
      dataset.meta.recommendedTarget && dataset.columns.includes(dataset.meta.recommendedTarget)
        ? dataset.meta.recommendedTarget
        : dataset.columns[dataset.columns.length - 1];
    setTargetColumn(recTarget);

    const colProf = dataset.profile.columns.find((c) => c.name === recTarget);
    const inferredTask: MLTaskType =
      dataset.meta.recommendedTask ??
      (colProf?.detectedType === 'numeric' && (colProf.uniqueCount ?? 0) > 12
        ? 'regression'
        : 'classification');
    setTaskType(inferredTask);

    setSelectedFeatures(
      dataset.columns.filter((c) => {
        if (c === recTarget) return false;
        const p = dataset.profile.columns.find((cp) => cp.name === c);
        return p?.detectedType !== 'datetime';
      })
    );
  }, [dataset?.meta.id]);

  // Update available algorithms when taskType toggles
  useEffect(() => {
    if (taskType === 'classification') {
      setSelectedAlgos(['logistic_regression', 'decision_tree', 'random_forest', 'gradient_boosting']);
    } else {
      setSelectedAlgos(['linear_regression', 'decision_tree', 'random_forest', 'gradient_boosting']);
    }
  }, [taskType]);

  // Initialize prediction input defaults when activeModel changes
  useEffect(() => {
    if (!activeModel || !dataset) return;
    const defaults: Record<string, string | number> = {};
    for (const feat of activeModel.featureColumns) {
      if (activeModel.numericFeatures.includes(feat)) {
        const colProf = dataset.profile.columns.find((c) => c.name === feat);
        defaults[feat] = Number((colProf?.median ?? activeModel.preprocessingSummary.imputedNumerics[feat] ?? 0).toFixed(2));
      } else {
        defaults[feat] = activeModel.preprocessingSummary.imputedCategoricals[feat] ?? '';
      }
    }
    setPredictInputs(defaults);
    setPredictionResult(null);
  }, [activeModel?.id]);

  const targetProfile = useMemo(
    () => dataset?.profile.columns.find((c) => c.name === targetColumn),
    [dataset, targetColumn]
  );

  if (!dataset) {
    return (
      <div className="nexus-surface rounded-xl p-10 text-center space-y-3">
        <h2 className="text-lg font-semibold text-white">No Active Dataset for Predictive Modeling</h2>
        <p className="text-sm text-slate-400">
          Select or upload a dataset first to train classification or regression models.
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

  const availableAlgorithms: { id: ModelAlgorithmId; label: string }[] =
    taskType === 'classification'
      ? [
          { id: 'logistic_regression', label: 'Logistic Regression' },
          { id: 'decision_tree', label: 'Decision Tree (CART)' },
          { id: 'random_forest', label: 'Random Forest' },
          { id: 'gradient_boosting', label: 'Gradient Boosting' },
        ]
      : [
          { id: 'linear_regression', label: 'Ridge Linear Regression' },
          { id: 'decision_tree', label: 'Decision Tree (CART)' },
          { id: 'random_forest', label: 'Random Forest' },
          { id: 'gradient_boosting', label: 'Gradient Boosting' },
        ];

  const toggleFeature = (col: string) => {
    setSelectedFeatures((prev) =>
      prev.includes(col) ? prev.filter((c) => c !== col) : [...prev, col]
    );
  };

  const toggleAlgo = (id: ModelAlgorithmId) => {
    setSelectedAlgos((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  };

  const handleTrainClick = async () => {
    if (!targetColumn || selectedFeatures.length === 0 || selectedAlgos.length === 0) return;
    await onTrain({
      targetColumn,
      featureColumns: selectedFeatures.filter((f) => f !== targetColumn),
      taskType,
      algorithms: selectedAlgos,
      testSplitRatio: testSplit,
      cvFolds,
    });
  };

  const handleRunPredict = async () => {
    if (!activeModel) return;
    setPredictLoading(true);
    try {
      const res = await onPredict(activeModel, predictInputs);
      setPredictionResult(res);
    } finally {
      setPredictLoading(false);
    }
  };

  const handleSaveToWorkspace = async () => {
    if (!activeModel) return;
    await onSaveModel(activeModel);
    setSaveNotice(`Saved "${activeModel.name}" to workspace.`);
    setTimeout(() => setSaveNotice(null), 3500);
  };

  const handleImportJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as TrainedModelArtifact;
      if (parsed && parsed.serializedModel && parsed.algorithm) {
        await onImportModelFile(parsed);
        setSaveNotice(`Loaded "${parsed.name}" from file.`);
        setTimeout(() => setSaveNotice(null), 3500);
      }
    } catch {
      setSaveNotice('Failed to parse model JSON file.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Predictive AI Engine</h1>
          <p className="text-xs text-slate-400 mt-1">
            {dataset.meta.name} · Leakage-safe preprocessing, multi-model training, cross-validation, and live inference
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={modelFileRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={handleImportJson}
          />
          <button
            onClick={() => modelFileRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Import Model JSON</span>
          </button>
          {activeModel && (
            <button
              onClick={() => onNavigate('explainable')}
              className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white cursor-pointer"
            >
              Explain Active Model
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {saveNotice && (
        <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/30 p-3 text-xs text-cyan-200">
          {saveNotice}
        </div>
      )}

      {/* Training Configuration Studio */}
      <section className="nexus-surface rounded-xl p-5 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Target Column</label>
            <select
              value={targetColumn}
              onChange={(e) => {
                const next = e.target.value;
                setTargetColumn(next);
                const prof = dataset.profile.columns.find((c) => c.name === next);
                if (prof?.detectedType === 'numeric' && prof.uniqueCount > 12) {
                  setTaskType('regression');
                } else {
                  setTaskType('classification');
                }
              }}
              className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white"
            >
              {dataset.columns
                .filter((c) => {
                  const p = dataset.profile.columns.find((cp) => cp.name === c);
                  return p?.detectedType !== 'datetime';
                })
                .map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Task Type</label>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-900 border border-slate-800">
              <button
                onClick={() => setTaskType('classification')}
                className={`py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                  taskType === 'classification'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Classification
              </button>
              <button
                onClick={() => setTaskType('regression')}
                className={`py-1.5 rounded text-xs font-medium transition-colors cursor-pointer ${
                  taskType === 'regression'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Regression
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">
              Test Split Ratio ({Math.round(testSplit * 100)}%)
            </label>
            <input
              type="range"
              min={0.15}
              max={0.35}
              step={0.05}
              value={testSplit}
              onChange={(e) => setTestSplit(Number(e.target.value))}
              className="w-full accent-cyan-400 mt-2"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1.5">Cross-Validation Folds ({cvFolds})</label>
            <select
              value={cvFolds}
              onChange={(e) => setCvFolds(Number(e.target.value))}
              className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white"
            >
              <option value={2}>2-Fold CV</option>
              <option value={3}>3-Fold CV</option>
              <option value={5}>5-Fold CV</option>
            </select>
          </div>
        </div>

        {/* Algorithms & Features */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-2 border-t border-slate-800/80">
          <div className="lg:col-span-5 space-y-2">
            <div className="text-xs font-medium text-slate-300">Models to Train &amp; Compare</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {availableAlgorithms.map((a) => {
                const checked = selectedAlgos.includes(a.id);
                return (
                  <label
                    key={a.id}
                    className={`flex items-center gap-2 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-blue-950/40 border-cyan-400/50 text-white'
                        : 'bg-slate-900/50 border-slate-800 text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAlgo(a.id)}
                      className="accent-cyan-400"
                    />
                    <span>{a.label}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-300">
                Input Features ({selectedFeatures.filter((f) => f !== targetColumn).length} selected)
              </span>
              <span className="text-slate-400 font-mono tabular-nums">
                Target unique values: {targetProfile?.uniqueCount ?? '—'}
              </span>
            </div>
            <div className="flex flex-wrap gap-2 max-h-28 overflow-y-auto p-2 rounded-lg bg-slate-900/50 border border-slate-800/80">
              {dataset.columns
                .filter((c) => c !== targetColumn)
                .map((col) => {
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
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-800/80">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <ShieldCheck className="w-4 h-4 text-cyan-300 shrink-0" />
            <span>
              Imputation, standardization, and encoding are fitted strictly on training partitions to prevent data leakage.
            </span>
          </div>
          <button
            disabled={loading || selectedAlgos.length === 0 || selectedFeatures.length === 0}
            onClick={handleTrainClick}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            <span>{loading ? 'Training & Cross-Validating...' : 'Train & Compare Models'}</span>
          </button>
        </div>
      </section>

      {/* Model Comparison Table */}
      {trainedModels.length > 0 && (
        <section className="nexus-surface rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800/80 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Model Leaderboard &amp; Cross-Validation</h2>
            <div className="text-[11px] text-slate-400">
              {leakageNotes[0] ?? 'Evaluated on held-out test partition'}
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 bg-slate-900/40">
                  <th className="py-2.5 px-4 font-medium">Algorithm</th>
                  {trainedModels[0].taskType === 'classification' ? (
                    <>
                      <th className="py-2.5 px-4 font-medium text-right">Accuracy</th>
                      <th className="py-2.5 px-4 font-medium text-right">Precision</th>
                      <th className="py-2.5 px-4 font-medium text-right">Recall</th>
                      <th className="py-2.5 px-4 font-medium text-right">F1-Score</th>
                      <th className="py-2.5 px-4 font-medium text-right">ROC-AUC</th>
                    </>
                  ) : (
                    <>
                      <th className="py-2.5 px-4 font-medium text-right">MAE</th>
                      <th className="py-2.5 px-4 font-medium text-right">MSE</th>
                      <th className="py-2.5 px-4 font-medium text-right">RMSE</th>
                      <th className="py-2.5 px-4 font-medium text-right">R²</th>
                    </>
                  )}
                  <th className="py-2.5 px-4 font-medium text-right">CV ({trainedModels[0].cvMetricName})</th>
                  <th className="py-2.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 font-mono tabular-nums">
                {trainedModels.map((m) => {
                  const isSel = activeModel?.id === m.id;
                  return (
                    <tr
                      key={m.id}
                      onClick={() => onSelectModel(m)}
                      className={`cursor-pointer transition-colors ${
                        isSel ? 'bg-blue-950/40' : 'hover:bg-slate-800/30'
                      }`}
                    >
                      <td className="py-2.5 px-4 font-sans font-medium text-white">
                        {m.algorithmLabel}
                        {isSel && <span className="ml-2 text-[11px] text-cyan-300 font-normal">Active</span>}
                      </td>
                      {m.taskType === 'classification' ? (
                        <>
                          <td className="py-2.5 px-4 text-right text-cyan-300">
                            {((m.classificationMetrics?.accuracy ?? 0) * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-200">
                            {((m.classificationMetrics?.precision ?? 0) * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-200">
                            {((m.classificationMetrics?.recall ?? 0) * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-200">
                            {((m.classificationMetrics?.f1Score ?? 0) * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-300">
                            {m.classificationMetrics?.rocAuc !== null &&
                            m.classificationMetrics?.rocAuc !== undefined
                              ? m.classificationMetrics.rocAuc.toFixed(3)
                              : 'N/A'}
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-2.5 px-4 text-right text-slate-200">
                            {m.regressionMetrics?.mae.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-400">
                            {m.regressionMetrics?.mse.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-4 text-right text-slate-200">
                            {m.regressionMetrics?.rmse.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-4 text-right text-cyan-300">
                            {m.regressionMetrics?.r2.toFixed(3)}
                          </td>
                        </>
                      )}
                      <td className="py-2.5 px-4 text-right text-slate-300">
                        {m.taskType === 'classification'
                          ? `${(m.cvScoreMean * 100).toFixed(1)}% ± ${(m.cvScoreStd * 100).toFixed(1)}%`
                          : `${m.cvScoreMean.toFixed(3)} ± ${m.cvScoreStd.toFixed(3)}`}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectModel(m);
                          }}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs font-sans text-white cursor-pointer"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Active Model Evaluation & Live Prediction */}
      {activeModel && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
          {/* Evaluation Charts */}
          <div className="xl:col-span-7 space-y-5">
            <div className="nexus-surface rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Model Evaluation · {activeModel.algorithmLabel}
                  </h2>
                  <p className="text-[11px] text-slate-400 font-mono tabular-nums">
                    Train: {activeModel.trainRows} rows · Test: {activeModel.testRows} rows · Target:{' '}
                    {activeModel.targetColumn}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleSaveToWorkspace}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-400/20 text-xs text-white cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 text-cyan-300" />
                    <span>Save Model</span>
                  </button>
                  <button
                    onClick={() => downloadJson(`${activeModel.id}.nexus-model.json`, activeModel)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export JSON</span>
                  </button>
                </div>
              </div>

              {activeModel.taskType === 'classification' && activeModel.classificationMetrics ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2">
                  <div>
                    <h3 className="text-xs font-medium text-slate-300 mb-2">Confusion Matrix</h3>
                    <ConfusionMatrixGrid
                      labels={activeModel.classificationMetrics.confusionMatrix.labels}
                      matrix={activeModel.classificationMetrics.confusionMatrix.matrix}
                    />
                  </div>
                  <div>
                    <h3 className="text-xs font-medium text-slate-300 mb-2">
                      ROC Curve{' '}
                      {activeModel.classificationMetrics.rocAuc !== null
                        ? `(AUC = ${activeModel.classificationMetrics.rocAuc.toFixed(3)})`
                        : '(Binary only)'}
                    </h3>
                    {activeModel.classificationMetrics.rocCurve ? (
                      <LineSeriesChart
                        xLabels={activeModel.classificationMetrics.rocCurve.map((p) =>
                          p.fpr.toFixed(2)
                        )}
                        series={[
                          {
                            name: 'TPR (Sensitivity)',
                            color: '#22D3EE',
                            values: activeModel.classificationMetrics.rocCurve.map((p) => p.tpr),
                          },
                        ]}
                        yLabel="False Positive Rate"
                        diagonalBaseline
                        height={210}
                      />
                    ) : (
                      <div className="text-xs text-slate-400 py-8">
                        ROC curve is plotted for binary classification targets.
                      </div>
                    )}
                  </div>
                </div>
              ) : activeModel.regressionMetrics ? (
                <div className="pt-2">
                  <h3 className="text-xs font-medium text-slate-300 mb-2">
                    Actual vs. Predicted Values (Test Set)
                  </h3>
                  <ScatterPlotChart
                    points={activeModel.regressionMetrics.residualsSample.map((p) => ({
                      x: p.actual,
                      y: p.predicted,
                      color: '#22D3EE',
                      label: `Actual ${p.actual} · Pred ${p.predicted} (Err ${p.residual})`,
                    }))}
                    xLabel={`Actual ${activeModel.targetColumn}`}
                    yLabel={`Predicted ${activeModel.targetColumn}`}
                    diagonalLine
                    height={240}
                  />
                </div>
              ) : null}
            </div>

            <div className="nexus-surface rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Normalized Feature Importance</h3>
              <HorizontalBarChart
                items={activeModel.featureImportances.slice(0, 8).map((f) => ({
                  label: f.feature,
                  value: f.importance,
                  formatted: `${(f.importance * 100).toFixed(1)}%`,
                }))}
              />
              <div className="pt-3 border-t border-slate-800 space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-amber-300">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Model Limitations &amp; Leakage Safeguards</span>
                </div>
                <ul className="space-y-1 text-xs text-slate-400">
                  {activeModel.limitations.map((lim, i) => (
                    <li key={i}>• {lim}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Interactive Prediction Interface */}
          <div className="xl:col-span-5 space-y-5">
            <div className="nexus-surface rounded-xl p-5 space-y-4">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <BrainCircuit className="w-4 h-4 text-cyan-300" />
                <span>Predict on New Inputs</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[340px] overflow-y-auto pr-1">
                {activeModel.featureColumns.map((feat) => {
                  const isNum = activeModel.numericFeatures.includes(feat);
                  const categories = activeModel.preprocessingSummary.encodedCategories[feat] ?? [];
                  return (
                    <div key={feat}>
                      <label className="block text-[11px] font-mono text-slate-400 mb-1 truncate">
                        {feat}
                      </label>
                      {isNum || categories.length === 0 ? (
                        <input
                          type={isNum ? 'number' : 'text'}
                          step="any"
                          value={predictInputs[feat] ?? ''}
                          onChange={(e) =>
                            setPredictInputs((prev) => ({
                              ...prev,
                              [feat]: isNum ? Number(e.target.value) : e.target.value,
                            }))
                          }
                          className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs font-mono text-white"
                        />
                      ) : (
                        <select
                          value={String(predictInputs[feat] ?? categories[0] ?? '')}
                          onChange={(e) =>
                            setPredictInputs((prev) => ({ ...prev, [feat]: e.target.value }))
                          }
                          className="w-full rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                        >
                          {categories.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  );
                })}
              </div>
              <button
                disabled={predictLoading}
                onClick={handleRunPredict}
                className="w-full py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {predictLoading ? 'Scoring...' : 'Run Prediction'}
              </button>

              {predictionResult && (
                <div className="p-4 rounded-lg bg-slate-900/90 border border-cyan-500/30 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-slate-400">Predicted {activeModel.targetColumn}</span>
                    <span className="text-lg font-semibold font-mono tabular-nums text-cyan-300">
                      {String(predictionResult.predictedValue)}
                    </span>
                  </div>
                  {predictionResult.classProbabilities && (
                    <div className="space-y-1">
                      {predictionResult.classProbabilities.map((cp) => (
                        <div key={cp.label} className="flex items-center justify-between text-xs font-mono tabular-nums">
                          <span className="text-slate-300">{cp.label}</span>
                          <span className="text-cyan-200">{(cp.probability * 100).toFixed(1)}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="text-xs text-slate-300 leading-relaxed pt-1 border-t border-slate-800">
                    {predictionResult.plainLanguageExplanation}
                  </p>
                </div>
              )}
            </div>

            {/* Saved Models Library */}
            {savedModels.length > 0 && (
              <div className="nexus-surface rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-cyan-300" />
                  <span>Saved Workspace Models ({savedModels.length})</span>
                </h3>
                <div className="divide-y divide-slate-800/80 max-h-48 overflow-y-auto">
                  {savedModels.map((sm) => (
                    <div key={sm.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-white truncate">{sm.name}</div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {sm.datasetName} · {sm.cvMetricName} {sm.cvScoreMean.toFixed(3)}
                        </div>
                      </div>
                      <button
                        onClick={() => onLoadSavedModel(sm)}
                        className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-cyan-300 shrink-0 cursor-pointer"
                      >
                        Load
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
