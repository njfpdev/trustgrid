require('dotenv').config();

function required(name, fallback) {
  const v = process.env[name] ?? fallback;
  return v;
}

module.exports = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: parseInt(process.env.PORT || '4000', 10),
  jwtSecret: required('JWT_SECRET', 'dev-insecure-secret-change-me'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  aiServiceBaseUrl: process.env.AI_SERVICE_BASE_URL || 'http://localhost:8000',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  db: {
    connectionString: process.env.DATABASE_URL ||
      'postgres://trustgrid:trustgrid@localhost:5432/trustgrid',
  },
  anchorProvider: process.env.ANCHOR_PROVIDER || 'db-only',
};
