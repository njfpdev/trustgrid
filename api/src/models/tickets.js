function ticketsModel(pool) {
  return {
    async create({ siteId, faultType, technicianId = null }) {
      const { rows } = await pool.query(
        `INSERT INTO maintenance_tickets (site_id, fault_type, technician_id)
         VALUES ($1,$2,$3) RETURNING *`,
        [siteId, faultType, technicianId]
      );
      return rows[0];
    },
    async get(ticketId) {
      const { rows } = await pool.query('SELECT * FROM maintenance_tickets WHERE ticket_id = $1', [ticketId]);
      return rows[0] || null;
    },
    async update(ticketId, fields) {
      const sets = [];
      const values = [];
      let i = 1;
      for (const [key, val] of Object.entries(fields)) {
        sets.push(`${key} = $${i}`);
        values.push(val);
        i += 1;
      }
      values.push(ticketId);
      const { rows } = await pool.query(
        `UPDATE maintenance_tickets SET ${sets.join(', ')} WHERE ticket_id = $${i} RETURNING *`,
        values
      );
      return rows[0] || null;
    },
  };
}

module.exports = ticketsModel;
