/**
 * Seeds the dedicated LOAD database (refuses any other): reference data, N synthetic members created through the
 * app's own AccountService (same rows as a real sign-up), each verified with ~60 realistic records and one live
 * session whose token is written to qa/load/tokens.json. Tokens are stored only as SHA-256 hashes, like real sessions.
 *   source qa/env.load.sh && node qa/load/seed-load.cjs 1000
 */
const { createHash, randomBytes } = require('crypto');
const { writeFileSync } = require('fs');
const { resolve } = require('path');

const backend = resolve(__dirname, '../../shecare-backend');
const { PrismaClient } = require(`${backend}/node_modules/@prisma/client`);
const argon2 = require(`${backend}/node_modules/argon2`);
const { AccountService } = require(`${backend}/dist.nosync/modules/users/account.service`);
const { ensureReferenceData } = require(`${backend}/dist.nosync/modules/reference/reference-data`);

const N = Number(process.argv[2] ?? 1000);
if (!/_load\b/.test(process.env.DATABASE_URL ?? '')) throw new Error(`Refusing to seed a non-load database: ${process.env.DATABASE_URL}`);
const sha256 = (t) => createHash('sha256').update(t).digest('hex');
const day = (n) => new Date(Date.UTC(2026, 10, 25) - n * 86_400_000);

(async () => {
  const prisma = new PrismaClient();
  await ensureReferenceData(prisma);
  const accounts = new AccountService(prisma, { all: async () => ({}) });
  const passwordHash = await argon2.hash('Load-test only passphrase 2026', { type: argon2.argon2id });
  const defs = await prisma.symptomDefinition.findMany({ select: { id: true } });
  const tokens = [];
  for (let i = 0; i < N; i++) {
    const email = `load-${String(i).padStart(4, '0')}@load.shecare.test`;
    const token = randomBytes(32).toString('base64url');
    await prisma.$transaction(async (tx) => {
      const u = await accounts.createAccount(tx, { email, passwordHash, timezone: 'Europe/London' });
      await tx.user.update({ where: { id: u.id }, data: { emailVerifiedAt: new Date(), onboardingCompletedAt: new Date(), onboardingStep: 'done' } });
      await tx.userModuleSetting.updateMany({ where: { userId: u.id, module: { in: ['cycle', 'symptoms', 'mood', 'sleep'] } }, data: { enabled: true } });
      const now = new Date();
      await tx.authSession.create({ data: { userId: u.id, tokenHash: sha256(token), deviceLabel: 'k6 load test', userAgent: 'k6', createdAt: now, lastSeenAt: now, rotatedAt: now, idleExpiresAt: new Date(Date.now() + 6 * 3600_000), absoluteExpiresAt: new Date(Date.now() + 7 * 86_400_000) } });
      // ~60 records: 6 periods (irregular), 20 moods, 20 sleep logs, 15 symptoms.
      let start = 6;
      for (let p = 0; p < 6; p++) { start += 27 + ((i + p) % 12); await tx.periodEntry.create({ data: { ownerUserId: u.id, startDate: day(start), endDate: day(start - 4), timezone: 'Europe/London' } }); }
      await tx.moodLog.createMany({ data: Array.from({ length: 20 }, (_, k) => ({ ownerUserId: u.id, localDate: day(k), timezone: 'Europe/London', mood: 1 + ((i + k) % 5) })) });
      await tx.sleepLog.createMany({ data: Array.from({ length: 20 }, (_, k) => ({ ownerUserId: u.id, localDate: day(k), timezone: 'Europe/London', durationMinutes: 360 + ((i + k) % 6) * 15, quality: 1 + (k % 5) })) });
      await tx.symptomLog.createMany({ data: Array.from({ length: 15 }, (_, k) => ({ ownerUserId: u.id, symptomDefinitionId: defs[(i + k) % defs.length].id, localDate: day(k * 2), timezone: 'Europe/London', severity: 1 + (k % 5) })) });
      tokens.push({ email, userId: u.id, token });
    }, { timeout: 60_000 });
    if ((i + 1) % 100 === 0) console.warn(`seeded ${i + 1}/${N}`);
  }
  writeFileSync(resolve(__dirname, 'tokens.json'), JSON.stringify(tokens));
  await prisma.$disconnect();
})().catch((e) => { console.error(e); process.exit(1); });
