"""
Core simulation math for the TrustGrid Live Mini-Grid Site Simulator.

This module is intentionally free of any networking or async code so it can
be unit tested in isolation. Every function here is pure (no I/O, no shared
state) other than random noise, which is seeded via the module-level `random`
instance so tests can be deterministic when needed.

Guard rails encoded here (see TrustGrid_Site_Simulator_Prompt.md section 0.1):
  1. Power vs energy: this module only ever computes POWER (kW). Callers are
     responsible for multiplying by tick-duration-in-hours to get ENERGY
     (kWh) at the point of transmission — see transmitter.py.
  2. Every value that could reach the API is passed through validate_reading,
     which raises rather than silently clamping-and-continuing, so bad values
     are caught at the source instead of becoming a corrupt JSON payload.
"""

import math
import random

# ---------------------------------------------------------------------------
# Solar production
# ---------------------------------------------------------------------------


def solar_power_kw(hour_of_day, capacity_kw, cloud_factor=1.0, noise_std=0.05):
    """
    Instantaneous solar POWER output in kW (not energy).

    Bell-curve shape peaking at local solar noon, zero outside ~6am-6pm.
    `cloud_factor` is 0.0-1.0, where 1.0 is a clear sky and 0.0 is total
    cloud cover. Small Gaussian noise is layered on top to avoid a perfectly
    smooth, obviously-synthetic curve.

    Returns a float clipped to a minimum of zero.
    """
    if hour_of_day < 6 or hour_of_day > 18:
        base = 0.0
    else:
        # sin((hour-6)/12 * pi) is 0 at hour=6, 1 at hour=12 (solar noon),
        # 0 again at hour=18 - a single bell-curve lobe across the daylight
        # window.
        base = max(0.0, math.sin((hour_of_day - 6) / 12.0 * math.pi))

    cloud_factor = min(1.0, max(0.0, cloud_factor))
    power = base * capacity_kw * cloud_factor
    noise = random.gauss(0, noise_std * capacity_kw) if noise_std else 0.0
    return max(0.0, power + noise)


# ---------------------------------------------------------------------------
# Consumption
# ---------------------------------------------------------------------------


def _gaussian_bump(hour_of_day, center, width, height):
    """A single Gaussian bump used to build the two daily load peaks."""
    return height * math.exp(-((hour_of_day - center) ** 2) / (2 * width ** 2))


def consumption_power_kw(hour_of_day, base_load_kw, noise_std=0.1):
    """
    Instantaneous household/business consumption POWER in kW (not energy).

    A low baseline load plus a morning peak (~6-9am, centered ~7.5) and a
    larger evening peak (~6-10pm, centered ~19.5), each modelled as a
    Gaussian bump, plus noise. Returns a float clipped to a minimum of zero.
    """
    baseline = base_load_kw * 0.35

    morning = _gaussian_bump(hour_of_day, center=7.5, width=1.3, height=base_load_kw * 0.65)
    evening = _gaussian_bump(hour_of_day, center=19.5, width=1.8, height=base_load_kw * 1.0)

    noise = random.gauss(0, noise_std * base_load_kw) if noise_std else 0.0
    total = baseline + morning + evening + noise
    return max(0.0, total)


# ---------------------------------------------------------------------------
# Battery
# ---------------------------------------------------------------------------


def update_battery_soc(current_soc, production_kwh, consumption_kwh, capacity_kwh, min_reserve_pct=20):
    """
    Simple charge/discharge model. `production_kwh` and `consumption_kwh` are
    ENERGY over the tick, not power. Returns the new state-of-charge as a
    percentage, clamped to [min_reserve_pct, 100].

    Guards against a zero/near-zero capacity_kwh (division by zero) by
    treating it as a 1 kWh nominal capacity floor rather than raising, since
    a misconfigured site should degrade gracefully rather than crash a
    long-running simulation loop.
    """
    safe_capacity = capacity_kwh if capacity_kwh and capacity_kwh > 0 else 1.0
    net_kwh = production_kwh - consumption_kwh
    delta_pct = (net_kwh / safe_capacity) * 100.0
    new_soc = current_soc + delta_pct
    return min(100.0, max(min_reserve_pct, new_soc))


# ---------------------------------------------------------------------------
# Validation
# ---------------------------------------------------------------------------


def validate_reading(value, min_value=0, max_value=None):
    """
    Validates a value that is about to be packaged for transmission.

    Raises ValueError - does not silently clamp or pass through - if the
    value is NaN, infinite, or outside [min_value, max_value]. Callers that
    want a clamped value should clamp *before* calling this; this function's
    job is to be the last line of defense that refuses to let a bad value
    reach the API, per the guard rail described in the build spec.
    """
    try:
        f = float(value)
    except (TypeError, ValueError):
        raise ValueError(f"validate_reading: value {value!r} is not a number")

    if math.isnan(f):
        raise ValueError("validate_reading: value is NaN")
    if math.isinf(f):
        raise ValueError("validate_reading: value is infinite")
    if min_value is not None and f < min_value:
        raise ValueError(f"validate_reading: value {f} is below minimum {min_value}")
    if max_value is not None and f > max_value:
        raise ValueError(f"validate_reading: value {f} is above maximum {max_value}")
    return f


# ---------------------------------------------------------------------------
# Tamper / fault event
# ---------------------------------------------------------------------------


def apply_tamper(power_kw, direction="drop"):
    """
    Produces a sharp, out-of-pattern deviation from an otherwise-normal
    power value, for tamper/fault injection. `direction`:
      - "drop": production/consumption collapses towards zero (e.g. a
        disconnected or bypassed meter).
      - "spike": value spikes far above the physically expected range (e.g.
        a meter reporting impossible load).
    Result is always clipped to a minimum of zero.
    """
    if direction == "spike":
        return max(0.0, power_kw * random.uniform(4.0, 8.0) + 1.0)
    return max(0.0, power_kw * random.uniform(0.0, 0.05))
