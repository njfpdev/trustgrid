function auditAnchorsModel(pool) {
  return {
    async create({ siteId = null, period, merkleRoot, chainTxRef = null }) {
      const { rows } = await pool.query(
        `INSERT INTO audit_anchors (site_id, period, merkle_root, chain_tx_ref)
         VALUES ($1,$2,$3,$4) RETURNING *`,
        [siteId, period, merkleRoot, chainTxRef]
      );
      return rows[0];
    },
    async list() {
      const { rows } = await pool.query('SELECT * FROM audit_anchors ORDER BY created_at DESC');
      return rows;
    },
  };
}

module.exports = auditAnchorsModel;
