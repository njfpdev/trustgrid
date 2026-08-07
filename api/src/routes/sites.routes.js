const express = require('express');
const { z } = require('zod');
const { authenticate, requireRole, enforceSiteScope } = require('../middleware/auth');
const { ingestionLimiter } = require('../middleware/rateLimiter');

const readingRowSchema = z.object({
  meterId: z.string().min(1),
  timestamp: z.string().refine((v) => !Number.isNaN(Date.parse(v)), { message: 'timestamp must be a valid ISO date string' }),
  kwhProduced: z.number({ invalid_type_error: 'kwhProduced must be numeric' }).finite(),
  kwhConsumed: z.number({ invalid_type_error: 'kwhConsumed must be numeric' }).finite().default(0),
  tamperFlag: z.boolean().optional().default(false),
});

const batchSchema = z.object({
  readings: z.array(readingRowSchema).min(1, 'readings must be a non-empty array'),
});

const paymentSchema = z.object({
  customerId: z.string().min(1),
  amount: z.number().positive(),
  channel: z.string().min(1),
  agentId: z.string().optional().nullable(),
  status: z.enum(['pending', 'completed', 'failed', 'reversed']).optional().default('pending'),
});

const ticketSchema = z.object({
  faultType: z.string().min(1),
  technicianId: z.string().optional().nullable(),
});

const ticketPatchSchema = z.object({
  status: z.enum(['open', 'in_progress', 'closed']).optional(),
  technicianId: z.string().optional().nullable(),
  closedAt: z.string().optional().nullable(),
});

function sitesRoutes({ readingsModel, paymentsModel, ticketsModel, sitesModel }) {
  const router = express.Router();

  router.get(
    '/sites',
    authenticate,
    requireRole('operator', 'investor', 'regulator', 'admin'),
    async (req, res, next) => {
      try {
        const sites = await sitesModel.list();
        return res.json(sites);
      } catch (err) {
        return next(err);
      }
    }
  );

  router.post(
    '/sites/:siteId/readings',
    ingestionLimiter,
    authenticate,
    requireRole('operator', 'admin'),
    async (req, res, next) => {
      try {
        const parsed = batchSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: 'Malformed readings batch', details: parsed.error.issues });
        }
        const { siteId } = req.params;
        const rows = parsed.data.readings.map((r) => ({
          meterId: r.meterId,
          siteId,
          ts: r.timestamp,
          kwhProduced: r.kwhProduced,
          kwhConsumed: r.kwhConsumed,
          tamperFlag: r.tamperFlag,
        }));
        const inserted = await readingsModel.insertBatch(rows);
        return res.status(201).json({ inserted: inserted.length });
      } catch (err) {
        return next(err);
      }
    }
  );

  router.post(
    '/sites/:siteId/payments',
    authenticate,
    requireRole('agent', 'operator', 'admin'),
    async (req, res, next) => {
      try {
        const parsed = paymentSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: 'Malformed payment payload', details: parsed.error.issues });
        }
        const { siteId } = req.params;
        const payment = await paymentsModel.create({ siteId, ...parsed.data });
        return res.status(201).json(payment);
      } catch (err) {
        return next(err);
      }
    }
  );

  router.post(
    '/sites/:siteId/tickets',
    authenticate,
    requireRole('operator', 'admin'),
    async (req, res, next) => {
      try {
        const parsed = ticketSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: 'Malformed ticket payload', details: parsed.error.issues });
        }
        const { siteId } = req.params;
        const ticket = await ticketsModel.create({ siteId, ...parsed.data });
        return res.status(201).json(ticket);
      } catch (err) {
        return next(err);
      }
    }
  );

  router.patch(
    '/tickets/:ticketId',
    authenticate,
    requireRole('operator', 'admin'),
    async (req, res, next) => {
      try {
        const parsed = ticketPatchSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: 'Malformed ticket update', details: parsed.error.issues });
        }
        const fields = {};
        if (parsed.data.status) fields.status = parsed.data.status;
        if (parsed.data.technicianId !== undefined) fields.technician_id = parsed.data.technicianId;
        if (parsed.data.closedAt !== undefined) fields.closed_at = parsed.data.closedAt;
        const updated = await ticketsModel.update(req.params.ticketId, fields);
        if (!updated) return res.status(404).json({ error: 'Ticket not found' });
        return res.json(updated);
      } catch (err) {
        return next(err);
      }
    }
  );

  // Household/agent-facing summary: balance + recent usage. Core-platform
  // data (not AI-derived), so it lives here rather than proxying to the AI
  // service. household is restricted to its own site via enforceSiteScope.
  router.get(
    '/sites/:siteId/usage-summary',
    authenticate,
    requireRole('household', 'agent', 'operator', 'admin'),
    enforceSiteScope,
    async (req, res, next) => {
      try {
        const { siteId } = req.params;
        const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
        const readings = await readingsModel.listForSite(siteId, { since, limit: 5000 });
        const payments = await paymentsModel.listForSite(siteId);

        const totalConsumedKwh = readings.reduce((sum, r) => sum + Number(r.kwh_consumed || 0), 0);
        const completedPayments = payments.filter((p) => p.status === 'completed');
        const totalPaid = completedPayments.reduce((sum, p) => sum + Number(p.amount), 0);

        const dailyUsage = {};
        for (const r of readings) {
          const day = new Date(r.ts).toISOString().slice(0, 10);
          dailyUsage[day] = (dailyUsage[day] || 0) + Number(r.kwh_consumed || 0);
        }
        const usageSeries = Object.entries(dailyUsage)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([date, kwh]) => ({ date, kwh_consumed: Math.round(kwh * 100) / 100 }));

        return res.json({
          site_id: siteId,
          total_consumed_kwh_30d: Math.round(totalConsumedKwh * 100) / 100,
          total_paid_30d: totalPaid,
          estimated_balance: Math.round((totalPaid - totalConsumedKwh * 50) * 100) / 100,
          usage_series: usageSeries,
        });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}

module.exports = { sitesRoutes, enforceSiteScope };
