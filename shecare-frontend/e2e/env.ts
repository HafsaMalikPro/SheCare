import { resolve } from 'path';

/** Isolated E2E stack: its own ports, database, Redis DB, file storage and mail outbox. */
const webPort = Number(process.env.E2E_WEB_PORT ?? 3100);
const apiPort = Number(process.env.E2E_API_PORT ?? 4100);
const dataDir = resolve(__dirname, '../test-results/e2e-data');

export const E2E = {
  webPort,
  apiPort,
  webUrl: `http://localhost:${webPort}`,
  apiUrl: `http://localhost:${apiPort}`,
  databaseUrl: process.env.E2E_DATABASE_URL ?? 'postgresql://shecare:shecare_local_dev@localhost:5432/shecare_app_e2e?schema=public',
  redisUrl: process.env.E2E_REDIS_URL ?? 'redis://localhost:6379/7',
  distDir: '.next-e2e.nosync',
  dataDir,
  outboxDir: resolve(dataDir, 'mail'),
  storageDir: resolve(dataDir, 'storage'),
};

/** Environment for the API and worker processes. NODE_ENV=test keeps rate limits opt-in (see AppThrottlerGuard). */
export function apiEnv(): Record<string, string> {
  return {
    NODE_ENV: 'test',
    PORT: String(E2E.apiPort),
    APP_URL: E2E.webUrl,
    API_URL: E2E.apiUrl,
    CORS_ORIGINS: E2E.webUrl,
    TRUST_PROXY: '1',
    DATABASE_URL: E2E.databaseUrl,
    REDIS_URL: E2E.redisUrl,
    SESSION_SECRET: 'test-only-e2e-session-secret-0123456789abcdef',
    DATA_ENCRYPTION_KEY: Buffer.alloc(32, 9).toString('base64'),
    STORAGE_DRIVER: 'local',
    STORAGE_LOCAL_ROOT: E2E.storageDir,
    // Signed file URLs go through the web app's same-origin /api/v1 rewrite (the production CSP allows 'self').
    STORAGE_LOCAL_URL_BASE: E2E.webUrl,
    STORAGE_SIGNING_SECRET: 'test-only-e2e-storage-secret-0123456789abcdef',
    MAIL_DRIVER: 'outbox',
    MAIL_OUTBOX_DIR: E2E.outboxDir,
    MALWARE_SCANNER: 'signature-only',
    SWAGGER_ENABLED: 'false',
    AI_PROVIDER: 'none',
    LOG_LEVEL: 'warn',
    // Account deletion completes immediately so journey 5 can verify the auditable completion.
    DELETION_GRACE_DAYS: '0',
  };
}
