"""
Not a pytest unit test - a standalone end-to-end smoke script run manually
during development. Spins up a tiny fake ingestion API (mimicking the real
Zod-validated endpoints) in-process, points the real Transmitter +
SimulatorState at it, runs for a few seconds, and prints what arrived - a
fast sanity check of the whole Phase 2/3/4 wiring before deploying against
the real Node API.

Run: python3 tests/smoke_e2e.py
"""
import asyncio
import os
import sys
import threading
import time

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import uvicorn
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

received = {"readings": 0, "payments": 0, "fail_until": 0}

fake_api = FastAPI()


@fake_api.post("/api/auth/login")
async def login(req: Request):
    return {"token": "fake-token-for-smoke-test", "role": "operator"}


@fake_api.post("/api/sites/{site_id}/readings")
async def readings(site_id: str, req: Request):
    if time.time() < received["fail_until"]:
        return JSONResponse({"error": "simulated downtime"}, status_code=503)
    body = await req.json()
    received["readings"] += len(body["readings"])
    return {"inserted": len(body["readings"])}


@fake_api.post("/api/sites/{site_id}/payments")
async def payments(site_id: str, req: Request):
    if time.time() < received["fail_until"]:
        return JSONResponse({"error": "simulated downtime"}, status_code=503)
    received["payments"] += 1
    return {"payment_id": "fake"}


def run_fake_api():
    uvicorn.run(fake_api, host="127.0.0.1", port=8999, log_level="warning")


async def main():
    thread = threading.Thread(target=run_fake_api, daemon=True)
    thread.start()
    time.sleep(1.0)

    os.environ["SIMULATOR_API_BASE_URL"] = "http://127.0.0.1:8999"
    os.environ["SIMULATOR_TICK_SECONDS"] = "0.3"

    from simulator import SimulatorState

    state = SimulatorState()
    print(f"Loaded {len(state.sites)} sites from sites.yaml")

    await state.start()
    print("Simulation running for 4 seconds...")
    await asyncio.sleep(4)

    status = state.status()
    print(f"\nAfter 4s: readings received by fake API = {received['readings']}, "
          f"payments received = {received['payments']}")
    print(f"transmitter last_error = {status['transmitter']['last_error']}")

    # Trigger a tamper event on one site and confirm it shows up.
    site_id = list(state.sites.keys())[0]
    state.inject_tamper(site_id)
    await asyncio.sleep(1.0)
    after_tamper_status = state.status()
    print(f"\nAfter manual tamper injection on {site_id[:8]}: "
          f"tamper_count = {after_tamper_status['sites'][site_id]['tamper_count']}")

    # Simulate an outage: fake API returns 503 for 3 seconds, buffer should grow.
    received["fail_until"] = time.time() + 3
    print("\nSimulating a 3s API outage...")
    await asyncio.sleep(2)
    mid_status = state.status()
    depths = {sid: s["buffer_depth"] for sid, s in mid_status["sites"].items()}
    print(f"Buffer depths during outage: {depths}")

    print("\nWaiting for recovery + drain (up to the 30s backoff cap can apply here)...")
    for i in range(20):
        await asyncio.sleep(2)
        s = state.status()
        depths_now = {sid[:8]: v["buffer_depth"] for sid, v in s["sites"].items()}
        total = sum(depths_now.values())
        print(f"  t+{(i+1)*2:.0f}s  total_buffered={total}  depths={depths_now}")
        if total == 0:
            print("  All buffers drained to zero.")
            break
    final_status = state.status()
    depths_after = {sid: s["buffer_depth"] for sid, s in final_status["sites"].items()}
    print(f"Buffer depths after recovery: {depths_after}")
    print(f"Total readings received: {received['readings']}, total payments: {received['payments']}")

    await state.stop()
    print("\nSmoke test complete.")


if __name__ == "__main__":
    asyncio.run(main())
