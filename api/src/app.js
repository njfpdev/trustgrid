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

const usersModel = require('./models/users');
const sitesModel = require('./models/sites');
const metersModel = require('./models/meters');
const readingsModel = require('./models/readings');
const paymentsModel = require('./models/payments');
const ticketsModel = require('./models/tickets');
const auditAnchorsModel = require('./models/auditAnchors');
const pendingReviewsModel = require('./models/pendingReviews');

const errorHandler = require('./middleware/errorHandler');

/**
 * Builds the Express app with a specific pg Pool injected. Production uses
 * the real Postgres pool (server.js); tests inject a pg-mem pool so the full
 * route/middleware stack runs against something in-memory and fast.
 */
function createApp(pool) {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.corsOrigin }));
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
  };

  app.use('/', healthRoutes());
  app.use('/api', authRoutes(models));
  app.use('/api', sitesRoutes(models));
  app.use('/api', aiRoutes(models));
  app.use('/api', reportsRoutes(models));
  app.use('/api', auditRoutes(models));
  app.use('/api', reviewsRoutes(models));

  app.use((req, res) => res.status(404).json({ error: 'Not found' }));
  app.use(errorHandler);

  return app;
}

module.exports = { createApp };
