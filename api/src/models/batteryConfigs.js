function batteryConfigsModel(pool) {
  return {
    async get(siteId) {
      const { rows } = await pool.query('SELECT * FROM battery_configs WHERE site_id = $1', [siteId]);
      return rows[0] || null;
    },
    async upsert(siteId, cfg) {
      const { rows } = await pool.query(
        `INSERT INTO battery_configs (
           site_id, technology, rated_capacity_kwh, usable_capacity_kwh, nominal_voltage_v,
           max_charge_rate_kw, max_discharge_rate_kw, min_soc_pct, max_soc_pct, cycle_count, notes
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
         ON CONFLICT (site_id) DO UPDATE SET
           technology = EXCLUDED.technology,
           rated_capacity_kwh = EXCLUDED.rated_capacity_kwh,
           usable_capacity_kwh = EXCLUDED.usable_capacity_kwh,
           nominal_voltage_v = EXCLUDED.nominal_voltage_v,
           max_charge_rate_kw = EXCLUDED.max_charge_rate_kw,
           max_discharge_rate_kw = EXCLUDED.max_discharge_rate_kw,
           min_soc_pct = EXCLUDED.min_soc_pct,
           max_soc_pct = EXCLUDED.max_soc_pct,
           cycle_count = EXCLUDED.cycle_count,
           notes = EXCLUDED.notes
         RETURNING *`,
        [siteId, cfg.technology, cfg.ratedCapacityKwh, cfg.usableCapacityKwh, cfg.nominalVoltageV,
          cfg.maxChargeRateKw, cfg.maxDischargeRateKw, cfg.minSocPct, cfg.maxSocPct, cfg.cycleCount || 0,
          cfg.notes || null]
      );
      return rows[0];
    },
  };
}

module.exports = batteryConfigsModel;
