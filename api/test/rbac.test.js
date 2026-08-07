const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, seedUser, seedSite, login } = require('./helpers/serverHarness');

test('rbac: household role gets 403 on ingestion (operator-only route)', async (t) => {
  const { baseUrl, pool, stop } = await startTestServer();
  t.after(stop);

  const site = await seedSite(pool);
  await seedUser(pool, {
    email: 'household@trustgrid.test',
    password: 'password123',
    role: 'household',
    siteId: site.site_id,
  });
  const { token } = await login(baseUrl, 'household@trustgrid.test', 'password123');

  const res = await fetch(`${baseUrl}/api/sites/${site.site_id}/readings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ readings: [{ meterId: 'm1', timestamp: new Date().toISOString(), kwhProduced: 1 }] }),
  });
  assert.equal(res.status, 403);
});

test('rbac: regulator role gets 403 on audit anchor (operator/admin-only route)', async (t) => {
  const { baseUrl, pool, stop } = await startTestServer();
  t.after(stop);

  await seedUser(pool, { email: 'regulator@trustgrid.test', password: 'password123', role: 'regulator' });
  const { token } = await login(baseUrl, 'regulator@trustgrid.test', 'password123');

  const res = await fetch(`${baseUrl}/api/audit/anchor`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({}),
  });
  assert.equal(res.status, 403);
});

test('rbac: unauthenticated request gets 401, not 403', async (t) => {
  const { baseUrl, stop } = await startTestServer();
  t.after(stop);

  const res = await fetch(`${baseUrl}/api/reports/qamf`);
  assert.equal(res.status, 401);
});

test('rbac: regulator IS permitted on qamf report (positive control)', async (t) => {
  const { baseUrl, pool, stop } = await startTestServer();
  t.after(stop);

  await seedUser(pool, { email: 'reg2@trustgrid.test', password: 'password123', role: 'regulator' });
  const { token } = await login(baseUrl, 'reg2@trustgrid.test', 'password123');

  const res = await fetch(`${baseUrl}/api/reports/qamf`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  assert.equal(res.status, 200);
});

test('rbac: GET /api/sites is available to operator, not to household', async (t) => {
  const { baseUrl, pool, stop } = await startTestServer();
  t.after(stop);
  const { seedSite } = require('./helpers/serverHarness');
  await seedSite(pool, { name: 'Site A' });

  await seedUser(pool, { email: 'op9@trustgrid.test', password: 'password123', role: 'operator' });
  const { token: opToken } = await login(baseUrl, 'op9@trustgrid.test', 'password123');
  const opRes = await fetch(`${baseUrl}/api/sites`, { headers: { Authorization: `Bearer ${opToken}` } });
  assert.equal(opRes.status, 200);
  const sites = await opRes.json();
  assert.equal(sites.length, 1);

  await seedUser(pool, { email: 'hh9@trustgrid.test', password: 'password123', role: 'household' });
  const { token: hhToken } = await login(baseUrl, 'hh9@trustgrid.test', 'password123');
  const hhRes = await fetch(`${baseUrl}/api/sites`, { headers: { Authorization: `Bearer ${hhToken}` } });
  assert.equal(hhRes.status, 403);
});
