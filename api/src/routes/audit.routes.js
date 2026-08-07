const express = require('express');
const { authenticate, requireRole } = require('../middleware/auth');
const { buildMerkleTree } = require('../services/merkle');
const { anchorToLedger } = require('../services/auditAnchor');

function auditRoutes({ pool, auditAnchorsModel }) {
  const router = express.Router();

  router.post('/audit/anchor', authenticate, requireRole('operator', 'admin'), async (req, res, next) => {
    try {
      const { siteId = null, period = new Date().toISOString().slice(0, 10) } = req.body || {};

      const readingsQuery = siteId
        ? pool.query('SELECT * FROM readings WHERE site_id = $1 AND ts::date = $2::date', [siteId, period])
        : pool.query('SELECT * FROM readings WHERE ts::date = $1::date', [period]);
      const paymentsQuery = siteId
        ? pool.query('SELECT * FROM payments WHERE site_id = $1 AND created_at::date = $2::date', [siteId, period])
        : pool.query('SELECT * FROM payments WHERE created_at::date = $1::date', [period]);

      const [readingsRes, paymentsRes] = await Promise.all([readingsQuery, paymentsQuery]);
      const finalisedRecords = [...readingsRes.rows, ...paymentsRes.rows];

      const { root, leaves } = buildMerkleTree(finalisedRecords);
      const { chainTxRef } = await anchorToLedger(root);

      const anchor = await auditAnchorsModel.create({ siteId, period, merkleRoot: root, chainTxRef });

      return res.status(201).json({ ...anchor, record_count: leaves.length });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}

module.exports = auditRoutes;
