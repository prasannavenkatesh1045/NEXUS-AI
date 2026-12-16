import React, { useState } from 'react';
import { AlertCircle, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { HorizontalBarChart } from '../components/Charts';
import {
  ActiveDataset,
  ExplainabilityResult,
  PageId,
  TrainedModelArtifact,
} from '../types/nexus';

interface ExplainableAiPageProps {
  dataset: ActiveDataset | null;
  activeModel: TrainedModelArtifact | null;
  explainability: ExplainabilityResult | null;
  loading: boolean;
  onRefreshExplain: () => Promise<void>;
  onNavigate: (page: PageId) => void;
}

export function ExplainableAiPage({
  dataset,
  activeModel,
  explainability,
  loading,
  onRefreshExplain,
  onNavigate,
}: ExplainableAiPageProps) {
  const [selectedSampleIdx, setSelectedSampleIdx] = useState(0);

  if (!dataset || !activeModel) {
    return (
      <div className="nexus-surface rounded-xl p-10 text-center space-y-3">
        <h2 className="text-lg font-semibold text-white">Train a Predictive Model First</h2>
        <p className="text-sm text-slate-400">
          Explainable AI computes global SHAP attributions and individual prediction waterfalls on an active trained model.
        </p>
        <button
          onClick={() => onNavigate('predictive')}
          className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium cursor-pointer"
        >
          Go to Predictive AI Engine
        </button>
      </div>
    );
  }

  const activeSample =
    explainability?.sampleExplanations[selectedSampleIdx] ??
    explainability?.sampleExplanations[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Explainable AI (SHAP &amp; Attribution)</h1>
          <p className="text-xs text-slate-400 mt-1">
            Explaining {activeModel.algorithmLabel} targeting {activeModel.targetColumn}
          </p>
        </div>
        <button
          disabled={loading}
          onClick={onRefreshExplain}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-sky-400/20 text-xs font-medium text-white cursor-pointer"
        >
          {loading ? (
            <Loader2 className="w-3.5 h-3.5 text-cyan-300 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5 text-cyan-300" />
          )}
          <span>Recompute SHAP</span>
        </button>
      </div>

      {/* Causation Warning */}
      <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-4 flex items-start gap-3 text-xs text-amber-200">
        <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          {explainability?.causationDisclaimer ??
            'Feature importance and SHAP attributions quantify predictive contribution within the trained model. They reflect observational patterns in data and never prove causation.'}
        </p>
      </div>

      {explainability && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Global SHAP Importance */}
          <div className="lg:col-span-6 nexus-surface rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-cyan-300" />
              <span>Global Mean |SHAP| Impact</span>
            </h2>
            <HorizontalBarChart
              items={explainability.globalFeatures.slice(0, 10).map((f) => ({
                label: f.feature,
                value: f.meanAbsShap,
                formatted: f.meanAbsShap.toFixed(4),
              }))}
            />

            <div className="pt-3 border-t border-slate-800 space-y-2">
              <h3 className="text-xs font-medium text-slate-300">Plain-Language Global Drivers</h3>
              <ul className="space-y-1.5 text-xs text-slate-400">
                {explainability.globalFeatures.slice(0, 5).map((f) => (
                  <li key={f.feature}>
                    <span className="font-mono text-slate-200">{f.feature}:</span> {f.summaryText}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Individual Prediction Explanation */}
          <div className="lg:col-span-6 nexus-surface rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-white">Individual Prediction Explanation</h2>
              <select
                value={selectedSampleIdx}
                onChange={(e) => setSelectedSampleIdx(Number(e.target.value))}
                className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-1.5 text-xs text-white"
              >
                {explainability.sampleExplanations.map((s, idx) => (
                  <option key={s.rowIndex} value={idx}>
                    Row #{s.rowIndex + 1} (Pred: {String(s.predictedValue)})
                  </option>
                ))}
              </select>
            </div>

            {activeSample && (
              <>
                <div className="grid grid-cols-3 gap-3 p-3 rounded-lg bg-slate-900/70 border border-slate-800 text-xs font-mono tabular-nums">
                  <div>
                    <div className="text-slate-400 font-sans">Baseline</div>
                    <div className="text-slate-200 font-semibold mt-0.5">
                      {activeModel.taskType === 'classification'
                        ? `${(activeSample.baseValue * 100).toFixed(1)}%`
                        : activeSample.baseValue.toFixed(2)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-sans">Predicted</div>
                    <div className="text-cyan-300 font-semibold mt-0.5">
                      {String(activeSample.predictedValue)}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-sans">Actual Target</div>
                    <div className="text-slate-200 font-semibold mt-0.5">
                      {activeSample.actualTarget !== null ? String(activeSample.actualTarget) : '—'}
                    </div>
                  </div>
                </div>

                <p className="text-xs text-slate-300 leading-relaxed bg-slate-900/40 p-3 rounded-lg border border-slate-800/80">
                  {activeSample.narrative}
                </p>

                <div>
                  <div className="text-[11px] text-slate-400 mb-2">
                    SHAP Waterfall Contributions (Cyan = pushes higher · Amber = pushes lower)
                  </div>
                  <HorizontalBarChart
                    diverging
                    items={activeSample.contributions.slice(0, 10).map((c) => ({
                      label: c.feature,
                      subLabel: c.value !== null ? String(c.value) : 'null',
                      value: c.shapValue,
                      formatted: `${c.shapValue >= 0 ? '+' : ''}${c.shapValue.toFixed(4)}`,
                    }))}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
