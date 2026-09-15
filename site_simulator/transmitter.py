"""
Transmitter: connects the simulation engine to the real TrustGrid ingestion
API (Node/Express + Zod validation, see api/src/routes/sites.routes.js).

Responsibilities (Phase 3 of the build spec):
  - Authenticate the same way a real gateway would: POST /api/auth/login,
    hold the bearer token, re-authenticate automatically on a 401.
  - Validate every value with engine.validate_reading before it is packaged,
    never send a NaN/infinite/out-of-range value.
  - POST to POST /api/sites/:siteId/readings and POST /api/sites/:siteId/payments,
    using the exact payload shapes the real Zod schemas require.
  - If the API is briefly unreachable, buffer the reading in a bounded,
    per-site deque (default max 500, oldest dropped first) and retry with
    exponential backoff (1s -> 30s cap), rather than dropping data, retrying
    in a tight loop, or crashing.
  - Cap the simulator's total outbound request rate (default 20 req/s across
    all sites) with a simple token-bucket, so a high time-acceleration
    setting cannot overwhelm the real API.

This module never touches the database directly - it is a pure HTTP client,
exactly like a real field gateway.
"""

import asyncio
import os
import time
from collections import deque
from dataclasses import dataclass, field

import httpx

from engine import validate_reading

API_BASE_URL = os.environ.get("SIMULATOR_API_BASE_URL", "http://localhost:4000")
API_EMAIL = os.environ.get("SIMULATOR_API_EMAIL", "operator@trustgrid.demo")
API_PASSWORD = os.environ.get("SIMULATOR_API_PASSWORD", "password123")

MAX_BUFFER_PER_SITE = int(os.environ.get("SIMULATOR_MAX_BUFFER", "500"))
MAX_REQUESTS_PER_SECOND = float(os.environ.get("SIMULATOR_MAX_RPS", "20"))
BACKOFF_START_SECONDS = 1.0
BACKOFF_CAP_SECONDS = 30.0


class TokenBucket:
    """A simple async token-bucket rate limiter shared across all sites."""

    def __init__(self, rate_per_second: float, burst: float = None):
        self.rate = rate_per_second
        self.capacity = burst if burst is not None else max(1.0, rate_per_second)
        self.tokens = self.capacity
        self.last_refill = time.monotonic()
        self._lock = asyncio.Lock()

    async def acquire(self):
        while True:
            async with self._lock:
                now = time.monotonic()
                elapsed = now - self.last_refill
                self.last_refill = now
                self.tokens = min(self.capacity, self.tokens + elapsed * self.rate)
                if self.tokens >= 1.0:
                    self.tokens -= 1.0
                    return
                deficit = 1.0 - self.tokens
                wait_s = deficit / self.rate
            await asyncio.sleep(wait_s)


@dataclass
class SiteBuffer:
    """Bounded, oldest-dropped-first buffer of undelivered items for one site."""
    items: deque = field(default_factory=lambda: deque(maxlen=MAX_BUFFER_PER_SITE))
    backoff_seconds: float = BACKOFF_START_SECONDS
    next_retry_at: float = 0.0
    dropped_count: int = 0

    def push(self, kind, payload):
        if len(self.items) >= MAX_BUFFER_PER_SITE:
            self.dropped_count += 1
        self.items.append((kind, payload))

    def bump_backoff(self):
        self.backoff_seconds = min(BACKOFF_CAP_SECONDS, self.backoff_seconds * 2)
        self.next_retry_at = time.monotonic() + self.backoff_seconds

    def reset_backoff(self):
        self.backoff_seconds = BACKOFF_START_SECONDS
        self.next_retry_at = 0.0


class Transmitter:
    def __init__(self, base_url: str = None, email: str = None, password: str = None,
                 max_rps: float = None, max_buffer: int = None):
        self.base_url = (base_url or API_BASE_URL).rstrip("/")
        self.email = email or API_EMAIL
        self.password = password or API_PASSWORD

        total_rps = max_rps or MAX_REQUESTS_PER_SECOND
        # Split the overall rate cap into two buckets rather than one shared
        # one. Under sustained load (many sites, short tick interval), fresh
        # per-tick sends can otherwise consume 100% of the shared budget and
        # starve the retry-drain loop indefinitely, so a buffer built up
        # during an outage would never fully drain even long after the API
        # recovers. Reserving a slice for drain guarantees the buffer always
        # makes forward progress, while the two together never exceed
        # total_rps.
        self.bucket = TokenBucket(total_rps * 0.75)
        self.drain_bucket = TokenBucket(max(1.0, total_rps * 0.25))
        self._max_buffer = max_buffer or MAX_BUFFER_PER_SITE

        self._token = None
        self._token_lock = asyncio.Lock()
        # trust_env=False: never pick up host-level HTTP_PROXY/SOCKS env vars.
        # The simulator always talks directly to SIMULATOR_API_BASE_URL,
        # whether that's the docker-compose network or a real EC2 host.
        self._client = httpx.AsyncClient(base_url=self.base_url, timeout=10.0, trust_env=False)

        self.buffers: dict[str, SiteBuffer] = {}
        self.last_sent: dict[str, dict] = {}
        self.last_error: str | None = None
        self._drain_task = None
        self._stopping = False

    # -- lifecycle ---------------------------------------------------------

    async def start(self):
        self._stopping = False
        await self._ensure_token()
        if not self._drain_task or self._drain_task.done():
            self._drain_task = asyncio.create_task(self._drain_loop())

    async def stop(self):
        self._stopping = True
        if self._drain_task:
            self._drain_task.cancel()
        await self._client.aclose()

    # -- auth ----------------------------------------------------------

    async def _ensure_token(self):
        async with self._token_lock:
            if self._token:
                return self._token
            resp = await self._client.post(
                "/api/auth/login", json={"email": self.email, "password": self.password}
            )
            resp.raise_for_status()
            self._token = resp.json()["token"]
            return self._token

    async def _headers(self):
        token = await self._ensure_token()
        return {"Authorization": f"Bearer {token}"}

    def _buffer_for(self, site_id: str) -> SiteBuffer:
        if site_id not in self.buffers:
            self.buffers[site_id] = SiteBuffer(items=deque(maxlen=self._max_buffer))
        return self.buffers[site_id]

    # -- public send API -----------------------------------------------

    async def send_reading(self, site_id, meter_id, timestamp_iso, kwh_produced, kwh_consumed, tamper_flag=False):
        """
        Validates and sends one reading. On failure, buffers it for the
        background drain loop rather than raising to the caller, so one
        network hiccup never stalls the simulation tick.
        """
        kwh_produced = validate_reading(kwh_produced, min_value=0)
        kwh_consumed = validate_reading(kwh_consumed, min_value=0)

        payload = {
            "readings": [
                {
                    "meterId": meter_id,
                    "timestamp": timestamp_iso,
                    "kwhProduced": round(kwh_produced, 4),
                    "kwhConsumed": round(kwh_consumed, 4),
                    "tamperFlag": bool(tamper_flag),
                }
            ]
        }
        ok = await self._try_send(f"/api/sites/{site_id}/readings", payload)
        if ok:
            self.last_sent[site_id] = {
                "type": "reading",
                "kwhProduced": payload["readings"][0]["kwhProduced"],
                "kwhConsumed": payload["readings"][0]["kwhConsumed"],
                "tamperFlag": tamper_flag,
                "ts": timestamp_iso,
            }
        else:
            self._buffer_for(site_id).push("reading", payload)
        return ok

    async def send_payment(self, site_id, customer_id, amount, channel, agent_id=None, status="completed"):
        amount = validate_reading(amount, min_value=0.01)
        payload = {
            "customerId": customer_id,
            "amount": round(amount, 2),
            "channel": channel,
            "agentId": agent_id,
            "status": status,
        }
        ok = await self._try_send(f"/api/sites/{site_id}/payments", payload)
        if ok:
            self.last_sent[site_id] = {**self.last_sent.get(site_id, {}), "last_payment": payload}
        else:
            self._buffer_for(site_id).push("payment", payload)
        return ok

    # -- transport -------------------------------------------------------

    async def _try_send(self, path, payload, retry_auth=True, bucket=None):
        await (bucket or self.bucket).acquire()
        try:
            headers = await self._headers()
            resp = await self._client.post(path, json=payload, headers=headers)
            if resp.status_code == 401 and retry_auth:
                self._token = None
                return await self._try_send(path, payload, retry_auth=False, bucket=bucket)
            if resp.status_code >= 400:
                self.last_error = f"{path} -> {resp.status_code}: {resp.text[:200]}"
                return False
            self.last_error = None
            return True
        except (httpx.TransportError, httpx.TimeoutException) as exc:
            self.last_error = f"{path} -> {type(exc).__name__}: {exc}"
            return False

    async def _drain_loop(self):
        """Background task: retries buffered items per site with exponential
        backoff, using a rate budget reserved separately from live sends
        (self.drain_bucket) so a steady stream of new readings can never
        fully starve the buffer's ability to catch up once the API recovers.
        Runs continuously; cheap no-op when buffers are empty."""
        while not self._stopping:
            now = time.monotonic()
            for site_id, buf in list(self.buffers.items()):
                # Drain up to a handful of items per site per sweep (not just
                # one), so a buffer that built up over a real outage - not
                # just a brief blip - actually catches back up to zero
                # instead of trickling down one item every 0.25s.
                for _ in range(10):
                    if not buf.items:
                        break
                    if time.monotonic() < buf.next_retry_at:
                        break
                    kind, payload = buf.items[0]
                    path = (
                        f"/api/sites/{site_id}/readings" if kind == "reading" else f"/api/sites/{site_id}/payments"
                    )
                    ok = await self._try_send(path, payload, bucket=self.drain_bucket)
                    if ok:
                        buf.items.popleft()
                        buf.reset_backoff()
                    else:
                        buf.bump_backoff()
                        # Only this site backs off - one site's failure must
                        # never stall draining for every other site.
                        break
            await asyncio.sleep(0.25)

    # -- status ------------------------------------------------------------

    def status(self):
        return {
            "base_url": self.base_url,
            "authenticated": self._token is not None,
            "last_error": self.last_error,
            "buffers": {
                site_id: {"depth": len(buf.items), "backoff_seconds": buf.backoff_seconds, "dropped": buf.dropped_count}
                for site_id, buf in self.buffers.items()
            },
            "last_sent": self.last_sent,
        }
