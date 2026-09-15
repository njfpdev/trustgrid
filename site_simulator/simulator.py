"""
Multi-site simulation orchestrator (Phase 4).

Loads site_simulator/sites.yaml (a small portfolio: differing capacity, base
load, battery size — not identical clones), and runs one independent asyncio
task per site so a slow network call for one site can never stall another
site's tick (guard rail #4 in the build spec).

Each site's task:
  1. Advances that site's own simulated clock by tick_seconds * time
     acceleration.
  2. Computes solar and consumption POWER (kW) for the current simulated
     hour of day via engine.py.
  3. Converts to ENERGY (kWh) by multiplying by the tick duration in hours -
     never sends a raw power value labelled as energy.
  4. Updates battery state of charge.
  5. Occasionally fires a payment event, at a per-site configurable average
     rate.
  6. Rarely (or when manually triggered) applies a tamper deviation.
  7. Sends the reading (and any payment) through transmitter.py.

All control operations (start/stop/inject/set-speed/set-weather/status) are
plain async methods on SimulatorState, called directly by control_api.py.
"""

import asyncio
import os
import random
import time
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone

import yaml

from engine import (
    solar_power_kw,
    consumption_power_kw,
    update_battery_soc,
    apply_tamper,
)
from transmitter import Transmitter

SITES_CONFIG_PATH = os.environ.get(
    "SIMULATOR_SITES_CONFIG", os.path.join(os.path.dirname(__file__), "sites.yaml")
)
TICK_REAL_SECONDS = float(os.environ.get("SIMULATOR_TICK_SECONDS", "3"))
DEFAULT_ACCELERATION = float(os.environ.get("SIMULATOR_DEFAULT_ACCELERATION", "10"))
DEFAULT_START_HOUR = float(os.environ.get("SIMULATOR_START_HOUR", "6"))


@dataclass
class SiteRuntime:
    config: dict
    sim_seconds: float
    soc: float = 60.0
    cloud_factor: float = 1.0
    force_tamper: bool = False
    payment_customers: list = field(default_factory=list)
    next_payment_at_sim_seconds: float = 0.0
    last_reading: dict = None
    tamper_count: int = 0
    active: bool = False


class SimulatorState:
    def __init__(self, config_path: str = None, transmitter: Transmitter = None):
        self.config_path = config_path or SITES_CONFIG_PATH
        self.transmitter = transmitter or Transmitter()
        self.acceleration = DEFAULT_ACCELERATION
        self.running = False
        self.sites: dict[str, SiteRuntime] = {}
        self._tasks: dict[str, asyncio.Task] = {}
        self._started_at = None
        self._load_config()

    # -- config ----------------------------------------------------------

    def _load_config(self):
        with open(self.config_path, "r") as f:
            raw = yaml.safe_load(f) or {}
        self.acceleration = raw.get("time_acceleration", DEFAULT_ACCELERATION)
        self.sites = {}
        for site_cfg in raw.get("sites", []):
            site_id = site_cfg["site_id"]
            start_seconds = DEFAULT_START_HOUR * 3600
            customers = site_cfg.get("customer_pool") or [
                f"CUST-{site_id[:6]}-{i}" for i in range(1, 9)
            ]
            self.sites[site_id] = SiteRuntime(
                config=site_cfg,
                sim_seconds=start_seconds,
                soc=float(site_cfg.get("initial_soc_pct", 60)),
                payment_customers=customers,
                next_payment_at_sim_seconds=start_seconds
                + random.uniform(*self._payment_interval_range_seconds(site_cfg)),
            )

    def _payment_interval_range_seconds(self, site_cfg):
        avg_min = site_cfg.get("payment_avg_interval_min", 25)
        lo = max(1, avg_min * 0.6) * 60
        hi = avg_min * 1.6 * 60
        return (lo, hi)

    # -- lifecycle ---------------------------------------------------------

    async def start(self, site_ids=None):
        """Starts the given sites (or all sites if site_ids is None). Safe to
        call again while other sites are already running - only starts
        tasks that aren't already active, so this doubles as the per-site
        "turn on" action from the control UI."""
        await self.transmitter.start()
        self.running = True
        self._started_at = time.monotonic()
        targets = site_ids or list(self.sites.keys())
        for site_id in targets:
            if site_id not in self.sites:
                continue
            site = self.sites[site_id]
            site.active = True
            if site_id in self._tasks and not self._tasks[site_id].done():
                continue
            self._tasks[site_id] = asyncio.create_task(self._run_site(site_id))

    async def stop(self, site_ids=None):
        """Stops the given sites (or all sites if site_ids is None) without
        disturbing any other site that's still running - this is what
        powers the individual per-site on/off toggle in the control UI."""
        targets = site_ids or list(self.sites.keys())
        for site_id in targets:
            if site_id not in self.sites:
                continue
            self.sites[site_id].active = False
            task = self._tasks.pop(site_id, None)
            if task:
                task.cancel()
        self.running = any(s.active for s in self.sites.values())

    # -- control actions --------------------------------------------------

    def inject_tamper(self, site_id):
        if site_id in self.sites:
            self.sites[site_id].force_tamper = True
            return True
        return False

    async def inject_payment(self, site_id, amount, channel, agent_id=None):
        if site_id not in self.sites:
            return False
        site = self.sites[site_id]
        customer_id = random.choice(site.payment_customers)
        return await self.transmitter.send_payment(
            site_id, customer_id=customer_id, amount=amount, channel=channel, agent_id=agent_id
        )

    def set_speed(self, factor):
        self.acceleration = max(0.1, float(factor))
        return self.acceleration

    def set_weather(self, site_id, cloud_factor):
        if site_id in self.sites:
            self.sites[site_id].cloud_factor = max(0.0, min(1.0, float(cloud_factor)))
            return True
        return False

    # -- per-site loop -------------------------------------------------

    async def _run_site(self, site_id):
        site = self.sites[site_id]
        cfg = site.config
        meter_id = cfg["meter_id"]
        capacity_kw = float(cfg.get("capacity_kw", 5))
        base_load_kw = float(cfg.get("base_load_kw", 2))
        battery_kwh = float(cfg.get("battery_capacity_kwh", 10))
        min_reserve = float(cfg.get("min_reserve_pct", 20))
        tamper_probability = float(cfg.get("tamper_probability", 1 / 500))

        try:
            while site.active:
                tick_start = time.monotonic()

                sim_seconds_elapsed = TICK_REAL_SECONDS * self.acceleration * 60
                site.sim_seconds += sim_seconds_elapsed
                hour_of_day = (site.sim_seconds % 86400) / 3600.0
                tick_hours = sim_seconds_elapsed / 3600.0

                is_tamper = site.force_tamper or (random.random() < tamper_probability)

                prod_kw = solar_power_kw(hour_of_day, capacity_kw, cloud_factor=site.cloud_factor)
                cons_kw = consumption_power_kw(hour_of_day, base_load_kw)

                if is_tamper:
                    direction = random.choice(["drop", "spike"])
                    if random.random() < 0.5:
                        prod_kw = apply_tamper(prod_kw, direction=direction)
                    else:
                        cons_kw = apply_tamper(cons_kw, direction=direction)
                    site.force_tamper = False
                    site.tamper_count += 1

                prod_kwh = prod_kw * tick_hours
                cons_kwh = cons_kw * tick_hours

                site.soc = update_battery_soc(
                    site.soc, prod_kwh, cons_kwh, battery_kwh, min_reserve_pct=min_reserve
                )

                sim_dt = datetime.now(timezone.utc)
                timestamp_iso = sim_dt.isoformat()

                await self.transmitter.send_reading(
                    site_id,
                    meter_id=meter_id,
                    timestamp_iso=timestamp_iso,
                    kwh_produced=prod_kwh,
                    kwh_consumed=cons_kwh,
                    tamper_flag=is_tamper,
                )
                site.last_reading = {
                    "hour_of_day": round(hour_of_day, 2),
                    "kwh_produced": round(prod_kwh, 4),
                    "kwh_consumed": round(cons_kwh, 4),
                    "soc_pct": round(site.soc, 1),
                    "tamper": is_tamper,
                    "ts": timestamp_iso,
                }

                if site.sim_seconds >= site.next_payment_at_sim_seconds:
                    customer_id = random.choice(site.payment_customers)
                    channel = random.choices(
                        ["bank_transfer", "ussd", "agent_cash"], weights=[0.35, 0.35, 0.3]
                    )[0]
                    avg_amount = float(cfg.get("payment_avg_amount", 1500))
                    amount = max(50.0, random.gauss(avg_amount, avg_amount * 0.35))
                    await self.transmitter.send_payment(
                        site_id, customer_id=customer_id, amount=amount, channel=channel
                    )
                    site.next_payment_at_sim_seconds = site.sim_seconds + random.uniform(
                        *self._payment_interval_range_seconds(cfg)
                    )

                elapsed = time.monotonic() - tick_start
                await asyncio.sleep(max(0.0, TICK_REAL_SECONDS - elapsed))
        except asyncio.CancelledError:
            return

    # -- status ------------------------------------------------------------

    def status(self):
        tx_status = self.transmitter.status()
        return {
            "running": self.running,
            "acceleration": self.acceleration,
            "tick_seconds": TICK_REAL_SECONDS,
            "transmitter": tx_status,
            "sites": {
                site_id: {
                    "name": s.config.get("name"),
                    "capacity_kw": s.config.get("capacity_kw"),
                    "base_load_kw": s.config.get("base_load_kw"),
                    "battery_capacity_kwh": s.config.get("battery_capacity_kwh"),
                    "soc_pct": round(s.soc, 1),
                    "cloud_factor": s.cloud_factor,
                    "sim_hour_of_day": round((s.sim_seconds % 86400) / 3600.0, 2),
                    "sim_day": int(s.sim_seconds // 86400) + 1,
                    "tamper_count": s.tamper_count,
                    "last_reading": s.last_reading,
                    "buffer_depth": tx_status["buffers"].get(site_id, {}).get("depth", 0),
                    "active": s.active,
                }
                for site_id, s in self.sites.items()
            },
        }
