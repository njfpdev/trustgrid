"""
Live control server for the Site Simulator (Phase 2).

This is the part a human operator clicks during a demo: start/stop the
simulation, inject a tamper event or a payment on demand for a specific
site, change the time-acceleration speed, darken a site's sky, and read
live status (last values sent per site, retry-buffer depth per site).

Security note (per the build spec): this server can inject data into the
real TrustGrid system. It binds to 127.0.0.1 by default (see __main__ at the
bottom / the Docker entrypoint). Every write endpoint (start, stop, inject-*,
set-*) requires header `X-Simulator-Secret` to match SIMULATOR_CONTROL_SECRET
whenever that env var is set — a conference venue WiFi is not a trusted
network, so this should always be set before exposing the port beyond
localhost/the docker-compose network.
"""

import os
from typing import List, Optional

from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import RedirectResponse
from pydantic import BaseModel

from simulator import SimulatorState

CONTROL_SECRET = os.environ.get("SIMULATOR_CONTROL_SECRET", "")
CONTROL_UI_DIR = os.path.join(os.path.dirname(__file__), "control_ui")

app = FastAPI(title="TrustGrid Site Simulator — Control API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

state = SimulatorState()


def require_secret(x_simulator_secret: Optional[str] = Header(default=None)):
    """Dependency for every write endpoint. No-op if no secret is configured
    (default local-only setup); enforced once SIMULATOR_CONTROL_SECRET is set."""
    if CONTROL_SECRET and x_simulator_secret != CONTROL_SECRET:
        raise HTTPException(status_code=401, detail="Missing or invalid X-Simulator-Secret header")


# ---------------------------------------------------------------------------
# Request bodies
# ---------------------------------------------------------------------------


class StartRequest(BaseModel):
    site_ids: Optional[List[str]] = None


class StopRequest(BaseModel):
    site_ids: Optional[List[str]] = None


class InjectTamperRequest(BaseModel):
    site_id: str


class InjectPaymentRequest(BaseModel):
    site_id: str
    amount: float
    channel: str = "agent_cash"


class SetSpeedRequest(BaseModel):
    factor: float


class SetWeatherRequest(BaseModel):
    site_id: str
    cloud_factor: float


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------


@app.post("/simulate/start")
async def simulate_start(
    body: StartRequest, _secret: Optional[str] = Header(default=None, alias="X-Simulator-Secret")
):
    require_secret(_secret)
    await state.start(site_ids=body.site_ids)
    return {"ok": True, "running": state.running}


@app.post("/simulate/stop")
async def simulate_stop(
    body: StopRequest = StopRequest(),
    _secret: Optional[str] = Header(default=None, alias="X-Simulator-Secret"),
):
    """Stops the given site_ids, or every site if none are given - this is
    what the per-site power toggle in the control UI calls to turn a single
    site off without disturbing the rest of the running portfolio."""
    require_secret(_secret)
    await state.stop(site_ids=body.site_ids)
    return {"ok": True, "running": state.running}


@app.post("/simulate/inject-tamper")
async def simulate_inject_tamper(
    body: InjectTamperRequest, _secret: Optional[str] = Header(default=None, alias="X-Simulator-Secret")
):
    require_secret(_secret)
    ok = state.inject_tamper(body.site_id)
    if not ok:
        raise HTTPException(status_code=404, detail=f"Unknown site_id {body.site_id}")
    return {"ok": True, "site_id": body.site_id}


@app.post("/simulate/inject-payment")
async def simulate_inject_payment(
    body: InjectPaymentRequest, _secret: Optional[str] = Header(default=None, alias="X-Simulator-Secret")
):
    require_secret(_secret)
    ok = await state.inject_payment(body.site_id, amount=body.amount, channel=body.channel)
    if not ok:
        raise HTTPException(status_code=502, detail="Payment could not be sent (buffered for retry)")
    return {"ok": True}


@app.post("/simulate/set-speed")
async def simulate_set_speed(
    body: SetSpeedRequest, _secret: Optional[str] = Header(default=None, alias="X-Simulator-Secret")
):
    require_secret(_secret)
    factor = state.set_speed(body.factor)
    return {"ok": True, "acceleration": factor}


@app.post("/simulate/set-weather")
async def simulate_set_weather(
    body: SetWeatherRequest, _secret: Optional[str] = Header(default=None, alias="X-Simulator-Secret")
):
    require_secret(_secret)
    ok = state.set_weather(body.site_id, body.cloud_factor)
    if not ok:
        raise HTTPException(status_code=404, detail=f"Unknown site_id {body.site_id}")
    return {"ok": True, "site_id": body.site_id, "cloud_factor": body.cloud_factor}


@app.get("/simulate/status")
async def simulate_status():
    return state.status()


@app.get("/")
async def root():
    return RedirectResponse(url="/ui/")


if os.path.isdir(CONTROL_UI_DIR):
    app.mount("/ui", StaticFiles(directory=CONTROL_UI_DIR, html=True), name="control_ui")
