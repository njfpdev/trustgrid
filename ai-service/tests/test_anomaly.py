import sys, os, json
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import numpy as np
import pandas as pd
from app.models.anomaly import detect_anomalies


def test_flat_run_never_emits_infinity():
    base = pd.Timestamp("2026-01-01")
    readings = [
        {"ts": (base + pd.Timedelta(minutes=15 * i)).isoformat(), "kwh_produced": 5.0}
        for i in range(20 * 96)  # 20 days of flat, identical readings
    ]
    flagged = detect_anomalies(readings)
    dumped = json.dumps(flagged)  # would raise on Infinity/NaN if present
    assert "Infinity" not in dumped
    assert "NaN" not in dumped
    print(f"PASS: flat run of {len(readings)} identical readings -> {len(flagged)} flags, valid JSON")


def test_sustained_anomaly_is_not_masked_by_its_own_baseline():
    rng = np.random.default_rng(7)
    base = pd.Timestamp("2026-01-01")
    n_baseline = 20 * 96  # 20 days at 15-min intervals
    readings = [
        {"ts": (base + pd.Timedelta(minutes=15 * i)).isoformat(),
         "kwh_produced": float(10 + rng.normal(0, 0.3))}
        for i in range(n_baseline)
    ]
    # Sustained anomaly: 6 consecutive readings far outside normal range.
    anomaly_start = len(readings)
    for i in range(6):
        readings.append({
            "ts": (base + pd.Timedelta(minutes=15 * (n_baseline + i))).isoformat(),
            "kwh_produced": 45.0,
        })

    flagged = detect_anomalies(readings)
    flagged_ts = {f["ts"] for f in flagged}
    anomaly_ts = {readings[i]["ts"] for i in range(anomaly_start, anomaly_start + 6)}

    # At minimum, readings 3-6 of the anomaly run must be flagged (not
    # masked). Reading 1 can't be flagged (needs a consecutive predecessor),
    # and depending on window smoothing reading 2 may or may not clear the
    # threshold on its own - but the tail must be caught.
    later_anomalies = {readings[i]["ts"] for i in range(anomaly_start + 2, anomaly_start + 6)}
    assert later_anomalies.issubset(flagged_ts), (
        f"sustained anomaly readings were masked by their own baseline: "
        f"expected {later_anomalies} to be flagged, got {flagged_ts & anomaly_ts}"
    )
    print(f"PASS: sustained anomaly detected, {len(flagged_ts & anomaly_ts)}/6 anomaly readings flagged")
    print("Sample flag:", next(f for f in flagged if f['ts'] in anomaly_ts))


if __name__ == "__main__":
    test_flat_run_never_emits_infinity()
    test_sustained_anomaly_is_not_masked_by_its_own_baseline()
    print("\nBoth anomaly-detector adversarial tests passed.")
