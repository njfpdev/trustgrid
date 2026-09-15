function equipmentAssetsModel(pool) {
  return {
    async listForSite(siteId) {
      const { rows } = await pool.query(
        'SELECT * FROM equipment_assets WHERE site_id = $1 ORDER BY asset_type, name',
        [siteId]
      );
      return rows;
    },
    async create({ siteId, assetType, name, rating, manufacturer, model, installDate, status }) {
      const { rows } = await pool.query(
        `INSERT INTO equipment_assets (site_id, asset_type, name, rating, manufacturer, model, install_date, status)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
        [siteId, assetType, name, rating || null, manufacturer || null, model || null,
          installDate || null, status || 'operational']
      );
      return rows[0];
    },
    async countBySite() {
      const { rows } = await pool.query(
        `SELECT site_id, count(*)::int AS asset_count,
                count(*) FILTER (WHERE status = 'fault')::int AS fault_count,
                count(*) FILTER (WHERE status = 'warning')::int AS warning_count
         FROM equipment_assets GROUP BY site_id`
      );
      return rows;
    },
  };
}

module.exports = equipmentAssetsModel;
