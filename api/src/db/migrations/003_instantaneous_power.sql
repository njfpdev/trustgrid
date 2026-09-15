-- TrustGrid Phase 6b: true instantaneous power columns on `readings`.
--
-- Migration 002 reused kwh_produced/kwh_consumed (per-tick ENERGY) as an
-- "instantaneous-power proxy" in the dashboard API, disclosed as such in
-- code comments and UI labels. In practice that proxy is only a reasonable
-- approximation of power at one specific tick-duration/acceleration
-- combination; at any other simulator speed it over- or under-states real
-- power by the same factor the tick duration changed by, which is
-- misleading evidence for a report that screenshots live dashboard values.
--
-- This migration adds the simulator's actual instantaneous POWER values
-- (kW, not kWh) as first-class columns, sent alongside the existing energy
-- fields. The API and dashboard are updated to read these directly instead
-- of back-deriving power from energy.

ALTER TABLE readings
  ADD COLUMN IF NOT EXISTS generation_kw NUMERIC,
  ADD COLUMN IF NOT EXISTS load_kw       NUMERIC;
