const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const env = require('./config/env');

const healthRoutes = require('./routes/health.routes');
const authRoutes = require('./routes/auth.routes');
const { sitesRoutes } = require('./routes/sites.routes');
const aiRoutes = require('./routes/ai.routes');
const reportsRoutes = require('./routes/reports.routes');
const auditRoutes = require('./routes/audit.routes');
const reviewsRoutes = require('./routes/reviews.routes');
const siteDetailRoutes = require('./routes/siteDetail.routes');

const usersModel = require('./models/users');
const sitesModel = require('./models/sites');
const metersModel = require('./models/meters');
const readingsModel = require('./models/readings');
const paymentsModel = require('./models/payments');
const ticketsModel = require('./models/tickets');
const auditAnchorsModel = require('./models/auditAnchors');
const pendingReviewsModel = require('./models/pendingReviews');
const pvConfigsModel = require('./models/pvConfigs');
const batteryConfigsModel = require('./models/batteryConfigs');
const equipmentAssetsModel = require('./models/equipmentAssets');

const errorHandler = require('./middleware/errorHandler');

/**
 * Builds the Express app with a specific pg Pool injected. Production uses
 * the real Postgres pool (server.js); tests inject a pg-mem pool so the full
 * route/middleware stack runs against something in-memory and fast.
 */
function createApp(pool) {
  const app = express();

  app.use(helmet());
  // corsOrigin may be a comma-separated list (e.g. the local dev origin
  // plus a public demo deployment's origin); cors() accepts an array or
  // a validator function, so split it once here rather than only ever
  // trusting a single static origin.
  const allowedOrigins = env.corsOrigin.split(',').map((o) => o.trim()).filter(Boolean);
  app.use(cors({
    origin: allowedOrigins.length > 1 ? allowedOrigins : allowedOrigins[0],
  }));
  // Chrome's Private Network Access check: when a page served over HTTPS
  // (e.g. the Vercel-hosted dashboard) calls a private-network address
  // (localhost, here, during this local demo deployment), the browser
  // sends a preflight requesting this header before it will allow the
  // real request through. Without it, the request hangs/blocks silently
  // rather than failing with a clear CORS error.
  app.use((req, res, next) => {
    if (req.headers['access-control-request-private-network']) {
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
    next();
  });
  app.use(express.json({ limit: '2mb' }));
  if (env.nodeEnv !== 'test') {
    app.use(morgan('tiny'));
  }

  const models = {
    pool,
    usersModel: usersModel(pool),
    sitesModel: sitesModel(pool),
    metersModel: metersModel(pool),
    readingsModel: readingsModel(pool),
    paymentsModel: paymentsModel(pool),
    ticketsModel: ticketsModel(pool),
    auditAnchorsModel: auditAnchorsModel(pool),
    pendingReviewsModel: pendingReviewsModel(pool),
    pvConfigsModel: pvConfigsModel(pool),
    batteryConfigsModel: batteryConfigsModel(pool),
    equipmentAssetsModel: equipmentAssetsModel(pool),
  };

  app.use('/', healthRoutes());
  app.use('/api', authRoutes(models));
  app.use('/api', sitesRoutes(models));
  app.use('/api', aiRoutes(models));
  app.use('/api', reportsRoutes(models));
  app.use('/api', auditRoutes(models));
  app.use('/api', reviewsRoutes(models));
  app.use('/api', siteDetailRoutes(models));

  app.use((req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
