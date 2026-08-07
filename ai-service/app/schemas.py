from typing import Optional
from pydantic import BaseModel, Field


class ReadingIn(BaseModel):
    ts: str
    kwh_produced: float
    kwh_consumed: Optional[float] = 0.0
    tamper_flag: Optional[bool] = False


class ForecastRequest(BaseModel):
    site_id: str
    readings: list[ReadingIn]


class AnomalyRequest(BaseModel):
    site_id: str
    readings: list[ReadingIn]


class CarbonReadinessRequest(BaseModel):
    site: dict


class RevenueRiskRequest(BaseModel):
    site_id: Optional[str] = None
    collection_efficiency: float
    activation_delay_days: float
    payment_failure_rate: float
    agent_reversal_rate: float
    tamper_events: float
    days_since_last_payment: float


class AgentSegmentRequest(BaseModel):
    agent_id: Optional[str] = None
    txn_per_week: float
    avg_delay_hours: float
    reversal_rate: float
    avg_topup_ngn: float


class ExecutiveBriefRequest(BaseModel):
    portfolio_kpis: dict


class FraudNarrativeRequest(BaseModel):
    flagged_site_month: dict
