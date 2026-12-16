import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowRight, RotateCcw, Sliders } from 'lucide-react';
import { LineSeriesChart } from '../components/Charts';
import { runScenarioComparison } from '../engine/decision';
import { parseNumeric } from '../engine/profiler';
import {
  ActiveDataset,
  PageId,
  ScenarioComparisonResult,
  TrainedModelArtifact,
} from '../types/nexus';

interface DecisionPageProps {
  dataset: ActiveDataset | null;
  activeModel: TrainedModelArtifact | null;
  scenario: ScenarioComparisonResult | null;
  onScenarioUpdate: (res: ScenarioComparisonResult) => void;
  onNavigate: (page: PageId) => void;
}

export function DecisionPage({
  dataset,
  activeModel,
  scenario,
  onScenarioUpdate,
  onNavigate,
}: DecisionPageProps) {
  const [baselineInputs, setBaselineInputs] = useState<Record<string, string | number>>({});
  const [modifiedInputs, setModifiedInputs] = useState<Record<string, string | number>>({});
  const [sensitivityFeature, setSensitivityFeature] = useState<string>('');

  const buildDefaults = () => {
    if (!dataset || !activeModel) return {};
    const defaults: Record<string, string | number> = {};
    for (const feat of activeModel.featureColumns) {
      if (activeModel.numericFeatures.includes(feat)) {
        const prof = dataset.profile.columns.find((c) => c.name === feat);
        defaults[feat] = Number(
          (prof?.median ?? activeModel.preprocessingSummary.imputedNumerics[feat] ?? 0).toFixed(2)
        );
      } else {
        defaults[feat] = activeModel.preprocessingSummary.imputedCategoricals[feat] ?? '';
      }
    }
    return defaults;
  };

  useEffect(() => {
    if (!dataset || !activeModel) return;
    const defaults = buildDefaults();
    setBaselineInputs(defaults);
    setModifiedInputs(defaults);
    setSensitivityFeature(activeModel.numericFeatures[0] ?? '');
  }, [activeModel?.id, dataset?.meta.id]);

  // Recompute scenario dynamically whenever baseline/modified inputs change
  useEffect(() => {
    if (!dataset || !activeModel || Object.keys(baselineInputs).length === 0) return;
    const res = runScenarioComparison({
      model: activeModel,
      profile: dataset.profile,
      baselineInputs,
      modifiedInputs,
      sensitivityFeature,
    });
    onScenarioUpdate(res);
  }, [baselineInputs, modifiedInputs, sensitivityFeature, activeModel?.id]);

  if (!dataset || !activeModel) {
    return (
      <div className="nexus-surface rounded-xl p-10 text-center space-y-3">
        <h2 className="text-lg font-semibold text-white">Train a Predictive Model First</h2>
        <p className="text-sm text-slate-400">
          Decision Intelligence runs interactive counterfactual simulations against your trained predictive model.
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

  const loadSampleRow = (rowIdx: number) => {
    const row = dataset.rows[rowIdx];
    if (!row) return;
    const base: Record<string, string | number> = {};
    for (const feat of activeModel.featureColumns) {
      if (activeModel.numericFeatures.includes(feat)) {
        base[feat] = parseNumeric(row[feat]) ?? activeModel.preprocessingSummary.imputedNumerics[feat] ?? 0;
      } else {
        base[feat] = String(row[feat] ?? activeModel.preprocessingSummary.imputedCategoricals[feat] ?? '');
      }
    }
    setBaselineInputs(base);
    setModifiedInputs(base);
  };

  const resetToBaseline = () => {
    setModifiedInputs({ ...baselineInputs });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Decision Intelligence (What-If Simulator)</h1>
          <p className="text-xs text-slate-400 mt-1">
            Model: {activeModel.algorithmLabel} · Target: {activeModel.targetColumn}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            onChange={(e) => {
              if (e.target.value !== '') loadSampleRow(Number(e.target.value));
            }}
            defaultValue=""
            className="rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-white"
          >
            <option value="" disabled>
              Load Sample Record as Baseline...
            </option>
            {dataset.rows.slice(0, 15).map((_, idx) => (
              <option key={idx} value={idx}>
                Dataset Row #{idx + 1}
              </option>
            ))}
          </select>
          <button
            onClick={resetToBaseline}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-white cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Modified</span>
          </button>
        </div>
      </div>

      {/* Hypothetical Notice */}
      <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-4 flex items-start gap-3 text-xs text-cyan-100">
        <AlertCircle className="w-4 h-4 text-cyan-300 shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          {scenario?.hypotheticalNotice ??
            'Hypothetical scenarios explore how your trained model responds to counterfactual inputs. They are simulated model estimates, distinct from observed dataset outcomes.'}
        </p>
      </div>

      {/* Baseline vs Modified Outcome Comparison */}
      {scenario && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="nexus-surface rounded-xl p-5">
            <div className="text-xs text-slate-400">Baseline Prediction (Observed/Median)</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-white mt-1.5">
              {String(scenario.baselinePrediction.predictedValue)}
            </div>
            {scenario.baselinePrediction.probability !== undefined && (
              <div className="text-xs font-mono tabular-nums text-slate-400 mt-1">
                P({activeModel.positiveClass ?? 'Target'}):{' '}
                {(scenario.baselinePrediction.probability * 100).toFixed(1)}%
              </div>
            )}
          </div>

          <div className="nexus-surface rounded-xl p-5 border-cyan-400/35">
            <div className="text-xs text-cyan-300">Hypothetical Modified Scenario</div>
            <div className="text-2xl font-semibold font-mono tabular-nums text-cyan-300 mt-1.5">
              {String(scenario.modifiedPrediction.predictedValue)}
            </div>
            {scenario.modifiedPrediction.probability !== undefined && (
              <div className="text-xs font-mono tabular-nums text-cyan-200/80 mt-1">
                P({activeModel.positiveClass ?? 'Target'}):{' '}
                {(scenario.modifiedPrediction.probability * 100).toFixed(1)}%
              </div>
            )}
          </div>

          <div className="nexus-surface rounded-xl p-5">
            <div className="text-xs text-slate-400">Scenario Shift (Modified − Baseline)</div>
            <div className="text-xl font-semibold font-mono tabular-nums text-white mt-1.5 flex items-center gap-2">
              <ArrowRight className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>{scenario.deltaLabel}</span>
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Hypothetical counterfactual delta</div>
          </div>
        </div>
      )}

      {/* Interactive Sliders + Sensitivity Curve */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 nexus-surface rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-cyan-300" />
            <span>Adjustable Scenario Parameters</span>
          </h2>
          <div className="space-y-4 max-h-[460px] overflow-y-auto pr-2">
            {activeModel.featureColumns.map((feat) => {
              const isNum = activeModel.numericFeatures.includes(feat);
              const prof = dataset.profile.columns.find((c) => c.name === feat);
              const min = prof?.min ?? 0;
              const max = prof?.max ?? 100;
              const step = (max - min) / 100 > 0 ? Number(((max - min) / 100).toPrecision(2)) : 1;
              const categories = activeModel.preprocessingSummary.encodedCategories[feat] ?? [];

              return (
                <div key={feat} className="p-3 rounded-lg bg-slate-900/50 border border-slate-800/80 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-mono text-slate-200">{feat}</span>
                    <span className="font-mono tabular-nums text-slate-400">
                      Base: <strong className="text-slate-200">{String(baselineInputs[feat] ?? '')}</strong>
                      {' · '}
                      Mod: <strong className="text-cyan-300">{String(modifiedInputs[feat] ?? '')}</strong>
                    </span>
                  </div>
                  {isNum ? (
                    <div className="flex items-center gap-3">
                      <input
                        type="range"
                        min={min}
                        max={max > min ? max : min + 1}
                        step={step}
                        value={Number(modifiedInputs[feat] ?? min)}
                        onChange={(e) =>
                          setModifiedInputs((prev) => ({ ...prev, [feat]: Number(e.target.value) }))
                        }
                        className="flex-1 accent-cyan-400"
                      />
                      <input
                        type="number"
                        step="any"
                        value={modifiedInputs[feat] ?? ''}
                        onChange={(e) =>
                          setModifiedInputs((prev) => ({ ...prev, [feat]: Number(e.target.value) }))
                        }
                        className="w-24 rounded bg-slate-950 border border-slate-700 px-2 py-1 text-xs font-mono text-white"
                      />
                    </div>
                  ) : categories.length > 0 ? (
                    <select
                      value={String(modifiedInputs[feat] ?? categories[0])}
                      onChange={(e) =>
                        setModifiedInputs((prev) => ({ ...prev, [feat]: e.target.value }))
                      }
                      className="w-full rounded bg-slate-950 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                    >
                      {categories.map((cat) => (
                        <option key={cat} value={cat}>
                          {cat}
                        </option>
                      ))}
                    </select>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-6 space-y-5">
          {scenario?.sensitivityCurve && (
            <div className="nexus-surface rounded-xl p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">Scenario Projection Curve</h2>
                <select
                  value={sensitivityFeature}
                  onChange={(e) => setSensitivityFeature(e.target.value)}
                  className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                >
                  {activeModel.numericFeatures.map((nf) => (
                    <option key={nf} value={nf}>
                      Sweep: {nf}
                    </option>
                  ))}
                </select>
              </div>
              <LineSeriesChart
                xLabels={scenario.sensitivityCurve.points.map((p) => String(p.inputValue))}
                series={[
                  {
                    name:
                      activeModel.taskType === 'regression'
                        ? `Projected ${activeModel.targetColumn}`
                        : `Projected P(${activeModel.positiveClass ?? 'Target'}) %`,
                    color: '#22D3EE',
                    values: scenario.sensitivityCurve.points.map((p) => p.predictedNumeric),
                  },
                ]}
                yLabel={scenario.sensitivityCurve.feature}
              />
            </div>
          )}

          {scenario && (
            <div className="nexus-surface rounded-xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">Data-Driven Recommendations</h2>
              <ul className="space-y-2 text-xs text-slate-300 leading-relaxed">
                {scenario.recommendations.map((rec, i) => (
                  <li key={i} className="p-3 rounded-lg bg-slate-900/60 border border-slate-800/80">
                    {rec}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
