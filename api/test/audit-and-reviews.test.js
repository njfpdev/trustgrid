const { test } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer, seedUser, seedSite, seedMeter, login } = require('./helpers/serverHarness');

test('audit anchor: produces a merkle root and persists it', async (t) => {
  const { baseUrl, pool, stop } = await startTestServer();
  t.after(stop);

  const site = await seedSite(pool);
  const meter = await seedMeter(pool, site.site_id);
  await seedUser(pool, { email: 'admin@trustgrid.test', password: 'password123', role: 'admin' });
  const { token } = await login(baseUrl, 'admin@trustgrid.test', 'password123');

  await fetch(`${baseUrl}/api/sites/${site.site_id}/readings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      readings: [{ meterId: meter.meter_id, timestamp: new Date().toISOString(), kwhProduced: 2.1, kwhConsumed: 1.1 }],
    }),
  });

  const today = new Date().toISOString().slice(0, 10);
  const res = await fetch(`${baseUrl}/api/audit/anchor`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ siteId: site.site_id, period: today }),
  });
  const body = await res.json();
  assert.equal(res.status, 201);
  assert.match(body.merkle_root, /^[0-9a-f]{64}$/);
  assert.equal(body.record_count, 1);
});

test('pending review queue: only operator/admin can see it, approval is a distinct logged action', async (t) => {
  const { baseUrl, pool, stop } = await startTestServer();
  t.after(stop);

  const pendingReviewsModel = require('../src/models/pendingReviews')(pool);
  const item = await pendingReviewsModel.create({
    kind: 'executive_brief',
    siteId: null,
    payload: { text: 'Draft brief', status: 'draft_pending_human_review' },
  });

  await seedUser(pool, { email: 'investor@trustgrid.test', password: 'password123', role: 'investor' });
  const { token: investorToken } = await login(baseUrl, 'investor@trustgrid.test', 'password123');
  const investorRes = await fetch(`${baseUrl}/api/reviews`, { headers: { Authorization: `Bearer ${investorToken}` } });
  assert.equal(investorRes.status, 403, 'investor must never see the raw review queue');

  await seedUser(pool, { email: 'operator@trustgrid.test', password: 'password123', role: 'operator' });
  const { token: opToken } = await login(baseUrl, 'operator@trustgrid.test', 'password123');

  const listRes = await fetch(`${baseUrl}/api/reviews`, { headers: { Authorization: `Bearer ${opToken}` } });
  const list = await listRes.json();
  assert.equal(listRes.status, 200);
  assert.equal(list.length, 1);
  assert.equal(list[0].status, 'draft_pending_human_review');

  const approveRes = await fetch(`${baseUrl}/api/reviews/${item.review_id}/approve`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${opToken}` },
  });
  const approved = await approveRes.json();
  assert.equal(approveRes.status, 200);
  assert.equal(approved.status, 'approved');
  assert.ok(approved.reviewed_by, 'approval must be logged against a specific user, not automatic');
});
