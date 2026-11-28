import { execSync } from 'child_process';
import { PrismaClient } from '@prisma/client';
import Redis from 'ioredis';

/** Fresh schema from committed migrations (also proves migrations apply to an empty database), then reference data. */
export default async function globalSetup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgresql://shecare:shecare_local_dev@localhost:5432/shecare_app_test?schema=public';
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  await prisma.$executeRawUnsafe('DROP SCHEMA IF EXISTS public CASCADE');
  await prisma.$executeRawUnsafe('CREATE SCHEMA public');
  await prisma.$disconnect();
  execSync('npx prisma migrate deploy', { env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  const { ensureReferenceData } = await import('../../src/modules/reference/reference-data');
  const seeded = new PrismaClient({ datasources: { db: { url } } });
  await ensureReferenceData(seeded);
  await seeded.$disconnect();
  const redis = new Redis(process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/6');
  await redis.flushdb();
  redis.disconnect();
}
