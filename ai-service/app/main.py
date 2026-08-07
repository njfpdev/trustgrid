import os
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.schemas import (
    ForecastRequest, AnomalyRequest, CarbonReadinessRequest,
    RevenueRiskRequest, AgentSegmentRequest,
    ExecutiveBriefRequest, FraudNarrativeRequest,
)
from app.models.forecasting import forecast_demand
from app.models.anomaly import detect_anomalies
from app.models.carbon_readiness import score_carbon_readiness
from app.models.inference import predict_revenue_risk, predict_agent_segment
from app.llm_reporting import generate_executive_brief, generate_fraud_narrative
from app.queue import enqueue_for_review
from app.daily_monitor import run_daily_monitor

app = FastAPI(title="TrustGrid AI Service", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.environ.get("CORS_ORIGIN", "http://localhost:4000")],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {"status": "ok", "service": "trustgrid-ai-service"}


@app.post("/forecast")
def forecast(req: ForecastRequest):
    readings = [r.model_dump() for r in req.readings]
    return forecast_demand(readings)


@app.post("/anomalies")
def anomalies(req: AnomalyRequest):
    readings = [r.model_dump() for r in req.readings]
    flagged = detect_anomalies(readings)
    return {"site_id": req.site_id, "anomalies": flagged, "count": len(flagged)}


@app.post("/carbon-readiness")
def carbon_readiness(req: CarbonReadinessRequest):
    return score_carbon_readiness(req.site)


@app.post("/revenue-risk")
def revenue_risk(req: RevenueRiskRequest):
    try:
        features = req.model_dump(exclude={"site_id"})
        result = predict_revenue_risk(features)
        result["site_id"] = req.site_id
        return result
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@app.post("/agent-segments")
def agent_segments(req: AgentSegmentRequest):
    try:
        features = req.model_dump(exclude={"agent_id"})
        result = predict_agent_segment(features)
        result["agent_id"] = req.agent_id
        return result
    except FileNotFoundError as exc:
        raise HTTPException(status_code=503, detail=str(exc))


@app.post("/executive-brief")
def executive_brief(req: ExecutiveBriefRequest):
    brief = generate_executive_brief(req.portfolio_kpis)
    enqueue_for_review("executive_brief", brief, site_id=None)
    return brief


@app.post("/fraud-narrative")
def fraud_narrative(req: FraudNarrativeRequest):
    narrative = generate_fraud_narrative(req.flagged_site_month)
    site_id = req.flagged_site_month.get("site_id")
    enqueue_for_review("fraud_narrative", narrative, site_id=site_id)
    return narrative


@app.post("/daily-monitor")
def daily_monitor():
    import pandas as pd
    data_dir = os.path.join(os.path.dirname(__file__), "..", "..", "scripts", "synthetic_data")
    try:
        sites_df = pd.read_csv(os.path.join(data_dir, "sites.csv"))
        readings_df = pd.read_csv(os.path.join(data_dir, "readings.csv"))
        payments_df = pd.read_csv(os.path.join(data_dir, "payments.csv"))
    except FileNotFoundError:
        raise HTTPException(
            status_code=503,
            detail="No synthetic/seeded data found. Run scripts/generate_synthetic_data.py first, "
                   "or wire this endpoint to pull live data from the core platform DB.",
        )
    return run_daily_monitor(sites_df, readings_df, payments_df)
