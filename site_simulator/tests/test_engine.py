import math
import os
import sys

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

import pytest

from engine import (
    solar_power_kw,
    consumption_power_kw,
    update_battery_soc,
    validate_reading,
    apply_tamper,
)


# ---------------------------------------------------------------------------
# solar_power_kw
# ---------------------------------------------------------------------------

def test_solar_power_zero_at_midnight():
    # No noise so the assertion is exact: outside 6am-18:00 must be exactly 0.
    assert solar_power_kw(hour_of_day=0, capacity_kw=5, noise_std=0.0) == 0.0
    assert solar_power_kw(hour_of_day=23, capacity_kw=5, noise_std=0.0) == 0.0


def test_solar_power_near_peak_at_solar_noon():
    value = solar_power_kw(hour_of_day=12, capacity_kw=5, cloud_factor=1.0, noise_std=0.0)
    # sin((12-6)/12*pi) = sin(pi/2) = 1.0, so at noon with clear sky and no
    # noise the output should equal capacity almost exactly.
    assert value == pytest.approx(5.0, abs=0.01)


def test_solar_power_never_negative_even_with_noise():
    for _ in range(200):
        v = solar_power_kw(hour_of_day=6.1, capacity_kw=5, noise_std=0.5)
        assert v >= 0.0


# ---------------------------------------------------------------------------
# consumption_power_kw
# ---------------------------------------------------------------------------

def test_consumption_never_negative():
    for hour in range(24):
        v = consumption_power_kw(hour_of_day=hour, base_load_kw=2.0, noise_std=0.3)
        assert v >= 0.0


def test_consumption_evening_peak_higher_than_midday_dip():
    midday = consumption_power_kw(hour_of_day=13, base_load_kw=2.0, noise_std=0.0)
    evening = consumption_power_kw(hour_of_day=19.5, base_load_kw=2.0, noise_std=0.0)
    assert evening > midday


# ---------------------------------------------------------------------------
# update_battery_soc
# ---------------------------------------------------------------------------

def test_battery_at_minimum_reserve_does_not_go_below_it_during_consumption_heavy_period():
    soc = update_battery_soc(
        current_soc=20,
        production_kwh=0.0,
        consumption_kwh=10.0,
        capacity_kwh=5.0,
        min_reserve_pct=20,
    )
    assert soc == 20.0


def test_battery_at_full_does_not_exceed_100_during_production_heavy_period():
    soc = update_battery_soc(
        current_soc=100,
        production_kwh=10.0,
        consumption_kwh=0.0,
        capacity_kwh=5.0,
        min_reserve_pct=20,
    )
    assert soc == 100.0


def test_battery_charges_and_discharges_within_bounds():
    soc = update_battery_soc(
        current_soc=50,
        production_kwh=1.0,
        consumption_kwh=0.5,
        capacity_kwh=5.0,
    )
    assert 50 < soc <= 100


def test_battery_handles_zero_capacity_without_raising():
    # Guards against the division-by-zero failure mode called out in the
    # spec - should degrade gracefully, not raise or return inf/NaN.
    soc = update_battery_soc(current_soc=50, production_kwh=1, consumption_kwh=0, capacity_kwh=0)
    assert math.isfinite(soc)


# ---------------------------------------------------------------------------
# validate_reading
# ---------------------------------------------------------------------------

def test_validate_reading_accepts_valid_value():
    assert validate_reading(3.5, min_value=0, max_value=100) == 3.5


def test_validate_reading_rejects_nan():
    with pytest.raises(ValueError):
        validate_reading(float("nan"))


def test_validate_reading_rejects_infinite():
    with pytest.raises(ValueError):
        validate_reading(float("inf"))


def test_validate_reading_rejects_negative_energy():
    with pytest.raises(ValueError):
        validate_reading(-4.2, min_value=0)


def test_validate_reading_rejects_out_of_range_soc():
    with pytest.raises(ValueError):
        validate_reading(150, min_value=0, max_value=100)


# ---------------------------------------------------------------------------
# apply_tamper
# ---------------------------------------------------------------------------

def test_apply_tamper_drop_is_near_zero_and_non_negative():
    for _ in range(50):
        v = apply_tamper(4.0, direction="drop")
        assert 0.0 <= v <= 0.4


def test_apply_tamper_spike_is_far_above_input_and_non_negative():
    for _ in range(50):
        v = apply_tamper(4.0, direction="spike")
        assert v >= 0.0
        assert v > 4.0 * 3
