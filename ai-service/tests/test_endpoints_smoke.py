import sys, os, json
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def make_readings(n_days=10, start="2026-01-01"):
    import pandas as pd
    base = pd.Timestamp(start)
    return [
        {"ts": (base + pd.Timedelta(minutes=15 * i)).isoformat(), "kwh_produced": 5 + (i % 96) * 0.02, "kwh_consumed": 2.0}
        for i in range(n_days * 96)
    ]


def check(name, res, expect=200):
    ok = res.status_code == expect
    print(f"{'PASS' if ok else 'FAIL'} {name}: {res.status_code}")
    if not ok:
        print("   body:", res.text[:300])
    assert ok
    return res.json()


print("=== /health ===")
check("health", client.get("/health"))

print("\n=== /forecast (short history -> flat fallback) ===")
r = check("forecast short", client.post("/forecast", json={"site_id": "s1", "readings": make_readings(5)}))
assert r["method"] == "flat_average_fallback"
print("   method:", r["method"], "| sample:", r["forecast"][0])

print("\n=== /forecast (long history -> seasonal model) ===")
r = check("forecast long", client.post("/forecast", json={"site_id": "s1", "readings": make_readings(35)}))
assert r["method"] in ("prophet", "seasonal_naive_fallback")
print("   method:", r["method"], "| sample:", r["forecast"][0])

print("\n=== /anomalies ===")
r = check("anomalies", client.post("/anomalies", json={"site_id": "s1", "readings": make_readings(20)}))
print("   count:", r["count"])

print("\n=== /carbon-readiness ===")
r = check("carbon-readiness", client.post("/carbon-readiness", json={"site": {
    "site_id": "s1", "name": "Test", "capacity_kw": 10, "commissioning_date": "2024-01-01",
    "location": "loc", "meters": [{"nemsa_certified": True}],
}}))
print("   score:", r["score"], "| missing:", r["missing_fields"])

print("\n=== /revenue-risk ===")
r = check("revenue-risk", client.post("/revenue-risk", json={
    "site_id": "s1", "collection_efficiency": 0.55, "activation_delay_days": 4,
    "payment_failure_rate": 0.35, "agent_reversal_rate": 0.25, "tamper_events": 3,
    "days_since_last_payment": 20,
}))
print("   ", r)

print("\n=== /agent-segments ===")
r = check("agent-segments", client.post("/agent-segments", json={
    "agent_id": "a1", "txn_per_week": 42, "avg_delay_hours": 3.5, "reversal_rate": 0.04, "avg_topup_ngn": 1900,
}))
print("   ", r)

print("\n=== /executive-brief (no API key -> graceful error field, still draft status) ===")
r = check("executive-brief", client.post("/executive-brief", json={"portfolio_kpis": {
    "total_sites": 10, "high_risk_sites": 2, "customer_name": "SHOULD_BE_STRIPPED",
}}))
assert r["status"] == "draft_pending_human_review"
assert "customer_name" not in r["input_redacted"]
print("   status:", r["status"], "| redacted ok:", "customer_name" not in r["input_redacted"], "| error:", r["error"])

print("\n=== /fraud-narrative ===")
r = check("fraud-narrative", client.post("/fraud-narrative", json={"flagged_site_month": {
    "site_id": "s1", "collection_efficiency": 0.4, "phone_number": "08099999999", "notes": "call 08088888888 asap",
}}))
assert r["status"] == "draft_pending_human_review"
assert "phone_number" not in r["input_redacted"]
assert "notes" not in r["input_redacted"]
print("   status:", r["status"], "| redacted:", r["input_redacted"])

print("\nAll AI-service endpoint smoke tests passed (LLM calls fail gracefully without an API key, as expected).")
