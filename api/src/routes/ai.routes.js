const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');
const aiClient = require('../services/aiClient');

function aiRoutes({ readingsModel, sitesModel, pool }) {
  const router = express.Router();

  router.get(
    '/sites/:siteId/forecast',
    authenticate,
    requireRole('operator', 'investor', 'admin'),
    async (req, res, next) => {
      try {
        const { siteId } = req.params;
        const readings = await readingsModel.listForSite(siteId, { limit: 5000 });
        const data = await aiClient.forecast({ site_id: siteId, readings });
        return res.json(data);
      } catch (err) {
        return next(err);
      }
    }
  );

  router.get(
    '/sites/:siteId/anomalies',
    authenticate,
    requireRole('operator', 'admin'),
    async (req, res, next) => {
      try {
        const { siteId } = req.params;
        const readings = await readingsModel.listForSite(siteId, { limit: 5000 });
        const data = await aiClient.anomalies({ site_id: siteId, readings });
        return res.json(data);
      } catch (err) {
        return next(err);
      }
    }
  );

  router.get(
    '/sites/:siteId/carbon-readiness',
    authenticate,
    requireRole('operator', 'investor', 'regulator', 'admin'),
    async (req, res, next) => {
      try {
        const { siteId } = req.params;
        const site = await sitesModel.get(siteId);
        if (!site) return res.status(404).json({ error: 'Site not found' });
        const data = await aiClient.carbonReadiness({ site });
        return res.json(data);
      } catch (err) {
        return next(err);
      }
    }
  );

  router.get(
    '/sites/:siteId/revenue-risk',
    authenticate,
    requireRole('operator', 'investor', 'admin'),
    async (req, res, next) => {
      try {
        const { siteId } = req.params;

        const paymentsRes = await pool.query('SELECT * FROM payments WHERE site_id = $1', [siteId]);
        const payments = paymentsRes.rows;
        const tamperRes = await pool.query(
          'SELECT count(*)::int AS count FROM readings WHERE site_id = $1 AND tamper_flag = true',
          [siteId]
        );

        const completed = payments.filter((p) => p.status === 'completed');
        const reversed = payments.filter((p) => p.status === 'reversed');
        const collectionEfficiency = payments.length ? completed.length / payments.length : 0.5;
        const paymentFailureRate = payments.length ? reversed.length / payments.length : 0.1;
        const lastPayment = payments
          .map((p) => new Date(p.created_at).getTime())
          .sort((a, b) => b - a)[0];
        const daysSinceLastPayment = lastPayment
          ? (Date.now() - lastPayment) / (1000 * 60 * 60 * 24)
          : 30;

        const features = {
          site_id: siteId,
          collection_efficiency: Math.min(1, Math.max(0.2, collectionEfficiency)),
          // activation_delay_days: no due-date is tracked per payment in the
          // current schema, so this is a documented placeholder pending that
          // addition, rather than a fabricated precise figure.
          activation_delay_days: 1.5,
          payment_failure_rate: paymentFailureRate,
          agent_reversal_rate: paymentFailureRate, // proxy: no distinct agent-level decline tracked yet
          tamper_events: tamperRes.rows[0].count,
          days_since_last_payment: Math.max(0, daysSinceLastPayment),
        };

        const data = await aiClient.revenueRisk(features);
        return res.json(data);
      } catch (err) {
        return next(err);
      }
    }
  );

  router.get(
    '/agents/segments',
    authenticate,
    requireRole('operator', 'investor', 'admin'),
    async (req, res, next) => {
      try {
        // Aggregate per-agent behavioural features from payments, then ask
        // the AI service to classify each agent's segment. avg_delay_hours
        // is left at a conservative placeholder until a due-date/paid-date
        // pair is tracked per payment (out of the current schema) - noted
        // here rather than silently fabricated as a precise number.
        const { rows } = await pool.query(`
          SELECT agent_id,
                 count(*)::int AS txn_count,
                 avg(amount)::numeric AS avg_amount,
                 (count(*) FILTER (WHERE status = 'reversed'))::float / count(*)::float AS reversal_rate,
                 (extract(epoch FROM max(created_at)) - extract(epoch FROM min(created_at))) / 604800.0 AS weeks_active
          FROM payments
          WHERE agent_id IS NOT NULL
          GROUP BY agent_id
        `);

        const results = [];
        for (const row of rows) {
          const weeksActive = Math.max(Number(row.weeks_active) || 0, 1 / 7);
          const features = {
            agent_id: row.agent_id,
            txn_per_week: Number((row.txn_count / weeksActive).toFixed(2)),
            avg_delay_hours: 2.0, // placeholder - see comment above
            reversal_rate: Number(row.reversal_rate) || 0,
            avg_topup_ngn: Number(row.avg_amount) || 0,
          };
          // eslint-disable-next-line no-await-in-loop
          const segment = await aiClient.agentSegments(features);
          results.push(segment);
        }
        return res.json({ agents: results, count: results.length });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}

module.exports = aiRoutes;
