import React from 'react';
import {
  Activity,
  ArrowRight,
  BarChart3,
  BrainCircuit,
  Database,
  FileText,
  GitBranch,
  Layers,
  ShieldAlert,
  Sliders,
  Sparkles,
} from 'lucide-react';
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

interface OverviewPageProps {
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

export function OverviewPage({
  dataset,
  eda,
  models,
  activeModel,
  anomaly,
  explainability,
  clustering,
  scenario,
  onNavigate,
}: OverviewPageProps) {
  const modules: {
    id: PageId;
    num: string;
    title: string;
    desc: string;
    ready: boolean;
    statusText: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: 'intelligence',
      num: '01',
      title: 'Smart Data Intelligence',
      desc: 'Type inference, quality scoring, duplicate detection, and interactive data cleaning.',
      ready: Boolean(dataset),
      statusText: dataset ? `Quality ${dataset.profile.qualityScore.toFixed(1)}/100` : 'Load dataset',
      icon: Database,
    },
    {
      id: 'eda',
      num: '02',
      title: 'Automated Exploratory Analysis',
      desc: 'Distributions, box plots, correlation heatmaps, outlier checks, and trend series.',
      ready: Boolean(eda),
      statusText: eda ? `${eda.observations.length} findings generated` : 'Pending dataset',
      icon: BarChart3,
    },
    {
      id: 'predictive',
      num: '03',
      title: 'Predictive AI Engine',
      desc: 'Train and compare Logistic/Ridge Regression, Decision Trees, Random Forests, and Boosting.',
      ready: models.length > 0,
      statusText:
        models.length > 0
          ? `${models.length} trained · ${activeModel?.algorithmLabel ?? ''}`
          : 'Ready to train',
      icon: BrainCircuit,
    },
    {
      id: 'anomaly',
      num: '04',
      title: 'Anomaly Intelligence',
      desc: 'Isolation Forest, Local Outlier Factor, and multivariate Z-score detection.',
      ready: Boolean(anomaly),
      statusText: anomaly ? `${anomaly.anomalyCount} anomalies flagged` : 'Ready to scan',
      icon: ShieldAlert,
    },
    {
      id: 'explainable',
      num: '05',
      title: 'Explainable AI',
      desc: 'Global feature importance, SHAP attributions, and plain-language prediction reasoning.',
      ready: Boolean(explainability),
      statusText: explainability ? `${explainability.globalFeatures.length} features attributed` : 'Requires model',
      icon: Sparkles,
    },
    {
      id: 'clustering',
      num: '06',
      title: 'Pattern Discovery & Segmentation',
      desc: 'K-Means++ and Hierarchical clustering with PCA 2D projection, Elbow, and Silhouette.',
      ready: Boolean(clustering),
      statusText: clustering
        ? `${clustering.k} segments · Silhouette ${clustering.silhouetteScore.toFixed(2)}`
        : 'Ready to segment',
      icon: Layers,
    },
    {
      id: 'decision',
      num: '07',
      title: 'Decision Intelligence',
      desc: 'Counterfactual what-if simulator comparing baseline and modified scenario projections.',
      ready: Boolean(scenario),
      statusText: scenario ? `Delta: ${scenario.deltaLabel}` : 'Requires model',
      icon: Sliders,
    },
    {
      id: 'reports',
      num: '08',
      title: 'Automated Intelligence Reports',
      desc: 'Compile genuinely computed analytics, model metrics, and limitations into PDF.',
      ready: Boolean(dataset),
      statusText: 'Export PDF ready',
      icon: FileText,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="nexus-surface rounded-xl p-7 lg:p-9 relative overflow-hidden">
        <div
          className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full opacity-25 blur-3xl"
          style={{ background: 'radial-gradient(circle, #22d3ee 0%, #2563eb 55%, transparent 75%)' }}
        />
        <div className="relative z-10 max-w-3xl space-y-4">
          <div className="text-xs font-medium text-cyan-300 tracking-wide">
            NEXUS AI · Autonomous Data Intelligence &amp; Predictive Decision Platform
          </div>
          <h1 className="text-3xl lg:text-4xl font-semibold tracking-tight text-white">
            Transform Raw Data Into Intelligent Decisions.
          </h1>
          <p className="text-sm lg:text-base text-slate-300 leading-relaxed max-w-2xl">
            Upload CSV or Excel datasets—or load one of seven built-in domain benchmarks—to run
            statistical profiling, automated EDA, leakage-safe machine learning, anomaly detection,
            SHAP explainability, PCA segmentation, counterfactual simulation, and PDF reporting.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              onClick={() => onNavigate('datasets')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{dataset ? 'Switch or Upload Dataset' : 'Explore Datasets'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            {dataset && (
              <button
                onClick={() => onNavigate('predictive')}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800/90 hover:bg-slate-700/90 border border-sky-400/20 text-slate-100 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BrainCircuit className="w-4 h-4 text-cyan-300" />
                <span>Open Predictive AI</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* 4-Column Session KPI Strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="nexus-surface rounded-xl p-5 space-y-1.5">
          <div className="text-xs text-slate-400">Active Dataset</div>
          <div className="text-lg font-semibold text-white truncate">
            {dataset ? dataset.meta.name : 'No dataset loaded'}
          </div>
          <div className="text-xs font-mono tabular-nums text-cyan-300">
            {dataset
              ? `${dataset.profile.rowCount.toLocaleString()} rows · ${dataset.profile.columnCount} columns`
              : 'Select a sample or upload file'}
          </div>
        </div>

        <div className="nexus-surface rounded-xl p-5 space-y-1.5">
          <div className="text-xs text-slate-400">Data Quality Score</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-white">
            {dataset ? `${dataset.profile.qualityScore.toFixed(1)} / 100` : '—'}
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-400">
            {dataset
              ? `${dataset.profile.missingCells} missing · ${dataset.profile.duplicateRows} duplicates`
              : 'Computed on load'}
          </div>
        </div>

        <div className="nexus-surface rounded-xl p-5 space-y-1.5">
          <div className="text-xs text-slate-400">Trained Models</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-white">
            {models.length}
          </div>
          <div className="text-xs text-slate-400 truncate">
            {activeModel
              ? `Best: ${activeModel.algorithmLabel} (${activeModel.targetColumn})`
              : 'Train models in Predictive AI'}
          </div>
        </div>

        <div className="nexus-surface rounded-xl p-5 space-y-1.5">
          <div className="text-xs text-slate-400">Anomalies &amp; Segments</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-white">
            {anomaly ? anomaly.anomalyCount : '—'} <span className="text-slate-500 text-base">/</span>{' '}
            {clustering ? clustering.k : '—'}
          </div>
          <div className="text-xs text-slate-400">
            {anomaly ? `${anomaly.anomalyPct.toFixed(1)}% flagged` : 'Anomaly scan'} ·{' '}
            {clustering ? `${clustering.k} clusters` : 'Segmentation'}
          </div>
        </div>
      </section>

      {/* 8-Module Architecture Grid */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white">Intelligence Modules</h2>
            <p className="text-xs text-slate-400">
              End-to-end analytical pipeline. Every calculation runs directly against the active dataset.
            </p>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400">
            <GitBranch className="w-3.5 h-3.5 text-cyan-400" />
            <span>Leakage-Safe Pipeline</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {modules.map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.id}
                onClick={() => onNavigate(mod.id)}
                className="nexus-surface rounded-xl p-5 text-left hover:border-cyan-400/40 transition-colors flex flex-col justify-between gap-4 cursor-pointer group"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between text-xs text-slate-400">
                    <span className="font-mono tabular-nums text-cyan-300">{mod.num}.</span>
                    <Icon className="w-4 h-4 text-slate-400 group-hover:text-cyan-300 transition-colors" />
                  </div>
                  <h3 className="text-sm font-semibold text-white group-hover:text-cyan-200 transition-colors">
                    {mod.title}
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{mod.desc}</p>
                </div>
                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px]">
                  <span className={mod.ready ? 'text-cyan-300 font-mono tabular-nums' : 'text-slate-400'}>
                    {mod.statusText}
                  </span>
                  <Activity className="w-3.5 h-3.5 text-slate-500 group-hover:text-cyan-300 transition-colors" />
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
