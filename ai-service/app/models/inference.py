"""
Loads trained joblib artifacts once at import time (service startup) and
exposes prediction functions. If artifacts are missing (models not trained
yet), raises a clear error rather than silently retraining per-request.
"""
import os
import joblib
import numpy as np

from app.config import MODELS_DIR
from .revenue_risk_train import FEATURES as REVENUE_RISK_FEATURES
from .agent_segments_train import FEATURES as AGENT_SEGMENT_FEATURES

_revenue_risk_model = None
_revenue_risk_scaler = None
_revenue_risk_meta = None
_agent_segments_model = None
_agent_segments_scaler = None
_agent_segments_meta = None


def _artifact_path(name):
    return os.path.join(MODELS_DIR, name)


def _load_revenue_risk():
    global _revenue_risk_model, _revenue_risk_scaler, _revenue_risk_meta
    if _revenue_risk_model is None:
        path = _artifact_path("revenue_risk_model.joblib")
        if not os.path.exists(path):
            raise FileNotFoundError(
                "revenue_risk_model.joblib not found - run "
                "`python -m app.models.revenue_risk_train` first."
            )
        _revenue_risk_model = joblib.load(path)
        _revenue_risk_scaler = joblib.load(_artifact_path("revenue_risk_scaler.joblib"))
        _revenue_risk_meta = joblib.load(_artifact_path("revenue_risk_meta.joblib"))
    return _revenue_risk_model, _revenue_risk_scaler, _revenue_risk_meta


def _load_agent_segments():
    global _agent_segments_model, _agent_segments_scaler, _agent_segments_meta
    if _agent_segments_model is None:
        path = _artifact_path("agent_segments_model.joblib")
        if not os.path.exists(path):
            raise FileNotFoundError(
                "agent_segments_model.joblib not found - run "
                "`python -m app.models.agent_segments_train` first."
            )
        _agent_segments_model = joblib.load(path)
        _agent_segments_scaler = joblib.load(_artifact_path("agent_segments_scaler.joblib"))
        _agent_segments_meta = joblib.load(_artifact_path("agent_segments_meta.joblib"))
    return _agent_segments_model, _agent_segments_scaler, _agent_segments_meta


def predict_revenue_risk(features: dict) -> dict:
    model, scaler, meta = _load_revenue_risk()
    x = np.array([[features[f] for f in REVENUE_RISK_FEATURES]])
    x_s = scaler.transform(x)
    pred = int(model.predict(x_s)[0])
    proba = None
    if hasattr(model, "predict_proba"):
        proba = float(model.predict_proba(x_s)[0][1])
    return {
        "high_risk": bool(pred),
        "risk_probability": proba,
        "model_used": meta["model_name"],
        "feature_values": {f: features[f] for f in REVENUE_RISK_FEATURES},
    }


SEGMENT_LABELS = {0: "cluster_0", 1: "cluster_1", 2: "cluster_2"}


def predict_agent_segment(features: dict) -> dict:
    model, scaler, meta = _load_agent_segments()
    x = np.array([[features[f] for f in AGENT_SEGMENT_FEATURES]])
    x_s = scaler.transform(x)
    cluster = int(model.predict(x_s)[0])
    distances = model.transform(x_s)[0].tolist()
    return {
        "cluster": cluster,
        "distance_to_each_centroid": [round(d, 4) for d in distances],
        "feature_values": {f: features[f] for f in AGENT_SEGMENT_FEATURES},
        "model_silhouette_score": float(meta["silhouette_score"]),
    }
