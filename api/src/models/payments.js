function paymentsModel(pool) {
  return {
    async create({ siteId, customerId, amount, channel, agentId = null, status = 'pending' }) {
      const { rows } = await pool.query(
        `INSERT INTO payments (site_id, customer_id, amount, channel, agent_id, status)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [siteId, customerId, amount, channel, agentId, status]
      );
      return rows[0];
    },
    async listForSite(siteId) {
      const { rows } = await pool.query(
        'SELECT * FROM payments WHERE site_id = $1 ORDER BY created_at DESC',
        [siteId]
      );
      return rows;
    },
    async updateStatus(paymentId, status) {
      const { rows } = await pool.query(
        'UPDATE payments SET status = $2 WHERE payment_id = $1 RETURNING *',
        [paymentId, status]
      );
      return rows[0] || null;
    },
  };
}

module.exports = paymentsModel;
