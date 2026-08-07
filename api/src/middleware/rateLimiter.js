const rateLimit = require('express-rate-limit');

// Per-device rate limiting on the ingestion endpoint. Keyed by meterId in the
// request body when present, falling back to IP. In-memory store is fine for
// a single-instance deployment; swap the `store` option for a Redis-backed
// store (rate-limit-redis) behind a load balancer.
const ingestionLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120, // generous ceiling for 15-minute interval batches from many meters
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const firstMeter = Array.isArray(req.body?.readings) && req.body.readings[0]
      ? req.body.readings[0].meterId
      : null;
    return firstMeter || req.ip;
  },
  message: { error: 'Too many ingestion requests from this device, slow down.' },
});

module.exports = { ingestionLimiter };
