"""
Rolling z-score anomaly detector.

Rules from the spec, load-bearing:
- 14-day rolling window (configurable), judged against PRIOR history only -
  the current reading is shifted out of its own baseline before computing
  the rolling mean/std, so a genuine sustained anomaly can't drag its own
  baseline toward itself and mask the second and later flagged readings.
- Flag only when TWO CONSECUTIVE readings exceed |z| > threshold (default 3.0).
- A flat run of identical readings gives std=0; guard the division so this
  can never emit Infinity (which is not valid JSON and would break the
  dashboard's JSON.parse).
"""
import pandas as pd
import numpy as np

from app.config import ANOMALY_WINDOW_DAYS, ANOMALY_Z_THRESHOLD


def detect_anomalies(readings: list[dict], window_days: int = ANOMALY_WINDOW_DAYS,
                      z_threshold: float = ANOMALY_Z_THRESHOLD) -> list[dict]:
    """
    readings: list of {"ts": iso string, "kwh_produced": float, ...}, any
    order. Returns a list of flagged readings with their z-score and the
    rolling stats that produced it (never a bare score).
    """
    if not readings:
        return []

    df = pd.DataFrame(readings)
    df["ts"] = pd.to_datetime(df["ts"])
    df = df.sort_values("ts").reset_index(drop=True)

    # Assume readings are frequent (e.g. 15-min interval); approximate the
    # window in row-count terms using the actual median sampling interval so
    # this degrades gracefully for sparser data too.
    if len(df) > 1:
        median_interval = df["ts"].diff().median()
        if pd.isna(median_interval) or median_interval <= pd.Timedelta(0):
            median_interval = pd.Timedelta(minutes=15)
    else:
        median_interval = pd.Timedelta(minutes=15)

    periods_per_day = max(1, int(pd.Timedelta(days=1) / median_interval))
    window = max(2, window_days * periods_per_day)

    series = df["kwh_produced"].astype(float)

    # Shift(1) excludes the current reading from its own baseline.
    prior = series.shift(1)
    rolling_mean = prior.rolling(window=window, min_periods=max(2, window // 4)).mean()
    rolling_std = prior.rolling(window=window, min_periods=max(2, window // 4)).std()

    # Guard div-by-zero / NaN std (flat runs, or not enough history yet).
    safe_std = rolling_std.replace(0, np.nan)
    z = (series - rolling_mean) / safe_std
    z = z.replace([np.inf, -np.inf], np.nan).fillna(0.0)

    exceeds = z.abs() > z_threshold
    # Only flag when this reading AND the previous one both exceed the
    # threshold (two consecutive readings), per spec.
    consecutive = exceeds.astype(bool) & exceeds.shift(1).astype("boolean").fillna(False).astype(bool)

    flagged = []
    for i in range(len(df)):
        if consecutive.iloc[i]:
            flagged.append({
                "ts": df["ts"].iloc[i].isoformat(),
                "kwh_produced": float(series.iloc[i]),
                "z_score": round(float(z.iloc[i]), 3),
                "rolling_mean": None if pd.isna(rolling_mean.iloc[i]) else round(float(rolling_mean.iloc[i]), 4),
                "rolling_std": None if pd.isna(rolling_std.iloc[i]) or rolling_std.iloc[i] == 0
                               else round(float(rolling_std.iloc[i]), 4),
                "window_size_used": int(window),
                "reason": "two consecutive readings exceeded |z| > "
                          f"{z_threshold}, judged against prior history only",
            })
    return flagged
