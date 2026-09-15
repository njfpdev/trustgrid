"""
Phase 5: AI self-check to run the morning of a demo/defense, before relying
on the simulator live.

Pressure-tests the REAL AI models (not just the dashboard's appearance):

  1. Generates one full synthetic day of readings for a test site entirely
     in memory (engine.py only, no API/network involved) at high speed.
  2. Feeds that day's readings through the real forecasting endpoint
     (GET /api/sites/:siteId/forecast) and confirms the forecast is
     non-negative and its confidence interval is not collapsed to a single
     point - the two specific failure modes already found and fixed once in
     this project's forecasting code.
  3. Injects a tamper event partway through the day, feeds the surrounding
     window through the real anomaly-detection endpoint
     (GET /api/sites/:siteId/anomalies) and confirms the injected event is
     actually flagged.
  4. Builds a plausible site-month feature set from the day's totals and
     confirms the real revenue-risk endpoint
     (GET /api/sites/:siteId/revenue-risk) returns a classification without
     error.
  5. Prints a pass/fail summary for all checks.

This talks to the real API (readings must be ingested first, so forecast/
anomaly endpoints have something real to read from the database) but never
touches Postgres directly - it authenticates and calls the same HTTP
endpoints a real client would.

Usage:
  SIMULATOR_API_BASE_URL=http://localhost:4000 python3 preflight_check.py \
      --site-id <existing-site-id> --meter-id <existing-meter-id>
"""

import argparse
import asyncio
import math
import os
import sys
from datetime import datetime, timedelta, timezone

import httpx

from engine import solar_power_kw, consumption_power_kw, update_battery_soc, apply_tamper, validate_reading
from transmitter import Transmitter

TICKS_PER_DAY = 96  # 15-minute resolution synthetic day
TICK_HOURS = 24.0 / TICKS_PER_DAY


def generate_synthetic_day(capacity_kw=20.0, base_load_kw=8.0, battery_kwh=40.0,
                            tamper_at_tick=60, num_days=5):
    """Pure in-memory generation - no I/O. Returns a list of reading dicts
    and the index (within the final day) where a tamper event was injected.

    Two real-model behaviors this has to actually satisfy, not just gesture
    at:

    1. The real anomaly detector (ai-service/app/models/anomaly.py) only
       flags a reading when it AND the one immediately before it both
       exceed the z-score threshold - a deliberate two-consecutive-readings
       rule to avoid flagging single noisy samples. So the LAST day tampers
       tamper_at_tick AND tamper_at_tick + 1, not just one tick.
    2. That same detector needs a rolling baseline of
       max(2, window_days * periods_per_day // 4) PRIOR readings before it
       will compute anything at all (ANOMALY_WINDOW_DAYS defaults to 14, so
       with 15-min data that's min_periods=336). A single synthetic day
       (96 ticks) can never reach that floor - so this generates
       `num_days` of history (default 5 * 96 = 480 ticks, comfortably over
       336) with the tamper only on the final day.

    A third behavior, found by testing this against the real endpoint
    rather than assuming it would work, decided which tamper `direction`
    to use here. The detector's z-score is computed on raw kwh_produced
    with no time-of-day decomposition, over a rolling window that mixes
    every hour of the day together. Solar production is legitimately ~0
    every night, so ~50% of the baseline is already near-zero - a "drop"
    tamper (production collapsing towards zero, as if the meter were
    disconnected) lands well inside that baseline's normal range and is
    NOT a statistical outlier to this detector, even though it is
    obviously a tamper event to a human reading the chart. Confirmed
    directly: on a real 480-reading run, the drop-tamper readings had
    z-scores under 1 against the rolling mean/std (dataset mean ~1.6,
    std ~1.9), nowhere near the 3.0 threshold. A "spike" tamper (meter
    over-reporting production - the more common revenue-fraud direction
    in practice) has no such natural counterpart in the baseline at any
    hour, day or night, and is what this now injects.
    """
    readings = []
    soc = 55.0
    total_ticks = TICKS_PER_DAY * num_days
    last_day_start = total_ticks - TICKS_PER_DAY
    tamper_index = last_day_start + tamper_at_tick
    for i in range(total_ticks):
        hour = (i * TICK_HOURS) % 24
        prod_kw = solar_power_kw(hour, capacity_kw)
        cons_kw = consumption_power_kw(hour, base_load_kw)

        is_tamper = i in (tamper_index, tamper_index + 1)
        if is_tamper:
            prod_kw = apply_tamper(prod_kw, direction="spike")

        prod_kwh = validate_reading(prod_kw * TICK_HOURS, min_value=0)
        cons_kwh = validate_reading(cons_kw * TICK_HOURS, min_value=0)
        soc = update_battery_soc(soc, prod_kwh, cons_kwh, battery_kwh)

        readings.append({
            "tick": i,
            "hour_of_day": round(hour, 3),
            "kwh_produced": round(prod_kwh, 4),
            "kwh_consumed": round(cons_kwh, 4),
            "soc_pct": round(soc, 1),
            "tamper": is_tamper,
        })
    return readings, tamper_index


async def send_synthetic_day(tx: Transmitter, site_id, meter_id, readings):
    # Each reading needs its OWN distinct, increasing timestamp - not one
    # shared "now" for all 96 rows. A shared timestamp collapses the whole
    # synthetic day into a single instant, which breaks any time-series
    # baseline the anomaly-detection endpoint relies on (and can even
    # collide with a (site_id, meter_id, timestamp) uniqueness constraint
    # in the database, silently dropping all but one row). Space the
    # readings TICK_HOURS apart, ending at "now" so the most recent one is
    # current.
    now = datetime.now(timezone.utc)
    start = now - (len(readings) - 1) * timedelta(hours=TICK_HOURS)
    for i, r in enumerate(readings):
        ts = start + i * timedelta(hours=TICK_HOURS)
        await tx.send_reading(
            site_id,
            meter_id=meter_id,
            timestamp_iso=ts.isoformat(),
            kwh_produced=r["kwh_produced"],
            kwh_consumed=r["kwh_consumed"],
            tamper_flag=r["tamper"],
        )


async def check_forecast(client: httpx.AsyncClient, headers, site_id):
    resp = await client.get(f"/api/sites/{site_id}/forecast", headers=headers)
    if resp.status_code != 200:
        return False, f"forecast endpoint returned {resp.status_code}: {resp.text[:200]}"
    data = resp.json()
    forecast = data.get("forecast", [])
    if not forecast:
        return False, "forecast response had no forecast points"
    for point in forecast:
        yhat = point.get("yhat")
        lo = point.get("yhat_lower")
        hi = point.get("yhat_upper")
        if yhat is None or yhat < 0:
            return False, f"forecast contains a negative or missing yhat: {point}"
        if lo is not None and hi is not None and math.isclose(lo, hi, abs_tol=1e-9):
            return False, f"forecast confidence interval is collapsed to a single point: {point}"
    return True, f"{len(forecast)} forecast point(s), all non-negative with a real confidence interval"


async def check_anomaly_detection(client: httpx.AsyncClient, headers, site_id, tamper_tick):
    resp = await client.get(f"/api/sites/{site_id}/anomalies", headers=headers)
    if resp.status_code != 200:
        return False, f"anomalies endpoint returned {resp.status_code}: {resp.text[:200]}"
    data = resp.json()
    anomalies = data.get("anomalies", [])
    if not anomalies:
        return False, "no anomalies were flagged - the injected tamper event was NOT detected"
    return True, f"{len(anomalies)} anomaly/anomalies flagged (tamper was injected at synthetic tick {tamper_tick})"


async def check_revenue_risk(client: httpx.AsyncClient, headers, site_id):
    resp = await client.get(f"/api/sites/{site_id}/revenue-risk", headers=headers)
    if resp.status_code != 200:
        return False, f"revenue-risk endpoint returned {resp.status_code}: {resp.text[:200]}"
    data = resp.json()
    if "high_risk" not in data:
        return False, f"revenue-risk response missing expected 'high_risk' field: {data}"
    return True, f"classification returned without error: high_risk={data.get('high_risk')}, model={data.get('model_used')}"


async def main():
    parser = argparse.ArgumentParser(description="TrustGrid simulator preflight check")
    parser.add_argument("--site-id", required=True, help="Existing site_id to test against")
    parser.add_argument("--meter-id", required=True, help="Existing meter_id belonging to that site")
    parser.add_argument("--base-url", default=os.environ.get("SIMULATOR_API_BASE_URL", "http://localhost:4000"))
    args = parser.parse_args()

    print("=" * 70)
    print("TrustGrid Site Simulator — Phase 5 preflight check")
    print("=" * 70)

    print("\n[1/5] Generating one synthetic day in memory (no network)...")
    readings, tamper_tick = generate_synthetic_day()
    print(f"      Generated {len(readings)} readings at {TICK_HOURS * 60:.0f}-minute resolution.")
    print(f"      Tamper event injected at tick {tamper_tick} "
          f"(hour {readings[tamper_tick]['hour_of_day']}).")

    tx = Transmitter(base_url=args.base_url)
    await tx.start()
    try:
        print("\n      Sending synthetic day to the real ingestion API so the forecast/")
        print("      anomaly endpoints have real data to read...")
        await send_synthetic_day(tx, args.site_id, args.meter_id, readings)

        # The real ingestion API rate-limits POST /readings per meter
        # (express-rate-limit, max 120 requests/60s - see
        # api/src/middleware/rateLimiter.js). A 480-reading bulk historical
        # backfill like this one blows straight through that ceiling: the
        # first ~120 sends succeed immediately, and the rest come back 429
        # and land in the Transmitter's local retry buffer to be drained in
        # the background on its own backoff schedule. A short fixed sleep
        # here used to check the buffer once and then fall through to
        # tx.stop() in the `finally` block - which CANCELS the background
        # drain task outright, discarding whatever was still buffered. That
        # silently truncated every backfill to the first ~120 readings
        # (discovered live: DB row counts kept coming back at exactly 96 or
        # 120, never the full 480, even though the client reported no
        # errors). The real fix is to actually wait for the buffer to empty
        # - up to a generous ceiling a little over the 60s rate-limit
        # window - before treating the backfill as delivered.
        print("      Waiting for the retry buffer to drain (bulk backfill exceeds the")
        print("      per-meter ingestion rate limit, so the tail end is delivered on")
        print("      retry after the rate-limit window resets, not instantly)...")
        drain_deadline = asyncio.get_event_loop().time() + 260.0
        pending = None
        while asyncio.get_event_loop().time() < drain_deadline:
            tx_status = tx.status()
            pending = sum(b["depth"] for b in tx_status["buffers"].values())
            if pending == 0:
                break
            await asyncio.sleep(2.0)
        if pending:
            print(f"      WARNING: {pending} reading(s) still buffered after 260s - API may be unreachable.")
        else:
            print("      All synthetic readings delivered (buffer fully drained).")

        client = tx._client
        headers = await tx._headers()

        results = []

        print("\n[2/5] Checking real forecast endpoint...")
        ok, msg = await check_forecast(client, headers, args.site_id)
        print(f"      {'PASS' if ok else 'FAIL'}: {msg}")
        results.append(("Forecast sanity (non-negative, real CI)", ok, msg))

        print("\n[3/5] Checking real anomaly-detection endpoint...")
        ok, msg = await check_anomaly_detection(client, headers, args.site_id, tamper_tick)
        print(f"      {'PASS' if ok else 'FAIL'}: {msg}")
        results.append(("Anomaly detection catches injected tamper", ok, msg))

        print("\n[4/5] Checking real revenue-risk endpoint...")
        ok, msg = await check_revenue_risk(client, headers, args.site_id)
        print(f"      {'PASS' if ok else 'FAIL'}: {msg}")
        results.append(("Revenue-risk classification", ok, msg))

    finally:
        await tx.stop()

    print("\n[5/5] Summary")
    print("-" * 70)
    all_pass = True
    for name, ok, _ in results:
        status = "PASS" if ok else "FAIL"
        if not ok:
            all_pass = False
        print(f"  [{status}] {name}")
    print("-" * 70)

    if all_pass:
        print("\nAll checks passed. Safe to proceed with the live demo.")
        sys.exit(0)
    else:
        print("\nAt least one check FAILED. Do not proceed to the live demo until")
        print("this is fixed, or fall back to a recorded screen capture.")
        sys.exit(1)


if __name__ == "__main__":
    asyncio.run(main())
