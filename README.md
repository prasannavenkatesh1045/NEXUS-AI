# NEXUS AI — Autonomous Data Intelligence & Predictive Decision Platform

**[🚀 Live Application — Open NEXUS AI](https://okmew1bwb2.dev.ap-jt.com/)**

**Tagline:** Transform Raw Data Into Intelligent Decisions.

NEXUS AI is a full-stack SaaS analytics, machine learning, anomaly detection, explainability, clustering, decision simulation, and automated PDF reporting platform built with React, TypeScript, Tailwind CSS, Express, and a modular statistical/ML compute engine.

---

## Core Modules

1. **Smart Data Intelligence** — CSV/Excel (`.csv`, `.xlsx`, `.xls`) upload, column type inference, completeness/uniqueness/validity quality scoring, automated cleaning suggestions, interactive cleaning actions (imputation, deduplication, type coercion, IQR winsorization), and cleaned CSV export.

2. **Automated Exploratory Data Analysis** — Histograms, Tukey box plots, Pearson correlation heatmap, interactive feature scatter plots, categorical breakdowns, missingness profile, IQR & Z-score outlier detection, time-series trend + 7-point moving average, and data-grounded observations.

3. **Predictive AI Engine** — Classification and regression supporting Logistic Regression, Ridge Linear Regression, CART Decision Trees, Random Forest, and Gradient Boosting. Enforces strict train/test splitting prior to preprocessing (preventing data leakage), k-fold cross-validation, Confusion Matrix, ROC-AUC, MAE/MSE/RMSE/R², live prediction scoring, and model save/load/JSON export.

4. **Anomaly Intelligence** — Isolation Forest, Local Outlier Factor (LOF), and Multivariate Statistical Z-Score detection with 2D PCA projection, score histograms, normal-vs-anomalous feature comparisons, and flagged CSV export.

5. **Explainable AI** — Global Mean |SHAP| feature attribution, model feature importance, individual prediction waterfall explanations, plain-language narratives, and explicit correlation-vs-causation safeguards.

6. **Pattern Discovery & Segmentation** — K-Means++ and Agglomerative Hierarchical (Ward) clustering with 2D PCA projection, Elbow (inertia) curve, Silhouette score evaluation, cluster profiles, and cluster assignment CSV export.

7. **Decision Intelligence** — Interactive counterfactual what-if simulator comparing baseline and modified scenarios, parameter sensitivity projection curves, data-driven recommendations, and clear hypothetical vs. observed disclaimers.

8. **Automated Intelligence Reports** — Multi-section PDF report generation (`jsPDF` + `jsPDF-AutoTable`) exporting exclusively calculated results, metrics, and limitations.

---

## Built-In Domain Datasets

NEXUS AI includes 7 clearly labelled synthetic domain datasets ready for immediate analysis:

- **Retail & E-Commerce Orders** (`retail_ecommerce`)
- **Customer Churn & Retention** (`customer_churn`)
- **Financial Transactions & Risk** (`financial_transactions`)
- **Clinical Readmission Research** (`healthcare_research`)
- **Workforce Attrition Analytics** (`employee_attrition`)
- **Smart Grid Energy Consumption** (`energy_consumption`)
- **Municipal Water Distribution** (`water_consumption`)

---

## Architecture & Compute Engine

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, custom responsive SVG visualizations, `jsPDF`.
- **Backend:** Express (`server.ts`) handling secure multipart file uploads (`multer`, 15 MB / 8,000-row limits), dataset profiling, ML training/inference, and file-confined model persistence (`./data/models`).
- **ML Engine (`src/engine/`):** Genuine pure TypeScript statistical and machine learning algorithms executing in-process on the Node.js server with zero external paid API keys required.
- **Optional Python Microservice (`python_service/`):** A standalone FastAPI + `scikit-learn` + `pandas` service is included for teams deploying a dedicated Python ML worker alongside the Node.js application.

---

## Local Setup & Running

### 1. Node.js Full-Stack App (Default)

```bash
npm install
npm run dev
```

The server starts on `http://localhost:3000`.

### 2. Production Build

```bash
npm run build
NODE_ENV=production npm start
```

### 3. Optional Python ML Microservice

```bash
cd python_service
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

Configure `PYTHON_ML_URL=http://localhost:8000` in `.env` when running alongside the Python service.

---

## Docker Deployment

```bash
docker build -t nexus-ai .
docker run -p 3000:3000 -e NODE_ENV=production nexus-ai
```

---

## Methodological Safeguards

- **Leakage Prevention:** Imputers, standard scalers, and one-hot category encoders are fitted exclusively on training partitions (and independently inside every CV fold).
- **No Causation Claims:** Feature importance and SHAP attributions quantify statistical association in the model, never causal proof.
- **Scenario Disclaimers:** What-if simulations explicitly distinguish counterfactual model estimates from observed outcomes.
