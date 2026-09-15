function pvConfigsModel(pool) {
  return {
    async get(siteId) {
      const { rows } = await pool.query('SELECT * FROM pv_configs WHERE site_id = $1', [siteId]);
      return rows[0] || null;
    },
    async upsert(siteId, cfg) {
      const { rows } = await pool.query(
        `INSERT INTO pv_configs (
           site_id, panel_manufacturer, panel_model, panel_rated_power_w, panel_count,
           strings, modules_per_string, voc_v, isc_a, vmp_v, imp_a, array_dc_voltage_v,
           inverter_manufacturer, inverter_model, inverter_rated_kw, inverter_efficiency_pct,
           total_capacity_kw, notes
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
         ON CONFLICT (site_id) DO UPDATE SET
           panel_manufacturer = EXCLUDED.panel_manufacturer,
           panel_model = EXCLUDED.panel_model,
           panel_rated_power_w = EXCLUDED.panel_rated_power_w,
           panel_count = EXCLUDED.panel_count,
           strings = EXCLUDED.strings,
           modules_per_string = EXCLUDED.modules_per_string,
           voc_v = EXCLUDED.voc_v, isc_a = EXCLUDED.isc_a, vmp_v = EXCLUDED.vmp_v, imp_a = EXCLUDED.imp_a,
           array_dc_voltage_v = EXCLUDED.array_dc_voltage_v,
           inverter_manufacturer = EXCLUDED.inverter_manufacturer,
           inverter_model = EXCLUDED.inverter_model,
           inverter_rated_kw = EXCLUDED.inverter_rated_kw,
           inverter_efficiency_pct = EXCLUDED.inverter_efficiency_pct,
           total_capacity_kw = EXCLUDED.total_capacity_kw,
           notes = EXCLUDED.notes
         RETURNING *`,
        [siteId, cfg.panelManufacturer, cfg.panelModel, cfg.panelRatedPowerW, cfg.panelCount,
          cfg.strings, cfg.modulesPerString, cfg.vocV, cfg.iscA, cfg.vmpV, cfg.impA, cfg.arrayDcVoltageV,
          cfg.inverterManufacturer, cfg.inverterModel, cfg.inverterRatedKw, cfg.inverterEfficiencyPct,
          cfg.totalCapacityKw, cfg.notes || null]
      );
      return rows[0];
    },
  };
}

module.exports = pvConfigsModel;
