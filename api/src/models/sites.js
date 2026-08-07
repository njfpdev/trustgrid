function sitesModel(pool) {
  return {
    async get(siteId) {
      const { rows } = await pool.query('SELECT * FROM sites WHERE site_id = $1', [siteId]);
      return rows[0] || null;
    },
    async list() {
      const { rows } = await pool.query('SELECT * FROM sites ORDER BY name');
      return rows;
    },
    async create({ name, capacityKw, commissioningDate, location }) {
      const { rows } = await pool.query(
        `INSERT INTO sites (name, capacity_kw, commissioning_date, location)
         VALUES ($1,$2,$3,$4) RETURNING *`,
        [name, capacityKw, commissioningDate, location]
      );
      return rows[0];
    },
  };
}

module.exports = sitesModel;
