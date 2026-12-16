import {
  DatasetProfile,
  ScenarioComparisonResult,
  TrainedModelArtifact,
} from '../types/nexus';
import { predictWithModel } from './mlModels';

export function runScenarioComparison(params: {
  model: TrainedModelArtifact;
  profile: DatasetProfile;
  baselineInputs: Record<string, string | number>;
  modifiedInputs: Record<string, string | number>;
  sensitivityFeature?: string;
}): ScenarioComparisonResult {
  const { model, profile, baselineInputs, modifiedInputs, sensitivityFeature } = params;

  const baselinePrediction = predictWithModel(model, baselineInputs);
  const modifiedPrediction = predictWithModel(model, modifiedInputs);

  let deltaNumeric = 0;
  let deltaLabel = '';

  if (model.taskType === 'regression') {
    const bVal = Number(baselinePrediction.predictedValue) || 0;
    const mVal = Number(modifiedPrediction.predictedValue) || 0;
    deltaNumeric = Math.round((mVal - bVal) * 1000) / 1000;
    const pct = Math.abs(bVal) > 1e-9 ? ((mVal - bVal) / Math.abs(bVal)) * 100 : 0;
    deltaLabel = `${deltaNumeric >= 0 ? '+' : ''}${deltaNumeric.toFixed(2)} (${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%)`;
  } else {
    const bProb = baselinePrediction.probability ?? 0;
    const mProb = modifiedPrediction.probability ?? 0;
    deltaNumeric = Math.round((mProb - bProb) * 10000) / 100; // percentage points
    deltaLabel = `${deltaNumeric >= 0 ? '+' : ''}${deltaNumeric.toFixed(1)} pp in P(${model.positiveClass ?? model.classLabels?.[0] ?? 'Target'})`;
  }

  // Build sensitivity projection curve across the selected numeric feature
  let sensitivityCurve: ScenarioComparisonResult['sensitivityCurve'] = null;
  const targetFeat =
    sensitivityFeature && model.numericFeatures.includes(sensitivityFeature)
      ? sensitivityFeature
      : model.numericFeatures[0];

  if (targetFeat) {
    const colProf = profile.columns.find((c) => c.name === targetFeat);
    const min = colProf?.min ?? 0;
    const max = colProf?.max ?? 100;
    if (max > min) {
      const steps = 11;
      const points: { inputValue: string | number; predictedNumeric: number }[] = [];
      for (let i = 0; i < steps; i++) {
        const val = Math.round((min + ((max - min) * i) / (steps - 1)) * 100) / 100;
        const probe = { ...modifiedInputs, [targetFeat]: val };
        const res = predictWithModel(model, probe);
        const predictedNumeric =
          model.taskType === 'regression'
            ? Number(res.predictedValue) || 0
            : Math.round((res.probability ?? 0) * 1000) / 10;
        points.push({ inputValue: val, predictedNumeric });
      }
      sensitivityCurve = { feature: targetFeat, points };
    }
  }

  // Generate data-driven recommendations from actual changed inputs + top SHAP shifts
  const recommendations: string[] = [];
  const changedKeys = model.featureColumns.filter(
    (f) => String(baselineInputs[f]) !== String(modifiedInputs[f])
  );

  if (changedKeys.length === 0) {
    recommendations.push(
      'Adjust one or more scenario parameters relative to the baseline to quantify how the trained model responds to hypothetical changes.'
    );
  } else {
    recommendations.push(
      `Modified ${changedKeys.length} input parameter(s) (${changedKeys.slice(0, 4).join(', ')}), shifting the predicted outcome by ${deltaLabel}.`
    );
  }

  const topDriver = modifiedPrediction.shapContributions[0];
  if (topDriver) {
    recommendations.push(
      `In the modified scenario, "${topDriver.feature}" exerts the largest model contribution (${topDriver.contribution >= 0 ? '+' : ''}${topDriver.contribution.toFixed(3)}) toward the prediction.`
    );
  }

  const topGlobal = model.featureImportances[0];
  if (topGlobal) {
    recommendations.push(
      `Across the training cohort, "${topGlobal.feature}" holds the highest normalized importance (${(topGlobal.importance * 100).toFixed(1)}%). Testing levers on this variable produces the highest model sensitivity.`
    );
  }

  return {
    modelId: model.id,
    baselineInputs,
    modifiedInputs,
    baselinePrediction,
    modifiedPrediction,
    deltaNumeric,
    deltaLabel,
    sensitivityCurve,
    recommendations,
    hypotheticalNotice:
      'Hypothetical Simulation Notice: Scenario projections evaluate counterfactual input combinations against patterns learned from historical data. They represent model estimates under ceteris paribus assumptions—not guaranteed real-world causal outcomes.',
  };
}
