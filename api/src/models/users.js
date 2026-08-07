function usersModel(pool) {
  return {
    async findByEmail(email) {
      const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
      return rows[0] || null;
    },
    async create({ email, passwordHash, role, siteId = null, customerId = null, agentId = null }) {
      const { rows } = await pool.query(
        `INSERT INTO users (email, password_hash, role, site_id, customer_id, agent_id)
         VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
        [email, passwordHash, role, siteId, customerId, agentId]
      );
      return rows[0];
    },
  };
}

module.exports = usersModel;
