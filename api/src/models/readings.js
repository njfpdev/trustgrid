// Phase 6 electrical/environmental columns, in insertion order. Every field
// is optional on the incoming row - a caller still sending the original
// kWh-produced/consumed-only shape gets NULLs (or the column default) for
// all of these, so this stays backward compatible with the pre-Phase-6
// ingestion payload.
const ELECTRICAL_COLUMNS = [
  ['voltage_v', 'voltageV'],
  ['current_a', 'currentA'],
  ['frequency_hz', 'frequencyHz'],
  ['power_factor', 'powerFactor'],
  ['reactive_power_kvar', 'reactivePowerKvar'],
  ['apparent_power_kva', 'apparentPowerKva'],
  ['phase_a_voltage_v', 'phaseAVoltageV'],
  ['phase_b_voltage_v', 'phaseBVoltageV'],
  ['phase_c_voltage_v', 'phaseCVoltageV'],
  ['phase_a_current_a', 'phaseACurrentA'],
  ['phase_b_current_a', 'phaseBCurrentA'],
  ['phase_c_current_a', 'phaseCCurrentA'],
  ['soc_pct', 'socPct'],
  ['battery_power_kw', 'batteryPowerKw'],
  ['panel_temp_c', 'panelTempC'],
  ['ambient_temp_c', 'ambientTempC'],
  ['irradiance_wm2', 'irradianceWm2'],
  ['grid_available', 'gridAvailable'],
  ['fault_type', 'faultType'],
  ['generation_kw', 'generationKw'],
  ['load_kw', 'loadKw'],
];

function readingsModel(pool) {
  return {
    /**
     * Batch-inserts readings. Expects an array of already-validated rows:
     * { meterId, siteId, ts, kwhProduced, kwhConsumed, tamperFlag, ...optional Phase 6 electrical fields }
     */
    async insertBatch(rows) {
      if (rows.length === 0) return [];
      const columns = ['meter_id', 'site_id', 'ts', 'kwh_produced', 'kwh_consumed', 'tamper_flag',
        ...ELECTRICAL_COLUMNS.map(([col]) => col)];
      const values = [];
      const placeholders = rows.map((r, i) => {
        const base = i * columns.length;
        values.push(r.meterId, r.siteId, r.ts, r.kwhProduced, r.kwhConsumed, r.tamperFlag || false);
        for (const [, key] of ELECTRICAL_COLUMNS) {
          values.push(r[key] === undefined ? null : r[key]);
        }
        const slots = columns.map((_, j) => `$${base + j + 1}`);
        return `(${slots.join(',')})`;
      });
      const sql = `INSERT INTO readings (${columns.join(', ')})
                   VALUES ${placeholders.join(',')} RETURNING reading_id`;
      const { rows: inserted } = await pool.query(sql, values);
      return inserted;
    },
    async listForSite(siteId, { since = null, limit = 1000 } = {}) {
      if (since) {
        const { rows } = await pool.query(
          'SELECT * FROM readings WHERE site_id = $1 AND ts >= $2 ORDER BY ts ASC LIMIT $3',
          [siteId, since, limit]
        );
        return rows;
      }
      const { rows } = await pool.query(
        'SELECT * FROM readings WHERE site_id = $1 ORDER BY ts DESC LIMIT $2',
        [siteId, limit]
      );
      return rows;
    },

    /** Most recent reading for a site - the "current values" used by the
     * Site Overview / PV / Battery / Meter dashboards. Null if the site has
     * never received a reading. */
    async latestForSite(siteId) {
      const { rows } = await pool.query(
        'SELECT * FROM readings WHERE site_id = $1 ORDER BY ts DESC LIMIT 1',
        [siteId]
      );
      return rows[0] || null;
    },

    /** Bucketed time-series for the Historical/Trend dashboard's period
     * selector. `bucket` is a Postgres date_trunc field. */
    async aggregateForSite(siteId, { bucket = 'hour', limit = 500 } = {}) {
      const validBuckets = new Set(['minute', 'hour', 'day', 'week', 'month']);
      const safeBucket = validBuckets.has(bucket) ? bucket : 'hour';
      const { rows } = await pool.query(
        `SELECT date_trunc($2, ts) AS bucket_ts,
                sum(kwh_produced)::numeric AS kwh_produced,
                sum(kwh_consumed)::numeric AS kwh_consumed,
                avg(generation_kw)::numeric AS avg_generation_kw,
                avg(load_kw)::numeric AS avg_load_kw,
                avg(voltage_v)::numeric AS avg_voltage_v,
                avg(frequency_hz)::numeric AS avg_frequency_hz,
                avg(soc_pct)::numeric AS avg_soc_pct,
                avg(power_factor)::numeric AS avg_power_factor,
                max(panel_temp_c)::numeric AS max_panel_temp_c,
                count(*) FILTER (WHERE tamper_flag)::int AS tamper_count,
                count(*) FILTER (WHERE fault_type IS NOT NULL)::int AS fault_count
         FROM readings
         WHERE site_id = $1
         GROUP BY bucket_ts
         ORDER BY bucket_ts DESC
         LIMIT $3`,
        [siteId, safeBucket, limit]
      );
      return rows.reverse();
    },
  };
}

module.exports = readingsModel;
