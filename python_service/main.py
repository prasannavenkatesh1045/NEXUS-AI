"""
Optional standalone Python ML microservice for NEXUS AI using FastAPI & scikit-learn.
Run locally:
  cd python_service && pip install -r requirements.txt && uvicorn main:app --host 0.0.0.0 --port 8000
Then set PYTHON_ML_URL=http://localhost:8000 in the Node.js environment.
"""

from typing import Any, Dict, List, Literal, Optional
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from sklearn.cluster import AgglomerativeClustering, KMeans
from sklearn.compose import ColumnTransformer
from sklearn.decomposition import PCA
from sklearn.ensemble import (
    GradientBoostingClassifier,
    GradientBoostingRegressor,
    IsolationForest,
    RandomForestClassifier,
    RandomForestRegressor,
)
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    silhouette_score,
)
from sklearn.model_selection import cross_val_score, train_test_split
from sklearn.neighbors import LocalOutlierFactor
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeClassifier, DecisionTreeRegressor

app = FastAPI(title="NEXUS AI Python ML Service", version="1.0.0")


class TrainRequest(BaseModel):
    rows: List[Dict[str, Any]]
    target_column: str
    feature_columns: List[str]
    task_type: Literal["classification", "regression"]
    algorithms: List[str]
    test_split_ratio: float = 0.2
    cv_folds: int = 3
    random_state: int = 42


class AnomalyRequest(BaseModel):
    rows: List[Dict[str, Any]]
    algorithm: Literal["isolation_forest", "lof", "statistical_zscore"] = "isolation_forest"
    contamination: float = 0.05
    random_state: int = 42


class ClusterRequest(BaseModel):
    rows: List[Dict[str, Any]]
    feature_columns: List[str]
    algorithm: Literal["kmeans", "hierarchical"] = "kmeans"
    k: int = 3
    random_state: int = 42


@app.get("/health")
def health() -> Dict[str, str]:
    return {"status": "ok", "runtime": "python-scikit-learn"}


@app.post("/train")
def train_models(req: TrainRequest) -> Dict[str, Any]:
    df = pd.DataFrame(req.rows)
    if req.target_column not in df.columns:
        raise HTTPException(status_code=400, detail="Target column missing.")
    df = df.dropna(subset=[req.target_column]).copy()
    if len(df) < 20:
        raise HTTPException(status_code=400, detail="Need at least 20 non-null target rows.")

    X = df[req.feature_columns].copy()
    y = df[req.target_column]

    num_cols = [c for c in req.feature_columns if pd.api.types.is_numeric_dtype(X[c])]
    cat_cols = [c for c in req.feature_columns if c not in num_cols]

    preprocessor = ColumnTransformer(
        transformers=[
            (
                "num",
                Pipeline([("imputer", SimpleImputer(strategy="median")), ("scaler", StandardScaler())]),
                num_cols,
            ),
            (
                "cat",
                Pipeline(
                    [
                        ("imputer", SimpleImputer(strategy="most_frequent")),
                        ("ohe", OneHotEncoder(handle_unknown="ignore", max_categories=12)),
                    ]
                ),
                cat_cols,
            ),
        ]
    )

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=req.test_split_ratio, random_state=req.random_state
    )

    results = []
    for algo in req.algorithms:
        estimator: Any = None
        if req.task_type == "classification":
            if algo == "logistic_regression":
                estimator = LogisticRegression(max_iter=500, random_state=req.random_state)
            elif algo == "decision_tree":
                estimator = DecisionTreeClassifier(max_depth=6, random_state=req.random_state)
            elif algo == "random_forest":
                estimator = RandomForestClassifier(n_estimators=100, random_state=req.random_state)
            elif algo == "gradient_boosting":
                estimator = GradientBoostingClassifier(random_state=req.random_state)
        else:
            if algo == "linear_regression":
                estimator = Ridge(alpha=1.0)
            elif algo == "decision_tree":
                estimator = DecisionTreeRegressor(max_depth=6, random_state=req.random_state)
            elif algo == "random_forest":
                estimator = RandomForestRegressor(n_estimators=100, random_state=req.random_state)
            elif algo == "gradient_boosting":
                estimator = GradientBoostingRegressor(random_state=req.random_state)

        if estimator is None:
            continue

        pipe = Pipeline([("prep", preprocessor), ("model", estimator)])
        pipe.fit(X_train, y_train)
        preds = pipe.predict(X_test)
        cv_scores = cross_val_score(pipe, X_train, y_train, cv=req.cv_folds)

        if req.task_type == "classification":
            avg = "binary" if y.nunique() == 2 else "macro"
            pos_label = sorted(y.unique())[1] if y.nunique() == 2 else None
            roc = None
            if y.nunique() == 2 and hasattr(pipe, "predict_proba"):
                probs = pipe.predict_proba(X_test)[:, 1]
                roc = float(roc_auc_score((y_test == pos_label).astype(int), probs))
            results.append(
                {
                    "algorithm": algo,
                    "accuracy": float(accuracy_score(y_test, preds)),
                    "precision": float(
                        precision_score(y_test, preds, average=avg, pos_label=pos_label, zero_division=0)
                    ),
                    "recall": float(
                        recall_score(y_test, preds, average=avg, pos_label=pos_label, zero_division=0)
                    ),
                    "f1_score": float(
                        f1_score(y_test, preds, average=avg, pos_label=pos_label, zero_division=0)
                    ),
                    "roc_auc": roc,
                    "confusion_matrix": confusion_matrix(y_test, preds).tolist(),
                    "cv_mean": float(np.mean(cv_scores)),
                    "cv_std": float(np.std(cv_scores)),
                }
            )
        else:
            mse = float(mean_squared_error(y_test, preds))
            results.append(
                {
                    "algorithm": algo,
                    "mae": float(mean_absolute_error(y_test, preds)),
                    "mse": mse,
                    "rmse": float(np.sqrt(mse)),
                    "r2": float(r2_score(y_test, preds)),
                    "cv_mean": float(np.mean(cv_scores)),
                    "cv_std": float(np.std(cv_scores)),
                }
            )

    return {"models": results}


@app.post("/anomaly")
def detect_anomalies(req: AnomalyRequest) -> Dict[str, Any]:
    df = pd.DataFrame(req.rows)
    num_df = df.select_dtypes(include=[np.number])
    if num_df.shape[1] == 0:
        raise HTTPException(status_code=400, detail="No numeric columns found.")
    X = StandardScaler().fit_transform(SimpleImputer(strategy="median").fit_transform(num_df))

    if req.algorithm == "isolation_forest":
        clf = IsolationForest(contamination=req.contamination, random_state=req.random_state)
        labels = clf.fit_predict(X)
        raw_scores = -clf.decision_function(X)
    elif req.algorithm == "lof":
        clf = LocalOutlierFactor(contamination=req.contamination)
        labels = clf.fit_predict(X)
        raw_scores = -clf.negative_outlier_factor_
    else:
        z_max = np.max(np.abs(X), axis=1)
        thresh = float(np.quantile(z_max, 1 - req.contamination))
        labels = np.where(z_max >= thresh, -1, 1)
        raw_scores = z_max

    return {
        "anomaly_indices": [int(i) for i, lbl in enumerate(labels) if lbl == -1],
        "scores": [float(s) for s in raw_scores],
    }


@app.post("/cluster")
def cluster_data(req: ClusterRequest) -> Dict[str, Any]:
    df = pd.DataFrame(req.rows)[req.feature_columns]
    X = StandardScaler().fit_transform(SimpleImputer(strategy="median").fit_transform(df))
    if req.algorithm == "kmeans":
        model = KMeans(n_clusters=req.k, n_init="auto", random_state=req.random_state)
    else:
        model = AgglomerativeClustering(n_clusters=req.k, linkage="ward")
    labels = model.fit_predict(X)
    sil = float(silhouette_score(X, labels))
    pca = PCA(n_components=2, random_state=req.random_state)
    coords = pca.fit_transform(X)
    return {
        "assignments": labels.tolist(),
        "silhouette_score": sil,
        "pca_coords": coords.tolist(),
        "variance_explained": [float(v * 100) for v in pca.explained_variance_ratio_],
    }
