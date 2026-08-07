const { createApp } = require('./app');
const pool = require('./db/pool');
const env = require('./config/env');

const app = createApp(pool);

app.listen(env.port, () => {
  // eslint-disable-next-line no-console
  console.log(`TrustGrid API listening on port ${env.port} (${env.nodeEnv})`);
});
