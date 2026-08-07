function readingsModel(pool) {
  return {
    /**
     * Batch-inserts readings. Expects an array of already-validated rows:
     * { meterId, siteId, ts, kwhProduced, kwhConsumed, tamperFlag }
     */
    async insertBatch(rows) {
      if (rows.length === 0) return [];
      const values = [];
      const placeholders = rows.map((r, i) => {
        const base = i * 6;
        values.push(r.meterId, r.siteId, r.ts, r.kwhProduced, r.kwhConsumed, r.tamperFlag || false);
        return `($${base + 1},$${base + 2},$${base + 3},$${base + 4},$${base + 5},$${base + 6})`;
      });
      const sql = `INSERT INTO readings (meter_id, site_id, ts, kwh_produced, kwh_consumed, tamper_flag)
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
  };
}

module.exports = readingsModel;
