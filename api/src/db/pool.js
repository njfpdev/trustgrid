const { Pool } = require('pg');
const env = require('../config/env');

// Single shared pool. In tests, this module is bypassed in favor of an
// injected pg-mem pool (see test/helpers/testApp.js), so nothing here
// needs to know about the test environment.
const pool = new Pool({ connectionString: env.db.connectionString });

pool.on('error', (err) => {
  // eslint-disable-next-line no-console
  console.error('Unexpected error on idle Postgres client', err);
});

module.exports = pool;
