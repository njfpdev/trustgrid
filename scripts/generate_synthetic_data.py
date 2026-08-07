"""
Generates synthetic TrustGrid data for local development and testing:
- 10 mini-grid sites, each with 2-4 meters
- 120 days of 15-minute interval meter readings per meter
- A 3% injected tamper-event rate
- Payment events with delays drawn from a gamma distribution (realistic
  right-skewed "most pay promptly, some pay very late" shape), not uniform
  random noise

Writes CSVs to scripts/synthetic_data/ by default:
  sites.csv, meters.csv, readings.csv, payments.csv

Usage: python3 generate_synthetic_data.py [--out-dir DIR] [--days 120] [--sites 10]
"""
import argparse
import os
import uuid
import numpy as np
import pandas as pd

SEED = 42


def generate(out_dir: str, n_sites: int = 10, days: int = 120, seed: int = SEED):
    rng = np.random.default_rng(seed)
    os.makedirs(out_dir, exist_ok=True)

    site_names = [
        "Kaduna North", "Sokoto Rural", "Kano East", "Katsina Village", "Bauchi Ridge",
        "Gombe Central", "Yobe Plains", "Zamfara Farms", "Jigawa Junction", "Borno Outpost",
    ]
    sites = []
    for i in range(n_sites):
        sites.append({
            "site_id": str(uuid.uuid4()),
            "name": site_names[i % len(site_names)] + (f" {i+1}" if i >= len(site_names) else ""),
            "capacity_kw": round(float(rng.uniform(8, 40)), 1),
            "commissioning_date": (pd.Timestamp("2024-01-01") + pd.Timedelta(days=int(rng.integers(0, 200)))).date().isoformat(),
            "location": f"{rng.uniform(4, 14):.4f},{rng.uniform(3, 14):.4f}",
        })
    sites_df = pd.DataFrame(sites)

    meters = []
    for site in sites:
        n_meters = int(rng.integers(2, 5))
        for m in range(n_meters):
            meters.append({
                "meter_id": str(uuid.uuid4()),
                "site_id": site["site_id"],
                "serial_number": f"MTR-{uuid.uuid4().hex[:8].upper()}",
                "nemsa_certified": bool(rng.random() < 0.8),
                "install_date": site["commissioning_date"],
            })
    meters_df = pd.DataFrame(meters)

    start = pd.Timestamp("2026-01-01")
    periods_per_day = 96  # 15-minute intervals
    n_periods = days * periods_per_day
    timestamps = start + pd.to_timedelta(np.arange(n_periods) * 15, unit="m")
    hour_of_day = (np.arange(n_periods) % periods_per_day) / periods_per_day * 24

    # Simple solar-shaped daily production curve (peaks midday), plus
    # weekday/weekend consumption pattern and gradual random walk noise.
    def solar_curve(hour):
        return np.clip(np.sin((hour - 6) / 12 * np.pi), 0, None)

    readings_frames = []
    for meter in meters:
        base_capacity = sites_df.loc[sites_df.site_id == meter["site_id"], "capacity_kw"].iloc[0]
        production = base_capacity * 0.6 * solar_curve(hour_of_day) * (1 + rng.normal(0, 0.08, n_periods))
        production = np.clip(production, 0, None)
        consumption = base_capacity * 0.35 * (0.6 + 0.4 * np.sin((hour_of_day - 18) / 24 * 2 * np.pi) ** 2)
        consumption *= (1 + rng.normal(0, 0.1, n_periods))
        consumption = np.clip(consumption, 0, None)

        tamper_mask = rng.random(n_periods) < 0.03
        # Tamper events distort the reading rather than just flag it, so the
        # anomaly detector downstream has something real to catch.
        production = np.where(tamper_mask, production * rng.uniform(0.1, 0.4, n_periods), production)

        readings_frames.append(pd.DataFrame({
            "reading_id": [str(uuid.uuid4()) for _ in range(n_periods)],
            "meter_id": meter["meter_id"],
            "site_id": meter["site_id"],
            "ts": timestamps,
            "kwh_produced": np.round(production, 4),
            "kwh_consumed": np.round(consumption, 4),
            "tamper_flag": tamper_mask,
        }))
    readings_df = pd.concat(readings_frames, ignore_index=True)

    # Payments: one every 3-10 days per site, delayed relative to a nominal
    # due date by a gamma distribution (right-skewed, realistic - most
    # customers pay within a couple of days, a long tail pays very late).
    payments = []
    channels = ["ussd", "agent_cash", "mobile_money", "bank_transfer"]
    for site in sites:
        n_payments = int(days / rng.uniform(3, 10))
        due_dates = start + pd.to_timedelta(np.sort(rng.uniform(0, days, n_payments)), unit="D")
        delay_days = rng.gamma(shape=1.5, scale=1.8, size=n_payments)  # realistic, not uniform
        for i in range(n_payments):
            paid_at = due_dates[i] + pd.Timedelta(days=float(delay_days[i]))
            payments.append({
                "payment_id": str(uuid.uuid4()),
                "site_id": site["site_id"],
                "customer_id": f"CUST-{uuid.uuid4().hex[:6].upper()}",
                "amount": round(float(rng.uniform(500, 6000)), 2),
                "channel": rng.choice(channels),
                "agent_id": f"AGT-{rng.integers(1, 6)}",
                "status": "completed" if rng.random() > 0.06 else "reversed",
                "due_date": due_dates[i].date().isoformat(),
                "paid_at": paid_at.isoformat(),
                "delay_days": round(float(delay_days[i]), 2),
            })
    payments_df = pd.DataFrame(payments)

    sites_df.to_csv(os.path.join(out_dir, "sites.csv"), index=False)
    meters_df.to_csv(os.path.join(out_dir, "meters.csv"), index=False)
    readings_df.to_csv(os.path.join(out_dir, "readings.csv"), index=False)
    payments_df.to_csv(os.path.join(out_dir, "payments.csv"), index=False)

    print(f"Wrote {len(sites_df)} sites, {len(meters_df)} meters, "
          f"{len(readings_df)} readings, {len(payments_df)} payments to {out_dir}")
    return sites_df, meters_df, readings_df, payments_df


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", default=os.path.join(os.path.dirname(__file__), "synthetic_data"))
    parser.add_argument("--days", type=int, default=120)
    parser.add_argument("--sites", type=int, default=10)
    args = parser.parse_args()
    generate(args.out_dir, n_sites=args.sites, days=args.days)
