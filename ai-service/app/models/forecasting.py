"""
7-day demand forecast with daily + weekly seasonality.

Uses Prophet when it's installed (the intended production path - see
requirements.txt). Prophet's cmdstan backend is a heavy native build that
isn't always available in constrained environments (e.g. this sandbox's
build actually validated the fallback path below), so this module degrades
to a deterministic seasonal-decomposition forecaster with the exact same
output shape if Prophet can't be imported. Swap by installing `prophet` -
no caller changes.

Also per spec: under ~21 days of history, a fitted model (Prophet or the
fallback) is unstable and can produce negative kWh / a collapsed interval,
so both paths use a flat-average-with-wide-band fallback in that case.
"""
import numpy as np
import pandas as pd

from app.config import FORECAST_MIN_HISTORY_DAYS

try:
    from prophet import Prophet
    PROPHET_AVAILABLE = True
except ImportError:
    PROPHET_AVAILABLE = False


def _daily_totals(readings: list[dict]) -> pd.DataFrame:
    # A brand-new site with zero ingested readings hits this with readings=[].
    # pd.DataFrame([]) has no columns at all, so df["ts"] below raised an
    # unhandled KeyError: 'ts' rather than falling through to the cold-start
    # fallback in forecast_demand() - found by running this against a
    # never-seen site rather than only against seeded history. Short-circuit
    # to an empty, correctly-shaped frame so len(daily) == 0 flows into
    # _flat_average_fallback() the same way a too-short (but non-empty)
    # history already does.
    if not readings:
        return pd.DataFrame(columns=["ds", "y"])
    df = pd.DataFrame(readings)
    df["ts"] = pd.to_datetime(df["ts"])
    df["date"] = df["ts"].dt.date
    daily = df.groupby("date")["kwh_produced"].sum().reset_index()
    daily.columns = ["ds", "y"]
    daily["ds"] = pd.to_datetime(daily["ds"])
    return daily.sort_values("ds").reset_index(drop=True)


def _flat_average_fallback(daily: pd.DataFrame, horizon_days: int = 7) -> dict:
    if len(daily) == 0:
        mean, std = 0.0, 0.0
    else:
        mean = float(daily["y"].mean())
        std = float(daily["y"].std()) if len(daily) > 1 else max(mean * 0.3, 1.0)
        if pd.isna(std) or std == 0:
            std = max(mean * 0.3, 1.0)

    last_date = daily["ds"].max() if len(daily) else pd.Timestamp.today().normalize()
    forecast = []
    for i in range(1, horizon_days + 1):
        forecast.append({
            "date": (last_date + pd.Timedelta(days=i)).date().isoformat(),
            "yhat": round(max(0.0, mean), 3),
            "yhat_lower": round(max(0.0, mean - 1.5 * std), 3),
            "yhat_upper": round(max(0.0, mean + 1.5 * std), 3),
        })
    return {
        "method": "flat_average_fallback",
        "reason": f"fewer than {FORECAST_MIN_HISTORY_DAYS} days of history; "
                  "a fitted seasonal model would be unstable and could return "
                  "negative kWh with a collapsed confidence interval",
        "history_days_used": len(daily),
        "forecast": forecast,
    }


def _prophet_forecast(daily: pd.DataFrame, horizon_days: int = 7) -> dict:
    model = Prophet(daily_seasonality=False, weekly_seasonality=True, yearly_seasonality=False)
    model.fit(daily.rename(columns={"ds": "ds", "y": "y"}))
    future = model.make_future_dataframe(periods=horizon_days)
    fc = model.predict(future)
    tail = fc.tail(horizon_days)
    forecast = [
        {
            "date": row["ds"].date().isoformat(),
            "yhat": round(max(0.0, row["yhat"]), 3),
            "yhat_lower": round(max(0.0, row["yhat_lower"]), 3),
            "yhat_upper": round(max(0.0, row["yhat_upper"]), 3),
        }
        for _, row in tail.iterrows()
    ]
    return {"method": "prophet", "history_days_used": len(daily), "forecast": forecast}


def _seasonal_naive_forecast(daily: pd.DataFrame, horizon_days: int = 7) -> dict:
    """
    Fallback used when Prophet isn't installed but there IS enough history:
    trend (simple linear fit) + day-of-week seasonal offsets, which is what
    Prophet is doing under the hood in spirit, without the dependency.
    """
    df = daily.copy()
    df["dow"] = df["ds"].dt.dayofweek
    x = np.arange(len(df))
    if len(df) >= 2 and df["y"].std() > 0:
        slope, intercept = np.polyfit(x, df["y"], 1)
    else:
        slope, intercept = 0.0, df["y"].mean() if len(df) else 0.0

    trend = intercept + slope * x
    residual = df["y"].values - trend
    dow_offset = pd.Series(residual, index=df["dow"]).groupby(level=0).mean()
    resid_std = float(np.std(residual)) if len(residual) > 1 else max(intercept * 0.2, 1.0)
    if resid_std == 0:
        resid_std = max(abs(intercept) * 0.2, 1.0)

    last_date = df["ds"].max()
    last_x = len(df) - 1
    forecast = []
    for i in range(1, horizon_days + 1):
        future_x = last_x + i
        future_date = last_date + pd.Timedelta(days=i)
        dow = future_date.dayofweek
        yhat = intercept + slope * future_x + dow_offset.get(dow, 0.0)
        forecast.append({
            "date": future_date.date().isoformat(),
            "yhat": round(max(0.0, yhat), 3),
            "yhat_lower": round(max(0.0, yhat - 1.5 * resid_std), 3),
            "yhat_upper": round(max(0.0, yhat + 1.5 * resid_std), 3),
        })
    return {"method": "seasonal_naive_fallback", "history_days_used": len(df), "forecast": forecast}


def forecast_demand(readings: list[dict], horizon_days: int = 7) -> dict:
    daily = _daily_totals(readings)
    if len(daily) < FORECAST_MIN_HISTORY_DAYS:
        return _flat_average_fallback(daily, horizon_days)
    if PROPHET_AVAILABLE:
        try:
            return _prophet_forecast(daily, horizon_days)
        except Exception as exc:  # Prophet can still fail on pathological input
            result = _seasonal_naive_forecast(daily, horizon_days)
            result["prophet_error"] = str(exc)
            return result
    return _seasonal_naive_forecast(daily, horizon_days)
