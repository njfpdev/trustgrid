function metersModel(pool) {
  return {
    async get(meterId) {
      const { rows } = await pool.query('SELECT * FROM meters WHERE meter_id = $1', [meterId]);
      return rows[0] || null;
    },
    async listForSite(siteId) {
      const { rows } = await pool.query('SELECT * FROM meters WHERE site_id = $1', [siteId]);
      return rows;
    },
    async create({ siteId, serialNumber, nemsaCertified = false, installDate }) {
      const { rows } = await pool.query(
        `INSERT INTO meters (site_id, serial_number, nemsa_certified, install_date)
         VALUES ($1,$2,$3,$4) RETURNING *`,
        [siteId, serialNumber, nemsaCertified, installDate]
      );
      return rows[0];
    },
  };
}

module.exports = metersModel;
