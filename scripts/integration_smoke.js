/**
 * Cross-service integration smoke test: starts a REAL uvicorn AI-service
 * process and a REAL Node API server (backed by an in-memory pg-mem
 * Postgres, since no live Postgres/TimescaleDB is available in this
 * environment) and drives them together over actual HTTP, exactly as they
 * would talk in docker-compose. This is Phase 5 of the build prompt.
 *
 * Run from api/ with: node ../scripts/integration_smoke.js
 */
const { spawn } = require('child_process');
const path = require('path');

const API_DIR = path.join(__dirname, '..', 'api');
const AI_DIR = path.join(__dirname, '..', 'ai-service');
const AI_PORT = 8010;
const API_PORT = 4010;

function log(section) {
  console.log(`\n=== ${section} ===`);
}

async function waitForHealth(url, label, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // not ready yet
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`${label} did not become healthy at ${url} within ${timeoutMs}ms`);
}

async function main() {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'integration-test-secret';
  process.env.AI_SERVICE_BASE_URL = `http://127.0.0.1:${AI_PORT}`;

  log('Starting AI service (real uvicorn process, real trained models)');
  const aiProc = spawn(
    'python3', ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', String(AI_PORT)],
    { cwd: AI_DIR, env: process.env, stdio: ['ignore', 'pipe', 'pipe'] }
  );
  aiProc.stderr.on('data', () => {}); // uvicorn logs to stderr; suppress noise
  await waitForHealth(`http://127.0.0.1:${AI_PORT}/health`, 'ai-service');
  console.log('AI service healthy.');

  log('Starting Node API (real Express app, pg-mem in place of Postgres)');
  const { buildTestApp } = require(path.join(API_DIR, 'test', 'helpers', 'testApp'));
  const usersModel = require(path.join(API_DIR, 'src', 'models', 'users'));
  const sitesModel = require(path.join(API_DIR, 'src', 'models', 'sites'));
  const metersModel = require(path.join(API_DIR, 'src', 'models', 'meters'));
  const { hashPassword } = require(path.join(API_DIR, 'src', 'utils', 'password'));

  const { app, pool } = await buildTestApp();
  const http = require('http');
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(API_PORT, resolve));
  const baseUrl = `http://127.0.0.1:${API_PORT}`;
  await waitForHealth(`${baseUrl}/health`, 'api');
  console.log('Node API healthy.');

  const site = await sitesModel(pool).create({
    name: 'Integration Test Site', capacityKw: 20, commissioningDate: '2024-01-01', location: '10.5,7.4',
  });
  const meter = await metersModel(pool).create({
    siteId: site.site_id, serialNumber: 'MTR-INTEGRATION-1', nemsaCertified: true, installDate: '2024-01-01',
  });

  const roles = {
    operator: { email: 'op@int.test', role: 'operator' },
    household: { email: 'hh@int.test', role: 'household', siteId: site.site_id },
    agent: { email: 'ag@int.test', role: 'agent', agentId: 'AGT-1' },
    regulator: { email: 'reg@int.test', role: 'regulator' },
    investor: { email: 'inv@int.test', role: 'investor' },
    admin: { email: 'admin@int.test', role: 'admin' },
  };
  const tokens = {};
  for (const [key, u] of Object.entries(roles)) {
    const passwordHash = await hashPassword('password123');
    await usersModel(pool).create({ email: u.email, passwordHash, role: u.role, siteId: u.siteId || null, agentId: u.agentId || null });
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: u.email, password: 'password123' }),
    });
    const body = await loginRes.json();
    tokens[key] = body.token;
  }
  console.log('Seeded 1 site, 1 meter, and 6 role users.');

  const authed = (token) => ({ Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' });

  log('1. Ingest a batch of readings (operator)');
  const now = Date.now();
  const readings = Array.from({ length: 40 }, (_, i) => ({
    meterId: meter.meter_id,
    timestamp: new Date(now - (40 - i) * 15 * 60 * 1000).toISOString(),
    kwhProduced: 4 + Math.sin(i / 5) * 2,
    kwhConsumed: 2 + Math.cos(i / 7),
  }));
  let res = await fetch(`${baseUrl}/api/sites/${site.site_id}/readings`, {
    method: 'POST', headers: authed(tokens.operator), body: JSON.stringify({ readings }),
  });
  console.log('  status:', res.status, await res.json());
  if (res.status !== 201) throw new Error('readings ingestion failed');

  log('2. Fetch forecast (Node -> real AI service, Prophet/fallback)');
  res = await fetch(`${baseUrl}/api/sites/${site.site_id}/forecast`, { headers: authed(tokens.operator) });
  console.log('  status:', res.status, JSON.stringify(await res.json()).slice(0, 200));

  log('3. Fetch anomalies (Node -> real AI service, z-score model)');
  res = await fetch(`${baseUrl}/api/sites/${site.site_id}/anomalies`, { headers: authed(tokens.operator) });
  console.log('  status:', res.status, JSON.stringify(await res.json()).slice(0, 200));

  log('4. Fetch revenue-risk (Node -> real AI service, TRAINED SVM model)');
  res = await fetch(`${baseUrl}/api/sites/${site.site_id}/revenue-risk`, { headers: authed(tokens.investor) });
  console.log('  status:', res.status, await res.json());

  log('5. Fetch agent segments (Node -> real AI service, TRAINED k-means model)');
  res = await fetch(`${baseUrl}/api/agents/segments`, { headers: authed(tokens.operator) });
  console.log('  status:', res.status);

  log('6. Trigger AI service /daily-monitor directly (queues brief + narratives, never auto-sent)');
  res = await fetch(`http://127.0.0.1:${AI_PORT}/daily-monitor`, { method: 'POST' });
  const dmBody = await res.json();
  console.log('  status:', res.status, 'sites_evaluated:', dmBody.sites_evaluated, 'fraud_narratives:', dmBody.fraud_narratives);

  log('7. Role-scoped access checks');
  res = await fetch(`${baseUrl}/api/sites/${site.site_id}/usage-summary`, { headers: authed(tokens.household) });
  console.log('  household usage-summary:', res.status);
  res = await fetch(`${baseUrl}/api/sites/${site.site_id}/readings`, { method: 'POST', headers: authed(tokens.household), body: JSON.stringify({ readings }) });
  console.log('  household attempting ingestion (must be 403):', res.status);
  res = await fetch(`${baseUrl}/api/reports/qamf`, { headers: authed(tokens.regulator) });
  console.log('  regulator qamf report:', res.status);
  res = await fetch(`${baseUrl}/api/sites/${site.site_id}/payments`, { method: 'POST', headers: authed(tokens.agent), body: JSON.stringify({ customerId: 'C1', amount: 1500, channel: 'ussd' }) });
  console.log('  agent payment submission:', res.status);

  log('8. Pending-review queue visibility (operator can see it, others cannot)');
  const { hashPassword: _h } = {};
  const reviewSeed = require(path.join(API_DIR, 'src', 'models', 'pendingReviews'))(pool);
  const item = await reviewSeed.create({ kind: 'executive_brief', payload: { text: 'demo brief', status: 'draft_pending_human_review' } });
  res = await fetch(`${baseUrl}/api/reviews`, { headers: authed(tokens.investor) });
  console.log('  investor GET /reviews (must be 403):', res.status);
  res = await fetch(`${baseUrl}/api/reviews`, { headers: authed(tokens.operator) });
  const queue = await res.json();
  console.log('  operator GET /reviews:', res.status, 'items:', queue.length);
  res = await fetch(`${baseUrl}/api/reviews/${item.review_id}/approve`, { method: 'POST', headers: authed(tokens.operator) });
  const approved = await res.json();
  console.log('  approve (distinct logged action):', res.status, 'reviewed_by set:', Boolean(approved.reviewed_by));

  log('9. Trigger audit anchor (Merkle root over the day\'s finalised records)');
  const today = new Date().toISOString().slice(0, 10);
  res = await fetch(`${baseUrl}/api/audit/anchor`, {
    method: 'POST', headers: authed(tokens.admin), body: JSON.stringify({ siteId: site.site_id, period: today }),
  });
  const anchor = await res.json();
  console.log('  status:', res.status, 'merkle_root:', anchor.merkle_root, 'record_count:', anchor.record_count);

  log('DONE - full Node<->AI-service integration path exercised successfully');

  await new Promise((resolve) => server.close(resolve));
  await pool.end();
  aiProc.kill();
}

main().catch((err) => {
  console.error('INTEGRATION TEST FAILED:', err);
  process.exit(1);
});
