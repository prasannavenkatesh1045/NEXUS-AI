import express from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import Papa from 'papaparse';
import * as XLSX from '@e965/xlsx';
import dotenv from 'dotenv';
import { getSampleDatasets, getSampleDatasetById } from './src/engine/sampleDatasets.ts';
import { applyCleaningOperation, normalizeRowValues, profileDataset } from './src/engine/profiler.ts';
import { computeEDA } from './src/engine/eda.ts';
import { computeExplainability, predictWithModel, trainPredictiveModels } from './src/engine/mlModels.ts';
import { detectAnomalies } from './src/engine/anomaly.ts';
import { runClustering } from './src/engine/clustering.ts';
import type {
  ActiveDataset,
  AnomalyAlgorithm,
  ClusteringAlgorithm,
  DataRow,
  MLTaskType,
  ModelAlgorithmId,
  TrainedModelArtifact,
} from './src/types/nexus.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_ROWS_ALLOWED = 8000;
const MODELS_DIR = path.resolve(process.cwd(), 'data', 'models');

function ensureModelsDir() {
  if (!fs.existsSync(MODELS_DIR)) {
    fs.mkdirSync(MODELS_DIR, { recursive: true });
  }
}

function resolveSafeModelPath(id: string): string | null {
  if (!/^[a-zA-Z0-9_-]{4,96}$/.test(id)) return null;
  const resolved = path.resolve(MODELS_DIR, `${id}.json`);
  if (!resolved.startsWith(MODELS_DIR + path.sep)) return null;
  return resolved;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

async function startServer() {
  ensureModelsDir();
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Health & Capabilities
  app.get('/api/health', async (_req, res) => {
    const pythonUrl = process.env.PYTHON_ML_URL?.trim();
    let pythonHealthy = false;
    if (pythonUrl) {
      try {
        const parsed = new URL(pythonUrl);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          const resp = await fetch(`${parsed.origin}/health`, { signal: AbortSignal.timeout(1500) });
          pythonHealthy = resp.ok;
        }
      } catch {
        pythonHealthy = false;
      }
    }
    res.json({
      status: 'ok',
      engine: 'Node.js / TypeScript Statistical & ML Engine',
      pythonServiceConfigured: Boolean(pythonUrl),
      pythonServiceHealthy: pythonHealthy,
      maxUploadMb: 15,
      maxRows: MAX_ROWS_ALLOWED,
    });
  });

  // Built-in Sample Datasets (metadata list)
  app.get('/api/datasets/samples', (_req, res) => {
    const samples = getSampleDatasets().map((s) => s.meta);
    res.json({ samples });
  });

  // Load a specific built-in sample dataset with full profile
  app.get('/api/datasets/samples/:id', (req, res) => {
    const bundle = getSampleDatasetById(req.params.id);
    if (!bundle) {
      res.status(404).json({ error: 'Sample dataset not found.' });
      return;
    }
    const { rows } = normalizeRowValues(bundle.rows, bundle.columns);
    const profile = profileDataset(rows, bundle.columns);
    const active: ActiveDataset = {
      meta: {
        ...bundle.meta,
        rowCount: rows.length,
        columnCount: bundle.columns.length,
      },
      columns: bundle.columns,
      rows,
      profile,
      cleaningHistory: [],
    };
    res.json(active);
  });

  // Upload CSV / Excel dataset
  app.post('/api/upload', upload.single('file'), (req, res) => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'No file uploaded. Please select a CSV or Excel (.xlsx/.xls) file.' });
        return;
      }

      const ext = path.extname(file.originalname).toLowerCase();
      if (!['.csv', '.xlsx', '.xls'].includes(ext)) {
        res.status(400).json({ error: 'Unsupported file format. Only .csv, .xlsx, and .xls files are allowed.' });
        return;
      }

      let rawRows: DataRow[] = [];
      let columns: string[] = [];

      if (ext === '.csv') {
        const text = file.buffer.toString('utf-8');
        const parsed = Papa.parse<Record<string, unknown>>(text, {
          header: true,
          skipEmptyLines: true,
          dynamicTyping: false,
        });
        if (parsed.errors.length > 0 && parsed.data.length === 0) {
          res.status(400).json({ error: `CSV parsing failed: ${parsed.errors[0].message}` });
          return;
        }
        columns = (parsed.meta.fields ?? []).map((c) => c.trim()).filter(Boolean);
        rawRows = parsed.data.slice(0, MAX_ROWS_ALLOWED).map((r) => {
          const out: DataRow = {};
          for (const col of columns) {
            const val = r[col];
            out[col] = val === undefined ? null : (val as string | number | boolean | null);
          }
          return out;
        });
      } else {
        const wb = XLSX.read(file.buffer, { type: 'buffer' });
        const firstSheet = wb.SheetNames[0];
        if (!firstSheet) {
          res.status(400).json({ error: 'Uploaded Excel workbook contains no sheets.' });
          return;
        }
        const sheet = wb.Sheets[firstSheet];
        const jsonRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: null });
        if (jsonRows.length === 0) {
          res.status(400).json({ error: 'Uploaded Excel sheet is empty.' });
          return;
        }
        columns = Object.keys(jsonRows[0]).map((c) => c.trim()).filter(Boolean);
        rawRows = jsonRows.slice(0, MAX_ROWS_ALLOWED).map((r) => {
          const out: DataRow = {};
          for (const col of columns) {
            const val = r[col];
            out[col] = val === undefined ? null : (val as string | number | boolean | null);
          }
          return out;
        });
      }

      if (columns.length < 2 || rawRows.length < 5) {
        res.status(400).json({
          error: 'Dataset must contain at least 2 columns and 5 valid rows for analysis.',
        });
        return;
      }

      const { rows } = normalizeRowValues(rawRows, columns);
      const profile = profileDataset(rows, columns);
      const baseName = path.basename(file.originalname, ext).replace(/[_-]+/g, ' ').trim();

      const active: ActiveDataset = {
        meta: {
          id: `upload_${Date.now()}`,
          name: baseName || 'Uploaded Dataset',
          domain: 'User Uploaded Dataset',
          description: `Uploaded ${ext.toUpperCase().slice(1)} file (${file.originalname}) with ${rows.length} rows and ${columns.length} columns.`,
          sourceLabel: 'User Upload',
          suitableAnalyses: ['EDA', 'Data Cleaning', 'Predictive ML', 'Anomaly Detection', 'Clustering'],
          rowCount: rows.length,
          columnCount: columns.length,
          createdAt: new Date().toISOString(),
        },
        columns,
        rows,
        profile,
        cleaningHistory: [],
      };
      res.json(active);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to parse uploaded file.';
      res.status(500).json({ error: msg });
    }
  });

  // Cleaning endpoint
  app.post('/api/datasets/clean', (req, res) => {
    try {
      const { rows, columns, operation, targetColumn } = req.body as {
        rows: DataRow[];
        columns: string[];
        operation: Parameters<typeof applyCleaningOperation>[2];
        targetColumn: string | null;
      };
      if (!Array.isArray(rows) || !Array.isArray(columns)) {
        res.status(400).json({ error: 'Invalid dataset payload.' });
        return;
      }
      const cleaned = applyCleaningOperation(rows, columns, operation, targetColumn);
      const profile = profileDataset(cleaned.rows, columns);
      res.json({ rows: cleaned.rows, profile, logMessage: cleaned.logMessage });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Cleaning failed.' });
    }
  });

  // EDA endpoint
  app.post('/api/ml/eda', (req, res) => {
    try {
      const { rows, columns } = req.body as { rows: DataRow[]; columns: string[] };
      if (!Array.isArray(rows) || !Array.isArray(columns) || rows.length === 0) {
        res.status(400).json({ error: 'Valid dataset rows and columns are required for EDA.' });
        return;
      }
      const profile = profileDataset(rows, columns);
      const eda = computeEDA(rows, profile);
      res.json({ profile, eda });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'EDA calculation failed.' });
    }
  });

  // Train predictive models
  app.post('/api/ml/train', (req, res) => {
    try {
      const {
        datasetId,
        datasetName,
        rows,
        targetColumn,
        featureColumns,
        taskType,
        algorithms,
        testSplitRatio = 0.2,
        cvFolds = 3,
        seed = 42,
      } = req.body as {
        datasetId: string;
        datasetName: string;
        rows: DataRow[];
        targetColumn: string;
        featureColumns: string[];
        taskType: MLTaskType;
        algorithms: ModelAlgorithmId[];
        testSplitRatio?: number;
        cvFolds?: number;
        seed?: number;
      };

      if (!Array.isArray(rows) || rows.length < 20) {
        res.status(400).json({ error: 'At least 20 dataset rows are required for model training.' });
        return;
      }
      if (!targetColumn || !Array.isArray(featureColumns) || featureColumns.length === 0) {
        res.status(400).json({ error: 'Target column and at least one feature column are required.' });
        return;
      }

      const safeSplit = Math.min(0.4, Math.max(0.1, Number(testSplitRatio) || 0.2));
      const safeFolds = Math.min(5, Math.max(2, Math.round(Number(cvFolds) || 3)));
      const result = trainPredictiveModels({
        datasetId: String(datasetId || 'dataset'),
        datasetName: String(datasetName || 'Dataset'),
        rows: rows.slice(0, MAX_ROWS_ALLOWED),
        targetColumn,
        featureColumns,
        taskType,
        algorithms,
        testSplitRatio: safeSplit,
        cvFolds: safeFolds,
        seed: Number(seed) || 42,
      });

      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Model training failed.' });
    }
  });

  // Predict single input / scenario
  app.post('/api/ml/predict', (req, res) => {
    try {
      const { model, inputRow } = req.body as {
        model: TrainedModelArtifact;
        inputRow: Record<string, string | number | boolean | null>;
      };
      if (!model || !model.serializedModel || !inputRow) {
        res.status(400).json({ error: 'Valid trained model and input row are required.' });
        return;
      }
      const prediction = predictWithModel(model, inputRow);
      res.json(prediction);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Prediction failed.' });
    }
  });

  // Explainability (SHAP + global/local)
  app.post('/api/ml/explain', (req, res) => {
    try {
      const { model, rows } = req.body as { model: TrainedModelArtifact; rows: DataRow[] };
      if (!model || !Array.isArray(rows) || rows.length === 0) {
        res.status(400).json({ error: 'Trained model and dataset rows are required.' });
        return;
      }
      const result = computeExplainability(model, rows);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Explainability computation failed.' });
    }
  });

  // Anomaly Detection
  app.post('/api/ml/anomaly', (req, res) => {
    try {
      const { rows, columns, algorithm = 'isolation_forest', contamination = 0.05, seed = 42 } = req.body as {
        rows: DataRow[];
        columns: string[];
        algorithm?: AnomalyAlgorithm;
        contamination?: number;
        seed?: number;
      };
      if (!Array.isArray(rows) || rows.length < 10) {
        res.status(400).json({ error: 'At least 10 rows are required for anomaly detection.' });
        return;
      }
      const safeContam = Math.min(0.25, Math.max(0.01, Number(contamination) || 0.05));
      const result = detectAnomalies({
        rows: rows.slice(0, MAX_ROWS_ALLOWED),
        columns,
        algorithm,
        contamination: safeContam,
        seed: Number(seed) || 42,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Anomaly detection failed.' });
    }
  });

  // Clustering & PCA
  app.post('/api/ml/cluster', (req, res) => {
    try {
      const { rows, columns, selectedFeatures, algorithm = 'kmeans', k = 3, seed = 42 } = req.body as {
        rows: DataRow[];
        columns: string[];
        selectedFeatures?: string[];
        algorithm?: ClusteringAlgorithm;
        k?: number;
        seed?: number;
      };
      if (!Array.isArray(rows) || rows.length < 10) {
        res.status(400).json({ error: 'At least 10 rows are required for clustering.' });
        return;
      }
      const result = runClustering({
        rows: rows.slice(0, MAX_ROWS_ALLOWED),
        columns,
        selectedFeatures,
        algorithm,
        k: Math.min(8, Math.max(2, Math.round(Number(k) || 3))),
        seed: Number(seed) || 42,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Clustering failed.' });
    }
  });

  // Saved Models Persistence (File-backed JSON store with strict path confinement)
  app.get('/api/workspace/models', (_req, res) => {
    try {
      ensureModelsDir();
      const files = fs.readdirSync(MODELS_DIR).filter((f) => f.endsWith('.json'));
      const models: TrainedModelArtifact[] = [];
      for (const file of files) {
        const resolved = path.resolve(MODELS_DIR, file);
        if (!resolved.startsWith(MODELS_DIR + path.sep)) continue;
        const content = fs.readFileSync(resolved, 'utf-8');
        models.push(JSON.parse(content) as TrainedModelArtifact);
      }
      models.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      res.json({ models });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to list saved models.' });
    }
  });

  app.post('/api/workspace/models', (req, res) => {
    try {
      ensureModelsDir();
      const model = req.body as TrainedModelArtifact;
      if (!model || !model.id || !model.algorithm) {
        res.status(400).json({ error: 'Invalid model artifact.' });
        return;
      }
      const safePath = resolveSafeModelPath(model.id);
      if (!safePath) {
        res.status(400).json({ error: 'Invalid model identifier format.' });
        return;
      }
      fs.writeFileSync(safePath, JSON.stringify(model, null, 2), 'utf-8');
      res.json({ saved: true, id: model.id });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to save model.' });
    }
  });

  app.delete('/api/workspace/models/:id', (req, res) => {
    try {
      const safePath = resolveSafeModelPath(req.params.id);
      if (!safePath) {
        res.status(400).json({ error: 'Invalid model identifier.' });
        return;
      }
      if (fs.existsSync(safePath)) {
        fs.unlinkSync(safePath);
      }
      res.json({ deleted: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to delete model.' });
    }
  });

  // Error handler for multer size limits
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err && typeof err === 'object' && 'code' in err && (err as { code: string }).code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({ error: 'Uploaded file exceeds the 15 MB limit.' });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXUS AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
