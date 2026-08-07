const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, seedUser, seedSite, login } = require('./helpers/serverHarness');
const paymentsModel = require('../src/models/payments');

test('payment-to-activation flow: agent records payment, it transitions pending -> completed', async (t) => {
  const { baseUrl, pool, stop } = await startTestServer();
  t.after(stop);

  const site = await seedSite(pool);
  await seedUser(pool, { email: 'agent@trustgrid.test', password: 'password123', role: 'agent', agentId: 'AGT-1' });
  const { token } = await login(baseUrl, 'agent@trustgrid.test', 'password123');

  const createRes = await fetch(`${baseUrl}/api/sites/${site.site_id}/payments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ customerId: 'CUST-1', amount: 2500, channel: 'ussd', agentId: 'AGT-1' }),
  });
  const payment = await createRes.json();
  assert.equal(createRes.status, 201);
  assert.equal(payment.status, 'pending');

  // Simulate the payment gateway confirming the transaction (webhook), which
  // in production is a separate internal call, not agent-triggered.
  const model = paymentsModel(pool);
  const updated = await model.updateStatus(payment.payment_id, 'completed');
  assert.equal(updated.status, 'completed');

  const { rows } = await pool.query('SELECT * FROM payments WHERE payment_id = $1', [payment.payment_id]);
  assert.equal(rows[0].status, 'completed');
  assert.equal(Number(rows[0].amount), 2500);
});

test('payment-to-activation flow: household role cannot record a payment (agent/operator/admin only)', async (t) => {
  const { baseUrl, pool, stop } = await startTestServer();
  t.after(stop);

  const site = await seedSite(pool);
  await seedUser(pool, { email: 'household2@trustgrid.test', password: 'password123', role: 'household', siteId: site.site_id });
  const { token } = await login(baseUrl, 'household2@trustgrid.test', 'password123');

  const res = await fetch(`${baseUrl}/api/sites/${site.site_id}/payments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ customerId: 'CUST-2', amount: 1000, channel: 'ussd' }),
  });
  assert.equal(res.status, 403);
});
