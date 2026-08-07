const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, seedUser, seedSite, seedMeter, login } = require('./helpers/serverHarness');

test('ingestion: accepts a valid batch of readings', async (t) => {
  const { baseUrl, pool, stop } = await startTestServer();
  t.after(stop);

  const site = await seedSite(pool);
  const meter = await seedMeter(pool, site.site_id);
  await seedUser(pool, { email: 'op@trustgrid.test', password: 'password123', role: 'operator' });
  const { token, status: loginStatus } = await login(baseUrl, 'op@trustgrid.test', 'password123');
  assert.equal(loginStatus, 200);

  const res = await fetch(`${baseUrl}/api/sites/${site.site_id}/readings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      readings: [
        { meterId: meter.meter_id, timestamp: new Date().toISOString(), kwhProduced: 1.2, kwhConsumed: 0.8 },
        { meterId: meter.meter_id, timestamp: new Date().toISOString(), kwhProduced: 1.3, kwhConsumed: 0.9 },
      ],
    }),
  });
  const body = await res.json();
  assert.equal(res.status, 201);
  assert.equal(body.inserted, 2);
});

test('ingestion: rejects a malformed batch with 400', async (t) => {
  const { baseUrl, pool, stop } = await startTestServer();
  t.after(stop);

  const site = await seedSite(pool);
  await seedUser(pool, { email: 'op2@trustgrid.test', password: 'password123', role: 'operator' });
  const { token } = await login(baseUrl, 'op2@trustgrid.test', 'password123');

  const res = await fetch(`${baseUrl}/api/sites/${site.site_id}/readings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      readings: [
        { meterId: 'mtr-1', timestamp: 'not-a-date', kwhProduced: 'oops' },
      ],
    }),
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.ok(body.error);
});

test('ingestion: rejects an empty batch with 400', async (t) => {
  const { baseUrl, pool, stop } = await startTestServer();
  t.after(stop);

  const site = await seedSite(pool);
  await seedUser(pool, { email: 'op3@trustgrid.test', password: 'password123', role: 'operator' });
  const { token } = await login(baseUrl, 'op3@trustgrid.test', 'password123');

  const res = await fetch(`${baseUrl}/api/sites/${site.site_id}/readings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ readings: [] }),
  });
  assert.equal(res.status, 400);
});
