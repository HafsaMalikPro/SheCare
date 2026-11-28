/**
 * Runs before the E2E API starts (chained in playwright.config.ts): a clean database from the committed
 * migrations, reference data only (no fake users), an empty Redis DB, and empty mail/storage folders.
 * Reads everything from the environment passed by Playwright (e2e/env.ts → apiEnv()).
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const backend = path.resolve(__dirname, '../../shecare-backend');
const env = process.env;
if (!/_e2e\b/.test(env.DATABASE_URL ?? '')) throw new Error(`Refusing to reset a non-E2E database: ${env.DATABASE_URL}`);

for (const dir of [env.MAIL_OUTBOX_DIR, env.STORAGE_LOCAL_ROOT]) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

// Same approach as the backend integration setup (test/setup/global-setup.ts): recreate the schema of the
// dedicated test database, then apply the committed migrations with the non-destructive `migrate deploy`.
const node = (script) => execFileSync(process.execPath, ['-e', script], { cwd: backend, env, stdio: 'inherit' });
node(`
  const { PrismaClient } = require('@prisma/client');
  (async () => {
    const prisma = new PrismaClient();
    await prisma.$executeRawUnsafe('DROP SCHEMA IF EXISTS public CASCADE');
    await prisma.$executeRawUnsafe('CREATE SCHEMA public');
    await prisma.$disconnect();
  })().catch((e) => { console.error(e); process.exit(1); });
`);
execFileSync(path.join(backend, 'node_modules/.bin/prisma'), ['migrate', 'deploy'], { cwd: backend, env, stdio: 'pipe' });

node(`
  const { PrismaClient } = require('@prisma/client');
  const Redis = require('ioredis');
  const { ensureReferenceData } = require('./dist.nosync/modules/reference/reference-data');
  (async () => {
    const prisma = new PrismaClient();
    await ensureReferenceData(prisma);
    await prisma.$disconnect();
    const redis = new Redis(process.env.REDIS_URL);
    await redis.flushdb();
    redis.disconnect();
  })().catch((e) => { console.error(e); process.exit(1); });
`);
