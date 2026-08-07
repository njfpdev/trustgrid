-- TrustGrid core schema
-- Requires the TimescaleDB extension for the readings hypertable.
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS timescaledb;

CREATE TABLE IF NOT EXISTS users (
  user_id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email           TEXT UNIQUE NOT NULL,
  password_hash   TEXT NOT NULL,
  role            TEXT NOT NULL CHECK (role IN ('household','agent','operator','regulator','investor','admin')),
  site_id         UUID NULL,
  customer_id     TEXT NULL,
  agent_id        TEXT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sites (
  site_id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name                TEXT NOT NULL,
  capacity_kw         NUMERIC NOT NULL,
  commissioning_date  DATE NOT NULL,
  location            TEXT NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS meters (
  meter_id        UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  site_id         UUID NOT NULL REFERENCES sites(site_id) ON DELETE CASCADE,
  serial_number   TEXT NOT NULL UNIQUE,
  nemsa_certified BOOLEAN NOT NULL DEFAULT false,
  install_date    DATE NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Readings is a TimescaleDB hypertable partitioned by ts.
CREATE TABLE IF NOT EXISTS readings (
  reading_id      UUID DEFAULT uuid_generate_v4(),
  meter_id        UUID NOT NULL REFERENCES meters(meter_id) ON DELETE CASCADE,
  site_id         UUID NOT NULL REFERENCES sites(site_id) ON DELETE CASCADE,
  ts              TIMESTAMPTZ NOT NULL,
  kwh_produced    NUMERIC NOT NULL,
  kwh_consumed    NUMERIC NOT NULL,
  tamper_flag     BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (reading_id, ts)
);

SELECT create_hypertable('readings', 'ts', if_not_exists => TRUE);
CREATE INDEX IF NOT EXISTS idx_readings_meter_ts ON readings (meter_id, ts DESC);
CREATE INDEX IF NOT EXISTS idx_readings_site_ts ON readings (site_id, ts DESC);

CREATE TABLE IF NOT EXISTS payments (
  payment_id      UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  site_id         UUID NOT NULL REFERENCES sites(site_id) ON DELETE CASCADE,
  customer_id     TEXT NOT NULL,
  amount          NUMERIC NOT NULL,
  channel         TEXT NOT NULL,
  agent_id        TEXT NULL,
  status          TEXT NOT NULL CHECK (status IN ('pending','completed','failed','reversed')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payments_site ON payments (site_id, created_at DESC);

CREATE TABLE IF NOT EXISTS maintenance_tickets (
  ticket_id       UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  site_id         UUID NOT NULL REFERENCES sites(site_id) ON DELETE CASCADE,
  fault_type      TEXT NOT NULL,
  opened_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at       TIMESTAMPTZ NULL,
  technician_id   TEXT NULL,
  status          TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','closed'))
);
CREATE INDEX IF NOT EXISTS idx_tickets_site ON maintenance_tickets (site_id);

CREATE TABLE IF NOT EXISTS audit_anchors (
  anchor_id       UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  site_id         UUID NULL REFERENCES sites(site_id) ON DELETE SET NULL,
  period          TEXT NOT NULL,
  merkle_root     TEXT NOT NULL,
  chain_tx_ref    TEXT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pending_reviews (
  review_id       UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  kind            TEXT NOT NULL CHECK (kind IN ('executive_brief','fraud_narrative')),
  site_id         UUID NULL,
  payload         JSONB NOT NULL,
  status          TEXT NOT NULL DEFAULT 'draft_pending_human_review'
                    CHECK (status IN ('draft_pending_human_review','approved','rejected')),
  reviewed_by     UUID NULL REFERENCES users(user_id),
  reviewed_at     TIMESTAMPTZ NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
