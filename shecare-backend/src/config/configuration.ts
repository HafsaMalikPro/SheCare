import { z } from 'zod';

/**
 * Environment validation. The process refuses to start with a missing or unsafe configuration.
 * Production rules: secrets must be long and not the development defaults, cookies must be Secure,
 * and documents need a real malware scanner (FR-DOC-03).
 */
const bool = (def: boolean) => z.enum(['true', 'false']).optional().transform((v) => (v === undefined ? def : v === 'true'));
const csv = z.string().optional().transform((v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []));

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(4000),
    APP_URL: z.url().default('http://localhost:3000'),
    API_URL: z.url().default('http://localhost:4000'),
    CORS_ORIGINS: csv,
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(1),
    /** General per-session (signed in) / per-IP (anonymous) ceiling per minute. Auth endpoints have stricter limits. */
    RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(10).max(1_000_000).default(300),
    DATABASE_URL: z.string().min(1),
    // Runtime pool and safety timeouts (applied by PrismaService; see docs/ENVIRONMENT_CONFIGURATION.md).
    DATABASE_POOL_SIZE: z.coerce.number().int().min(1).max(200).default(10),
    DATABASE_POOL_TIMEOUT_SECONDS: z.coerce.number().int().min(1).max(120).default(10),
    DATABASE_STATEMENT_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600_000).default(30_000),
    DATABASE_IDLE_TX_TIMEOUT_MS: z.coerce.number().int().min(1000).max(600_000).default(60_000),
    DATABASE_TX_MAX_WAIT_MS: z.coerce.number().int().min(100).max(60_000).default(5000),
    DATABASE_TX_TIMEOUT_MS: z.coerce.number().int().min(1000).max(300_000).default(15_000),
    DATABASE_ALLOW_PRIVILEGED_ROLE: bool(false),
    SLOW_QUERY_MS: z.coerce.number().int().min(0).max(60_000).default(500),
    REDIS_URL: z.string().default('redis://localhost:6379'),
    SESSION_SECRET: z.string().min(32),
    SESSION_IDLE_MINUTES: z.coerce.number().int().min(5).max(24 * 60).default(30),
    SESSION_ABSOLUTE_DAYS: z.coerce.number().int().min(1).max(90).default(14),
    SESSION_ROTATE_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    COOKIE_DOMAIN: z.string().optional(),
    COOKIE_SECURE: bool(false),
    DATA_ENCRYPTION_KEY: z.string().refine((v) => Buffer.from(v, 'base64').length === 32, 'DATA_ENCRYPTION_KEY must be 32 bytes, base64'),
    DATA_ENCRYPTION_KEY_PREVIOUS: z.string().optional(),
    STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
    STORAGE_SIGNING_SECRET: z.string().min(32),
    STORAGE_LOCAL_ROOT: z.string().optional(),
    /** Origin for local signed file URLs. Defaults to API_URL; set it to the web origin when /api/v1 is proxied same-origin. */
    STORAGE_LOCAL_URL_BASE: z.url().optional(),
    STORAGE_SIGNED_URL_TTL_SECONDS: z.coerce.number().int().min(30).max(3600).default(300),
    S3_BUCKET: z.string().optional(),
    S3_REGION: z.string().default('auto'),
    S3_ENDPOINT: z.string().optional(),
    S3_ACCESS_KEY_ID: z.string().optional(),
    S3_SECRET_ACCESS_KEY: z.string().optional(),
    MAIL_DRIVER: z.enum(['smtp', 'outbox', 'memory']).default('outbox'),
    MAIL_FROM: z.string().default('SheCare <no-reply@shecare.local>'),
    SMTP_URL: z.string().optional(),
    MAIL_OUTBOX_DIR: z.string().optional(),
    MALWARE_SCANNER: z.enum(['clamav', 'signature-only']).default('signature-only'),
    CLAMAV_HOST: z.string().default('127.0.0.1'),
    CLAMAV_PORT: z.coerce.number().int().default(3310),
    DELETION_GRACE_DAYS: z.coerce.number().int().min(0).max(30).default(7),
    EXPORT_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    REPORT_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    SWAGGER_ENABLED: bool(true),
    STRIPE_SECRET_KEY: z.string().optional(),
    STRIPE_WEBHOOK_SECRET: z.string().optional(),
    AI_PROVIDER: z.enum(['anthropic', 'none']).default('none'),
    ANTHROPIC_API_KEY: z.string().optional(),
    AI_MODEL: z.string().default('claude-opus-5-5'),
    LOG_LEVEL: z.string().optional(),
    SENTRY_DSN: z.url().optional(),
    SHECARE_RELEASE: z.string().max(80).optional(),
    LOG_PRETTY: bool(false),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV !== 'production') return;
    const weak = (v: string) => /dev-only|change-me|test-only/i.test(v);
    if (weak(env.SESSION_SECRET)) ctx.addIssue({ code: 'custom', path: ['SESSION_SECRET'], message: 'Use a production secret' });
    if (weak(env.STORAGE_SIGNING_SECRET)) ctx.addIssue({ code: 'custom', path: ['STORAGE_SIGNING_SECRET'], message: 'Use a production secret' });
    if (!env.COOKIE_SECURE) ctx.addIssue({ code: 'custom', path: ['COOKIE_SECURE'], message: 'Cookies must be Secure in production' });
    if (env.STORAGE_DRIVER !== 's3') ctx.addIssue({ code: 'custom', path: ['STORAGE_DRIVER'], message: 'Production uses private R2/S3 storage' });
    if (env.MAIL_DRIVER !== 'smtp') ctx.addIssue({ code: 'custom', path: ['MAIL_DRIVER'], message: 'Production sends email through the SMTP provider adapter' });
    if (env.MALWARE_SCANNER !== 'clamav') ctx.addIssue({ code: 'custom', path: ['MALWARE_SCANNER'], message: 'Production requires a malware scanner (FR-DOC-03)' });
    if (env.CORS_ORIGINS.length === 0) ctx.addIssue({ code: 'custom', path: ['CORS_ORIGINS'], message: 'Set the web origin allowlist' });
    if (env.CORS_ORIGINS.some((o) => !o.startsWith('https://'))) ctx.addIssue({ code: 'custom', path: ['CORS_ORIGINS'], message: 'Production origins must be https://' });
    if (!env.APP_URL.startsWith('https://') || !env.API_URL.startsWith('https://')) ctx.addIssue({ code: 'custom', path: ['APP_URL'], message: 'APP_URL and API_URL must be https:// in production' });
    if (env.SWAGGER_ENABLED) ctx.addIssue({ code: 'custom', path: ['SWAGGER_ENABLED'], message: 'Disable Swagger UI in production (export OpenAPI with the CLI instead)' });
    if (env.DATA_ENCRYPTION_KEY === env.DATA_ENCRYPTION_KEY_PREVIOUS) ctx.addIssue({ code: 'custom', path: ['DATA_ENCRYPTION_KEY_PREVIOUS'], message: 'The previous key must differ from the current key' });
    if (Buffer.from(env.DATA_ENCRYPTION_KEY, 'base64').every((b) => b === 0)) ctx.addIssue({ code: 'custom', path: ['DATA_ENCRYPTION_KEY'], message: 'Use a randomly generated key' });
    // Selected adapters must be fully configured, so a bad deploy fails at start-up instead of on the first upload/email.
    if (env.STORAGE_DRIVER === 's3') {
      for (const k of ['S3_BUCKET', 'S3_ENDPOINT', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const) {
        if (!env[k]) ctx.addIssue({ code: 'custom', path: [k], message: `${k} is required when STORAGE_DRIVER=s3` });
      }
    }
    if (env.MAIL_DRIVER === 'smtp' && !env.SMTP_URL) ctx.addIssue({ code: 'custom', path: ['SMTP_URL'], message: 'SMTP_URL is required when MAIL_DRIVER=smtp' });
    if (!/^rediss?:\/\/[^@/]*:[^@/]+@/.test(env.REDIS_URL)) ctx.addIssue({ code: 'custom', path: ['REDIS_URL'], message: 'Production Redis must require a password (redis://:<password>@host)' });
    // Template placeholders such as <generate> or <your-domain> left in any value (an email display name like <no-reply@x> is fine).
    for (const [k, v] of Object.entries(env)) {
      const values = Array.isArray(v) ? v : [v];
      if (values.some((x) => typeof x === 'string' && /<[^<>@]*>/.test(x))) ctx.addIssue({ code: 'custom', path: [k], message: 'Replace the template placeholder' });
    }
  });

export type Env = z.infer<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  // `KEY=` in an env file (Docker env_file, dotenv) means "not set": optional values such as SENTRY_DSN stay off
  // instead of failing URL validation. Required values still fail as missing.
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v.trim() !== ''));
  const parsed = schema.safeParse(cleaned);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  const env = parsed.data;
  if (env.CORS_ORIGINS.length === 0) env.CORS_ORIGINS = [env.APP_URL];
  return env;
}

export const ENV = Symbol('ENV');
