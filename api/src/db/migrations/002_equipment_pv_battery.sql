-- TrustGrid Phase 6: per-site technical detail schema.
--
-- Adds three configuration tables (PV array, battery, generic equipment/asset
-- inventory) plus wide-format electrical/environmental columns on `readings`
-- so a single tick from the simulator can carry the richer telemetry the
-- multi-dashboard site views need (voltage, current, frequency, phase
-- detail, battery SOC/power, panel/ambient temperature, irradiance, grid
-- availability, and an optional fault classification).
--
-- All numeric configuration values here are SIMULATION INPUTS, not measured
-- equipment in a real deployment. Where a representative commercial spec is
-- used (e.g. the PV module electrical characteristics), it is a typical/
-- representative figure for a mainstream 440 Wp monocrystalline PERC module
-- class, not a specific verified purchased product for this project -
-- labelled as such in pv_configs.notes and in the report.

ALTER TABLE readings
  ADD COLUMN IF NOT EXISTS voltage_v          NUMERIC,
  ADD COLUMN IF NOT EXISTS current_a          NUMERIC,
  ADD COLUMN IF NOT EXISTS frequency_hz       NUMERIC,
  ADD COLUMN IF NOT EXISTS power_factor       NUMERIC,
  ADD COLUMN IF NOT EXISTS reactive_power_kvar NUMERIC,
  ADD COLUMN IF NOT EXISTS apparent_power_kva NUMERIC,
  ADD COLUMN IF NOT EXISTS phase_a_voltage_v  NUMERIC,
  ADD COLUMN IF NOT EXISTS phase_b_voltage_v  NUMERIC,
  ADD COLUMN IF NOT EXISTS phase_c_voltage_v  NUMERIC,
  ADD COLUMN IF NOT EXISTS phase_a_current_a  NUMERIC,
  ADD COLUMN IF NOT EXISTS phase_b_current_a  NUMERIC,
  ADD COLUMN IF NOT EXISTS phase_c_current_a  NUMERIC,
  ADD COLUMN IF NOT EXISTS soc_pct            NUMERIC,
  ADD COLUMN IF NOT EXISTS battery_power_kw   NUMERIC,
  ADD COLUMN IF NOT EXISTS panel_temp_c       NUMERIC,
  ADD COLUMN IF NOT EXISTS ambient_temp_c     NUMERIC,
  ADD COLUMN IF NOT EXISTS irradiance_wm2     NUMERIC,
  ADD COLUMN IF NOT EXISTS grid_available     BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS fault_type         TEXT;

CREATE TABLE IF NOT EXISTS pv_configs (
  site_id                 UUID PRIMARY KEY REFERENCES sites(site_id) ON DELETE CASCADE,
  panel_manufacturer      TEXT NOT NULL,
  panel_model             TEXT NOT NULL,
  panel_rated_power_w     NUMERIC NOT NULL,
  panel_count             INTEGER NOT NULL,
  strings                 INTEGER NOT NULL,
  modules_per_string      INTEGER NOT NULL,
  voc_v                   NUMERIC NOT NULL,
  isc_a                   NUMERIC NOT NULL,
  vmp_v                   NUMERIC NOT NULL,
  imp_a                   NUMERIC NOT NULL,
  array_dc_voltage_v      NUMERIC NOT NULL,
  inverter_manufacturer   TEXT NOT NULL,
  inverter_model          TEXT NOT NULL,
  inverter_rated_kw       NUMERIC NOT NULL,
  inverter_efficiency_pct NUMERIC NOT NULL,
  total_capacity_kw       NUMERIC NOT NULL,
  notes                   TEXT,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS battery_configs (
  site_id             UUID PRIMARY KEY REFERENCES sites(site_id) ON DELETE CASCADE,
  technology          TEXT NOT NULL,
  rated_capacity_kwh  NUMERIC NOT NULL,
  usable_capacity_kwh NUMERIC NOT NULL,
  nominal_voltage_v   NUMERIC NOT NULL,
  max_charge_rate_kw  NUMERIC NOT NULL,
  max_discharge_rate_kw NUMERIC NOT NULL,
  min_soc_pct         NUMERIC NOT NULL,
  max_soc_pct         NUMERIC NOT NULL,
  cycle_count         INTEGER NOT NULL DEFAULT 0,
  notes               TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS equipment_assets (
  asset_id      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  site_id       UUID NOT NULL REFERENCES sites(site_id) ON DELETE CASCADE,
  asset_type    TEXT NOT NULL CHECK (asset_type IN (
                  'pv_array','inverter','battery_bank','smart_meter','transformer',
                  'sensor','gateway','controller','protection_equipment','load_group'
                )),
  name          TEXT NOT NULL,
  rating        TEXT,
  manufacturer  TEXT,
  model         TEXT,
  install_date  DATE,
  status        TEXT NOT NULL DEFAULT 'operational'
                  CHECK (status IN ('operational','warning','fault','offline')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_equipment_assets_site ON equipment_assets (site_id);
