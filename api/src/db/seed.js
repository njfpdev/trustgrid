/**
 * Seeds one demo user per role plus a demo site/meter, for local dev and
 * for walking through the Phase 5 integration checklist against a real
 * Postgres (docker compose up, then `npm run seed` from api/).
 *
 * All demo passwords are `password123` - change or remove before any
 * shared/production use.
 */
const pool = require('./pool');
const usersModel = require('../models/users');
const sitesModel = require('../models/sites');
const metersModel = require('../models/meters');
const { hashPassword } = require('../utils/password');

async function seed() {
  const users = usersModel(pool);
  const sites = sitesModel(pool);
  const meters = metersModel(pool);

  const site = await sites.create({
    name: 'Kaduna North Demo Site',
    capacityKw: 25,
    commissioningDate: '2024-01-01',
    location: '10.5,7.4',
  });
  const meter = await meters.create({
    siteId: site.site_id,
    serialNumber: 'MTR-DEMO-0001',
    nemsaCertified: true,
    installDate: '2024-01-01',
  });

  const demoUsers = [
    { email: 'household@trustgrid.demo', role: 'household', siteId: site.site_id, customerId: 'CUST-DEMO-1' },
    { email: 'agent@trustgrid.demo', role: 'agent', agentId: 'AGT-DEMO-1' },
    { email: 'operator@trustgrid.demo', role: 'operator' },
    { email: 'regulator@trustgrid.demo', role: 'regulator' },
    { email: 'investor@trustgrid.demo', role: 'investor' },
    { email: 'admin@trustgrid.demo', role: 'admin' },
  ];

  for (const u of demoUsers) {
    const passwordHash = await hashPassword('password123');
    await users.create({ ...u, passwordHash });
  }

  console.log(`Seeded site ${site.site_id} with meter ${meter.meter_id} and ${demoUsers.length} demo users.`);
  console.log('All demo passwords: password123');
  await pool.end();
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
