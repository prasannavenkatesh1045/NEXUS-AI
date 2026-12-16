import React from 'react';
import { CheckCircle2, Circle, Download, FileText } from 'lucide-react';
import { generateIntelligencePdf } from '../engine/pdfReport';
import {
  ActiveDataset,
  AnomalyResult,
  ClusteringResult,
  EDAResult,
  ExplainabilityResult,
  PageId,
  ScenarioComparisonResult,
  TrainedModelArtifact,
} from '../types/nexus';

interface ReportsPageProps {
  dataset: ActiveDataset | null;
  eda: EDAResult | null;
  models: TrainedModelArtifact[];
  activeModel: TrainedModelArtifact | null;
  anomaly: AnomalyResult | null;
  explainability: ExplainabilityResult | null;
  clustering: ClusteringResult | null;
  scenario: ScenarioComparisonResult | null;
  onNavigate: (page: PageId) => void;
}

export function ReportsPage({
  dataset,
  eda,
  models,
  activeModel,
  anomaly,
  explainability,
  clustering,
  scenario,
  onNavigate,
}: ReportsPageProps) {
  if (!dataset) {
    return (
      <div className="nexus-surface rounded-xl p-10 text-center space-y-3">
        <h2 className="text-lg font-semibold text-white">No Dataset Loaded for Reporting</h2>
        <p className="text-sm text-slate-400">
          Load a dataset and run your desired analyses to generate a comprehensive PDF intelligence report.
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

  const sections: {
    title: string;
    included: boolean;
    summary: string;
    targetPage: PageId;
  }[] = [
    {
      title: '1. Dataset Overview & Data Quality Assessment',
      included: true,
      summary: `${dataset.profile.rowCount} rows × ${dataset.profile.columnCount} columns · Quality score ${dataset.profile.qualityScore.toFixed(1)}/100`,
      targetPage: 'intelligence',
    },
    {
      title: '2. Exploratory Data Analysis Findings',
      included: Boolean(eda),
      summary: eda ? `${eda.observations.length} statistical findings computed` : 'Not computed yet',
      targetPage: 'eda',
    },
    {
      title: '3. Predictive AI Model Performance',
      included: models.length > 0,
      summary:
        models.length > 0
          ? `${models.length} model(s) trained · Active: ${activeModel?.algorithmLabel ?? ''}`
          : 'No models trained yet',
      targetPage: 'predictive',
    },
    {
      title: '4. Explainable AI & SHAP Attributions',
      included: Boolean(explainability),
      summary: explainability
        ? `${explainability.globalFeatures.length} features ranked by mean |SHAP|`
        : 'Not computed yet',
      targetPage: 'explainable',
    },
    {
      title: '5. Anomaly Intelligence Findings',
      included: Boolean(anomaly),
      summary: anomaly
        ? `${anomaly.anomalyCount} anomalous records (${anomaly.anomalyPct.toFixed(1)}%) via ${anomaly.algorithmLabel}`
        : 'Not scanned yet',
      targetPage: 'anomaly',
    },
    {
      title: '6. Cluster & Segmentation Analysis',
      included: Boolean(clustering),
      summary: clustering
        ? `${clustering.k} segments · Silhouette ${clustering.silhouetteScore.toFixed(3)}`
        : 'Not clustered yet',
      targetPage: 'clustering',
    },
    {
      title: '7. Decision Intelligence Scenario Analysis',
      included: Boolean(scenario),
      summary: scenario ? `Simulated shift: ${scenario.deltaLabel}` : 'Not simulated yet',
      targetPage: 'decision',
    },
    {
      title: '8. Recommendations & Methodological Limitations',
      included: true,
      summary: 'Automatically compiled from genuinely computed findings and model constraints',
      targetPage: 'reports',
    },
  ];

  const handleDownloadPdf = () => {
    generateIntelligencePdf({
      dataset,
      eda,
      models,
      activeModel,
      anomaly,
      explainability,
      clustering,
      scenario,
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-white">Automated Intelligence Reports</h1>
          <p className="text-xs text-slate-400 mt-1">
            Exports strictly calculated results from this session into a structured executive PDF document.
          </p>
        </div>
        <button
          onClick={handleDownloadPdf}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Download PDF Report</span>
        </button>
      </div>

      {/* Report Readiness Checklist */}
      <section className="nexus-surface rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <FileText className="w-4 h-4 text-cyan-300" />
            <span>Included Report Sections (Computed Results Only)</span>
          </h2>
          <span className="text-xs font-mono tabular-nums text-cyan-300">
            {sections.filter((s) => s.included).length} / {sections.length} ready
          </span>
        </div>
        <div className="divide-y divide-slate-800/70">
          {sections.map((sec) => (
            <div key={sec.title} className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                {sec.included ? (
                  <CheckCircle2 className="w-4 h-4 text-cyan-300 mt-0.5 shrink-0" />
                ) : (
                  <Circle className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
                )}
                <div>
                  <div className="text-xs font-medium text-white">{sec.title}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">{sec.summary}</div>
                </div>
              </div>
              {!sec.included && (
                <button
                  onClick={() => onNavigate(sec.targetPage)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-cyan-300 cursor-pointer"
                >
                  Run Module
                </button>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Live Preview Summary */}
      <section className="nexus-surface rounded-xl p-6 space-y-5">
        <div className="border-b border-slate-800 pb-4">
          <div className="text-xs text-cyan-300 font-medium">Executive Preview</div>
          <h3 className="text-lg font-semibold text-white mt-1">
            NEXUS AI Intelligence Brief — {dataset.meta.name}
          </h3>
          <p className="text-xs text-slate-400 mt-1">{dataset.meta.description}</p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
          <div className="space-y-2">
            <div className="font-semibold text-white">Data Quality &amp; Observations</div>
            <p className="text-slate-300">
              Quality Score: <span className="font-mono text-cyan-300">{dataset.profile.qualityScore.toFixed(1)}/100</span>{' '}
              ({dataset.profile.missingCells} missing cells, {dataset.profile.duplicateRows} duplicate rows).
            </p>
            {eda && (
              <ul className="space-y-1 text-slate-400">
                {eda.observations.slice(0, 3).map((o, i) => (
                  <li key={i}>• {o}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2">
            <div className="font-semibold text-white">Analytical Highlights</div>
            {activeModel ? (
              <p className="text-slate-300">
                Top Model: <span className="text-cyan-300">{activeModel.algorithmLabel}</span> targeting{' '}
                <span className="font-mono">{activeModel.targetColumn}</span> ({activeModel.cvMetricName} CV ={' '}
                <span className="font-mono">{activeModel.cvScoreMean.toFixed(3)}</span>).
              </p>
            ) : (
              <p className="text-slate-500">No predictive model has been trained in this session.</p>
            )}
            {anomaly && (
              <p className="text-slate-300">
                Anomalies: {anomaly.anomalyCount} records flagged ({anomaly.anomalyPct.toFixed(1)}%) using{' '}
                {anomaly.algorithmLabel}.
              </p>
            )}
            {clustering && (
              <p className="text-slate-300">
                Segmentation: {clustering.k} clusters identified (Silhouette {clustering.silhouetteScore.toFixed(3)}).
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
