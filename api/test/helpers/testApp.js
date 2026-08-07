const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { newDb, DataType } = require('pg-mem');
const { createApp } = require('../../src/app');

/**
 * Spins up an in-memory Postgres-compatible database (pg-mem) migrated with
 * the real schema, and wraps it with the same createApp() factory used in
 * production. This lets integration tests exercise the full HTTP/middleware
 * stack without a real Postgres/TimescaleDB instance.
 */
function buildTestPool() {
  const db = newDb({ autoCreateForeignKeyIndices: true });

  db.public.registerFunction({
    name: 'uuid_generate_v4',
    returns: DataType.uuid,
    implementation: () => crypto.randomUUID(),
    impure: true,
  });

  // TimescaleDB's create_hypertable() has no meaning in-memory; stub it as a
  // no-op so the shared migration file can run unmodified.
  db.public.registerFunction({
    name: 'create_hypertable',
    args: [DataType.text, DataType.text],
    returns: DataType.text,
    implementation: () => 'ok',
    impure: true,
  });

  const migrationPath = path.join(__dirname, '../../src/db/migrations/001_init.sql');
  let sql = fs.readFileSync(migrationPath, 'utf8');
  // pg-mem doesn't implement real extensions; the functions above cover
  // what the schema actually needs, so drop the CREATE EXTENSION lines.
  sql = sql
    .split('\n')
    .filter((line) => !line.trim().startsWith('CREATE EXTENSION') && !line.trim().startsWith('SELECT create_hypertable'))
    .join('\n');

  db.public.none(sql);

  const { Pool } = db.adapters.createPg();
  return new Pool();
}

async function buildTestApp() {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test-secret';
  const pool = buildTestPool();
  const app = createApp(pool);
  return { app, pool };
}

module.exports = { buildTestApp, buildTestPool };
