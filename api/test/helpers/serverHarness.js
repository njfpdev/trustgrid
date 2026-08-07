const http = require('http');
const { buildTestApp } = require('./testApp');
const { hashPassword } = require('../../src/utils/password');
const usersModel = require('../../src/models/users');
const sitesModel = require('../../src/models/sites');
const metersModel = require('../../src/models/meters');

async function startTestServer() {
  const { app, pool } = await buildTestApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function stop() {
    await new Promise((resolve) => server.close(resolve));
    await pool.end();
  }

  return { baseUrl, pool, stop };
}

async function seedUser(pool, { email, password, role, siteId = null, customerId = null, agentId = null }) {
  const model = usersModel(pool);
  const passwordHash = await hashPassword(password);
  return model.create({ email, passwordHash, role, siteId, customerId, agentId });
}

async function seedSite(pool, overrides = {}) {
  const model = sitesModel(pool);
  return model.create({
    name: overrides.name || 'Test Site',
    capacityKw: overrides.capacityKw || 10,
    commissioningDate: overrides.commissioningDate || '2024-01-01',
    location: overrides.location || 'Kaduna, NG',
  });
}

async function seedMeter(pool, siteId, overrides = {}) {
  const model = metersModel(pool);
  return model.create({
    siteId,
    serialNumber: overrides.serialNumber || `MTR-${Math.random().toString(36).slice(2, 8)}`,
    nemsaCertified: overrides.nemsaCertified ?? true,
    installDate: overrides.installDate || '2024-01-01',
  });
}

async function login(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const body = await res.json();
  return { status: res.status, token: body.token, body };
}

module.exports = { startTestServer, seedUser, seedSite, seedMeter, login };
