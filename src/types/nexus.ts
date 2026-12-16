export type PageId =
  | 'overview'
  | 'datasets'
  | 'intelligence'
  | 'eda'
  | 'predictive'
  | 'anomaly'
  | 'explainable'
  | 'clustering'
  | 'decision'
  | 'reports'
  | 'settings';

export type ColumnType = 'numeric' | 'categorical' | 'boolean' | 'datetime';

export type DataRow = Record<string, string | number | boolean | null>;

export interface ColumnProfile {
  name: string;
  detectedType: ColumnType;
  missingCount: number;
  missingPct: number;
  uniqueCount: number;
  sampleValues: (string | number | boolean | null)[];
  // Numeric stats (when detectedType === 'numeric')
  min?: number;
  max?: number;
  mean?: number;
  median?: number;
  std?: number;
  q1?: number;
  q3?: number;
  iqr?: number;
  skewness?: number;
  outlierCount?: number;
  // Categorical stats
  topValues?: { value: string; count: number; pct: number }[];
}

export interface CleaningSuggestion {
  id: string;
  column: string | null; // null means dataset-level (e.g. duplicates)
  severity: 'high' | 'medium' | 'low';
  issue: string;
  actionLabel: string;
  operation:
    | 'drop_duplicates'
    | 'impute_median'
    | 'impute_mean'
    | 'impute_mode'
    | 'drop_missing_rows'
    | 'convert_numeric'
    | 'clip_outliers';
}

export interface DatasetProfile {
  rowCount: number;
  columnCount: number;
  totalCells: number;
  missingCells: number;
  missingPct: number;
  duplicateRows: number;
  qualityScore: number; // 0-100 computed transparently from completeness, uniqueness, consistency
  qualityBreakdown: {
    completenessScore: number;
    uniquenessScore: number;
    validityScore: number;
  };
  columns: ColumnProfile[];
  suggestions: CleaningSuggestion[];
}

export interface DatasetMetadata {
  id: string;
  name: string;
  domain: string;
  description: string;
  sourceLabel: string;
  suitableAnalyses: string[];
  recommendedTarget?: string;
  recommendedTask?: 'classification' | 'regression';
  rowCount: number;
  columnCount: number;
  createdAt: string;
}

export interface ActiveDataset {
  meta: DatasetMetadata;
  rows: DataRow[];
  columns: string[];
  profile: DatasetProfile;
  cleaningHistory: string[];
}

// Module 2: EDA
export interface HistogramBin {
  label: string;
  min: number;
  max: number;
  count: number;
}

export interface EDAResult {
  numericColumns: string[];
  categoricalColumns: string[];
  datetimeColumns: string[];
  histograms: Record<string, HistogramBin[]>;
  boxPlots: Record<
    string,
    { min: number; q1: number; median: number; q3: number; max: number; outliers: number[] }
  >;
  correlationMatrix: {
    columns: string[];
    values: number[][];
  };
  categoricalDistributions: Record<string, { value: string; count: number; pct: number }[]>;
  missingByColumn: { column: string; missingCount: number; missingPct: number }[];
  outlierSummary: { column: string; iqrOutliers: number; zOutliers: number; pct: number }[];
  trendSeries?: {
    dateColumn: string;
    valueColumn: string;
    points: { label: string; value: number; movingAvg: number }[];
  };
  observations: string[];
}

// Module 3: Predictive AI
export type MLTaskType = 'classification' | 'regression';

export type ModelAlgorithmId =
  | 'logistic_regression'
  | 'linear_regression'
  | 'decision_tree'
  | 'random_forest'
  | 'gradient_boosting';

export interface ClassificationMetrics {
  accuracy: number;
  precision: number;
  recall: number;
  f1Score: number;
  rocAuc: number | null;
  confusionMatrix: {
    labels: string[];
    matrix: number[][];
  };
  rocCurve?: { fpr: number; tpr: number }[];
}

export interface RegressionMetrics {
  mae: number;
  mse: number;
  rmse: number;
  r2: number;
  residualsSample: { actual: number; predicted: number; residual: number }[];
}

export interface FeatureImportanceItem {
  feature: string;
  importance: number; // normalized 0-1
  signedDirection?: number; // +1 / -1 correlation or coef direction
}

export interface TrainedModelArtifact {
  id: string;
  name: string;
  datasetId: string;
  datasetName: string;
  algorithm: ModelAlgorithmId;
  algorithmLabel: string;
  taskType: MLTaskType;
  targetColumn: string;
  featureColumns: string[];
  numericFeatures: string[];
  categoricalFeatures: string[];
  positiveClass?: string;
  classLabels?: string[];
  testSplitRatio: number;
  cvFolds: number;
  cvScoreMean: number;
  cvScoreStd: number;
  cvMetricName: string;
  trainRows: number;
  testRows: number;
  classificationMetrics?: ClassificationMetrics;
  regressionMetrics?: RegressionMetrics;
  featureImportances: FeatureImportanceItem[];
  limitations: string[];
  preprocessingSummary: {
    imputedNumerics: Record<string, number>;
    imputedCategoricals: Record<string, string>;
    scalers: Record<string, { mean: number; std: number }>;
    encodedCategories: Record<string, string[]>;
  };
  // Serialized weights/trees for real inference & saving/loading
  serializedModel: unknown;
  createdAt: string;
}

export interface TrainComparisonResult {
  models: TrainedModelArtifact[];
  bestModelId: string;
  leakageNotes: string[];
}

export interface PredictionResponse {
  predictedValue: string | number;
  probability?: number;
  classProbabilities?: { label: string; probability: number }[];
  shapContributions: {
    feature: string;
    rawValue: string | number | null;
    contribution: number;
  }[];
  baseValue: number;
  plainLanguageExplanation: string;
}

// Module 4: Anomaly Intelligence
export type AnomalyAlgorithm = 'isolation_forest' | 'lof' | 'statistical_zscore';

export interface AnomalyRecord {
  rowIndex: number;
  score: number; // 0 to 1 (higher = more anomalous)
  isAnomaly: boolean;
  reason: string;
  row: DataRow;
  projectionX: number;
  projectionY: number;
}

export interface AnomalyResult {
  algorithm: AnomalyAlgorithm;
  algorithmLabel: string;
  contamination: number;
  totalRows: number;
  anomalyCount: number;
  anomalyPct: number;
  scoreThreshold: number;
  featureColumns: string[];
  records: AnomalyRecord[];
  scoreDistribution: HistogramBin[];
  featureDeviationSummary: { feature: string; meanNormal: number; meanAnomaly: number; zShift: number }[];
}

// Module 5: Explainable AI
export interface GlobalShapFeature {
  feature: string;
  meanAbsShap: number;
  modelImportance: number;
  directionCorrelation: number;
  summaryText: string;
}

export interface ExplainabilityResult {
  modelId: string;
  modelName: string;
  globalFeatures: GlobalShapFeature[];
  sampleExplanations: {
    rowIndex: number;
    actualTarget: string | number | null;
    predictedValue: string | number;
    probability?: number;
    baseValue: number;
    contributions: { feature: string; value: string | number | null; shapValue: number }[];
    narrative: string;
  }[];
  causationDisclaimer: string;
}

// Module 6: Pattern Discovery & Segmentation
export type ClusteringAlgorithm = 'kmeans' | 'hierarchical';

export interface ClusterProfile {
  clusterId: number;
  label: string;
  size: number;
  pct: number;
  centroid: Record<string, number>;
  distinguishingFeatures: { feature: string; zScore: number; mean: number }[];
}

export interface ClusteringResult {
  algorithm: ClusteringAlgorithm;
  algorithmLabel: string;
  k: number;
  featureColumns: string[];
  silhouetteScore: number;
  inertia: number;
  elbowCurve: { k: number; inertia: number; silhouette: number }[];
  pcaVarianceExplained: [number, number];
  points: {
    rowIndex: number;
    clusterId: number;
    pc1: number;
    pc2: number;
    row: DataRow;
  }[];
  profiles: ClusterProfile[];
  assignments: number[];
}

// Module 7: Decision Intelligence
export interface ScenarioComparisonResult {
  modelId: string;
  baselineInputs: Record<string, string | number>;
  modifiedInputs: Record<string, string | number>;
  baselinePrediction: PredictionResponse;
  modifiedPrediction: PredictionResponse;
  deltaNumeric: number;
  deltaLabel: string;
  sensitivityCurve: {
    feature: string;
    points: { inputValue: string | number; predictedNumeric: number }[];
  } | null;
  recommendations: string[];
  hypotheticalNotice: string;
}

// Settings
export interface WorkspaceSettings {
  maxUploadRows: number;
  defaultTestSplit: number;
  defaultCvFolds: number;
  randomSeed: number;
  anomalyContamination: number;
  pythonServiceUrl: string;
  usePythonBackend: boolean;
}
