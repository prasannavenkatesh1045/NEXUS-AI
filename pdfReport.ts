import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  ActiveDataset,
  AnomalyResult,
  ClusteringResult,
  EDAResult,
  ExplainabilityResult,
  ScenarioComparisonResult,
  TrainedModelArtifact,
} from '../types/nexus';

export interface ReportPayload {
  dataset: ActiveDataset;
  eda: EDAResult | null;
  models: TrainedModelArtifact[];
  activeModel: TrainedModelArtifact | null;
  anomaly: AnomalyResult | null;
  explainability: ExplainabilityResult | null;
  clustering: ClusteringResult | null;
  scenario: ScenarioComparisonResult | null;
}

export function generateIntelligencePdf(payload: ReportPayload): void {
  const { dataset, eda, models, activeModel, anomaly, explainability, clustering, scenario } = payload;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'pt', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  let y = 48;

  const ensureSpace = (needed = 90) => {
    if (y + needed > doc.internal.pageSize.getHeight() - 48) {
      doc.addPage();
      y = 48;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(60);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(13);
    doc.setTextColor(15, 23, 42);
    doc.text(title, 40, y);
    y += 6;
    doc.setDrawColor(37, 99, 235);
    doc.setLineWidth(1.2);
    doc.line(40, y, pageWidth - 40, y);
    y += 16;
  };

  const addParagraph = (text: string, fontSize = 9.5, color: [number, number, number] = [51, 65, 85]) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(fontSize);
    doc.setTextColor(color[0], color[1], color[2]);
    const lines = doc.splitTextToSize(text, pageWidth - 80);
    ensureSpace(lines.length * (fontSize + 4) + 8);
    doc.text(lines, 40, y);
    y += lines.length * (fontSize + 4) + 6;
  };

  // Cover Header
  doc.setFillColor(6, 11, 24);
  doc.rect(0, 0, pageWidth, 108, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(20);
  doc.setTextColor(255, 255, 255);
  doc.text('NEXUS AI — Automated Intelligence Report', 40, 44);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(103, 232, 249);
  doc.text(`Dataset: ${dataset.meta.name} (${dataset.meta.domain})`, 40, 66);
  doc.setTextColor(148, 163, 184);
  doc.text(`Generated: ${new Date().toLocaleString()}  |  Records: ${dataset.profile.rowCount}  |  Features: ${dataset.profile.columnCount}`, 40, 84);

  y = 132;

  // 1. Dataset Overview & Data Quality Assessment
  addSectionTitle('1. Dataset Overview & Data Quality Assessment');
  addParagraph(dataset.meta.description);

  autoTable(doc, {
    startY: y,
    head: [['Metric', 'Calculated Value', 'Details']],
    body: [
      ['Total Rows', String(dataset.profile.rowCount), 'Active workspace records'],
      ['Total Columns', String(dataset.profile.columnCount), `${dataset.profile.columns.filter((c) => c.detectedType === 'numeric').length} numeric, ${dataset.profile.columns.filter((c) => c.detectedType === 'categorical').length} categorical`],
      ['Missing Cells', `${dataset.profile.missingCells} (${dataset.profile.missingPct.toFixed(2)}%)`, `Completeness score: ${dataset.profile.qualityBreakdown.completenessScore}/100`],
      ['Duplicate Rows', String(dataset.profile.duplicateRows), `Uniqueness score: ${dataset.profile.qualityBreakdown.uniquenessScore}/100`],
      ['Data Quality Score', `${dataset.profile.qualityScore.toFixed(1)} / 100`, `Validity score: ${dataset.profile.qualityBreakdown.validityScore}/100`],
    ],
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 9 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    margin: { left: 40, right: 40 },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;

  if (dataset.cleaningHistory.length > 0) {
    addParagraph(`Applied Cleaning Operations: ${dataset.cleaningHistory.join(' ; ')}`, 9);
  }

  // 2. Exploratory Data Analysis
  if (eda) {
    addSectionTitle('2. Exploratory Data Analysis Findings');
    for (const obs of eda.observations) {
      addParagraph(`• ${obs}`);
    }

    const numCols = dataset.profile.columns.filter((c) => c.detectedType === 'numeric').slice(0, 10);
    if (numCols.length > 0) {
      ensureSpace(110);
      autoTable(doc, {
        startY: y,
        head: [['Column', 'Mean', 'Median', 'Std Dev', 'Min', 'Max', 'IQR Outliers']],
        body: numCols.map((c) => [
          c.name,
          c.mean?.toFixed(2) ?? '-',
          c.median?.toFixed(2) ?? '-',
          c.std?.toFixed(2) ?? '-',
          c.min?.toFixed(2) ?? '-',
          c.max?.toFixed(2) ?? '-',
          String(c.outlierCount ?? 0),
        ]),
        theme: 'striped',
        headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontSize: 8.5 },
        bodyStyles: { fontSize: 8 },
        margin: { left: 40, right: 40 },
      });
      y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;
    }
  }

  // 3. Predictive AI Model Performance
  if (models.length > 0) {
    addSectionTitle('3. Predictive AI Model Comparison');
    const isCls = models[0].taskType === 'classification';
    autoTable(doc, {
      startY: y,
      head: isCls
        ? [['Model', 'Target', 'Accuracy', 'Precision', 'Recall', 'F1', 'ROC-AUC', 'CV Mean']]
        : [['Model', 'Target', 'MAE', 'RMSE', 'R²', 'CV R² Mean']],
      body: models.map((m) =>
        isCls
          ? [
              m.algorithmLabel,
              m.targetColumn,
              ((m.classificationMetrics?.accuracy ?? 0) * 100).toFixed(1) + '%',
              ((m.classificationMetrics?.precision ?? 0) * 100).toFixed(1) + '%',
              ((m.classificationMetrics?.recall ?? 0) * 100).toFixed(1) + '%',
              ((m.classificationMetrics?.f1Score ?? 0) * 100).toFixed(1) + '%',
              m.classificationMetrics?.rocAuc !== null && m.classificationMetrics?.rocAuc !== undefined
                ? m.classificationMetrics.rocAuc.toFixed(3)
                : 'N/A',
              (m.cvScoreMean * 100).toFixed(1) + '%',
            ]
          : [
              m.algorithmLabel,
              m.targetColumn,
              (m.regressionMetrics?.mae ?? 0).toFixed(2),
              (m.regressionMetrics?.rmse ?? 0).toFixed(2),
              (m.regressionMetrics?.r2 ?? 0).toFixed(3),
              m.cvScoreMean.toFixed(3),
            ]
      ),
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 40, right: 40 },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;
  }

  // 4. Explainability Results
  if (explainability) {
    addSectionTitle('4. Explainable AI & Feature Attributions');
    addParagraph(`Active Explained Model: ${explainability.modelName}`);
    autoTable(doc, {
      startY: y,
      head: [['Feature', 'Mean |SHAP|', 'Normalized Importance', 'Correlation (r)']],
      body: explainability.globalFeatures.slice(0, 10).map((f) => [
        f.feature,
        f.meanAbsShap.toFixed(4),
        (f.modelImportance * 100).toFixed(1) + '%',
        f.directionCorrelation.toFixed(3),
      ]),
      theme: 'striped',
      headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 40, right: 40 },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;
    addParagraph(explainability.causationDisclaimer, 8.5, [100, 116, 139]);
  }

  // 5. Anomaly Findings
  if (anomaly) {
    addSectionTitle('5. Anomaly Intelligence Findings');
    addParagraph(
      `Algorithm: ${anomaly.algorithmLabel}. Evaluated ${anomaly.totalRows} rows at contamination ${(anomaly.contamination * 100).toFixed(1)}% (threshold score ${anomaly.scoreThreshold.toFixed(3)}). Flagged ${anomaly.anomalyCount} anomalous records (${anomaly.anomalyPct.toFixed(1)}%).`
    );
    autoTable(doc, {
      startY: y,
      head: [['Feature', 'Normal Mean', 'Anomalous Mean', 'Z-Score Shift']],
      body: anomaly.featureDeviationSummary.slice(0, 8).map((f) => [
        f.feature,
        f.meanNormal.toFixed(2),
        f.meanAnomaly.toFixed(2),
        `${f.zShift >= 0 ? '+' : ''}${f.zShift.toFixed(2)}σ`,
      ]),
      theme: 'grid',
      headStyles: { fillColor: [15, 23, 42], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 40, right: 40 },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;
  }

  // 6. Cluster Analysis
  if (clustering) {
    addSectionTitle('6. Pattern Discovery & Cluster Segmentation');
    addParagraph(
      `Algorithm: ${clustering.algorithmLabel} with k=${clustering.k} clusters. Silhouette Score: ${clustering.silhouetteScore.toFixed(3)}. PCA 2D Variance Explained: ${clustering.pcaVarianceExplained[0].toFixed(1)}% (PC1) + ${clustering.pcaVarianceExplained[1].toFixed(1)}% (PC2).`
    );
    autoTable(doc, {
      startY: y,
      head: [['Segment', 'Size', 'Share', 'Top Distinguishing Trait']],
      body: clustering.profiles.map((p) => {
        const top = p.distinguishingFeatures[0];
        return [
          p.label,
          String(p.size),
          `${p.pct.toFixed(1)}%`,
          top ? `${top.feature} (mean ${top.mean.toFixed(2)}, ${top.zScore >= 0 ? '+' : ''}${top.zScore.toFixed(2)}σ)` : '-',
        ];
      }),
      theme: 'striped',
      headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], fontSize: 8.5 },
      bodyStyles: { fontSize: 8 },
      margin: { left: 40, right: 40 },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;
  }

  // 7. Scenario Analysis
  if (scenario) {
    addSectionTitle('7. Decision Intelligence Scenario Analysis');
    addParagraph(
      `Baseline Prediction: ${String(scenario.baselinePrediction.predictedValue)}  |  Modified Scenario Prediction: ${String(scenario.modifiedPrediction.predictedValue)}  |  Shift: ${scenario.deltaLabel}`
    );
    for (const rec of scenario.recommendations) {
      addParagraph(`• ${rec}`);
    }
    addParagraph(scenario.hypotheticalNotice, 8.5, [100, 116, 139]);
  }

  // 8. Recommendations & Limitations
  addSectionTitle('8. Actionable Recommendations & Limitations');
  const recs: string[] = [];
  if (dataset.profile.suggestions.length > 0) {
    recs.push(
      `Data Readiness: Address ${dataset.profile.suggestions.length} remaining data-hygiene suggestion(s) in Data Intelligence before production scoring.`
    );
  } else {
    recs.push('Data Readiness: Dataset passed missingness and duplicate checks with zero pending hygiene warnings.');
  }
  if (activeModel) {
    recs.push(
      `Predictive Deployment: "${activeModel.algorithmLabel}" targeting "${activeModel.targetColumn}" achieved ${activeModel.cvMetricName} CV = ${activeModel.cvScoreMean.toFixed(3)} across ${activeModel.cvFolds} folds.`
    );
  }
  if (anomaly && anomaly.anomalyCount > 0) {
    recs.push(
      `Risk Triage: Review the ${anomaly.anomalyCount} flagged anomalous records—particularly deviations in "${anomaly.featureDeviationSummary[0]?.feature ?? 'key features'}".`
    );
  }
  for (const r of recs) addParagraph(`• ${r}`);

  const limitations: string[] = [
    'All statistical findings and ML models reflect only the currently loaded dataset snapshot.',
    'Feature importances and SHAP values measure predictive contribution, never causal proof.',
    ...(activeModel?.limitations ?? []),
  ];
  addParagraph('Key Methodological Limitations:', 9.5, [15, 23, 42]);
  for (const lim of limitations) addParagraph(`- ${lim}`, 8.5, [71, 85, 105]);

  const safeName = dataset.meta.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  doc.save(`nexus_ai_report_${safeName}.pdf`);
}
