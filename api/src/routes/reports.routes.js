const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');

/**
 * QAMF = Quality Assurance & Monitoring Framework report: a regulator-facing
 * portfolio summary combining site counts, tamper incidence, and open
 * maintenance tickets. Pulled straight from Postgres (no AI service call),
 * since regulators need auditable ground truth, not model output.
 */
function reportsRoutes({ pool }) {
  const router = express.Router();

  router.get('/reports/qamf', authenticate, requireRole('regulator', 'admin'), async (req, res, next) => {
    try {
      const [sites, tamperCount, openTickets, payments] = await Promise.all([
        pool.query('SELECT count(*)::int AS count FROM sites'),
        pool.query('SELECT count(*)::int AS count FROM readings WHERE tamper_flag = true'),
        pool.query("SELECT count(*)::int AS count FROM maintenance_tickets WHERE status != 'closed'"),
        pool.query("SELECT count(*)::int AS count, coalesce(sum(amount),0)::numeric AS total FROM payments WHERE status = 'completed'"),
      ]);
      return res.json({
        generated_at: new Date().toISOString(),
        total_sites: sites.rows[0].count,
        tamper_events_total: tamperCount.rows[0].count,
        open_maintenance_tickets: openTickets.rows[0].count,
        completed_payments: payments.rows[0].count,
        completed_payments_total: payments.rows[0].total,
      });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = reportsRoutes;
