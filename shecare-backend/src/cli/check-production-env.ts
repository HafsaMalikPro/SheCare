/**
 * Validates the production secrets folder against the API's own start-up rules (configuration.ts), offline.
 *   pnpm --filter shecare-backend env:check:prod [secrets-dir]      (default: infrastructure/docker/secrets)
 * Prints key names and pass/fail only — never a value. Exit code 1 when anything would stop a production start.
 */
import { existsSync, readFileSync, statSync } from 'fs';
import { resolve } from 'path';
import { loadEnv } from '../config/configuration';

function parse(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const i = line.indexOf('=');
    let v = line.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[line.slice(0, i).trim()] = v;
  }
  return out;
}
const pw = (url: string | undefined) => {
  try { return url ? decodeURIComponent(new URL(url).password) : ''; } catch { return ''; }
};
const user = (url: string | undefined) => {
  try { return url ? decodeURIComponent(new URL(url).username) : ''; } catch { return ''; }
};

const arg = resolve(process.argv[2] ?? resolve(__dirname, '../../../infrastructure/docker/secrets'));
// A single file (e.g. shecare-backend/.env.production) is checked as api.env; a folder as the full compose secrets set.
const single = existsSync(arg) && statSync(arg).isFile();
const dir = single ? resolve(arg, '..') : arg;
const problems: string[] = [];
const ok: string[] = [];
const files = single ? [arg.slice(dir.length + 1)] : ['api.env', 'migrate.env', 'postgres.env', 'redis.env'];
const env: Record<string, Record<string, string>> = {};
for (const f of files) {
  const p = resolve(dir, f);
  if (!existsSync(p)) { problems.push(`${f}: missing`); continue; }
  if ((statSync(p).mode & 0o077) !== 0) problems.push(`${f}: permissions too open (chmod 600)`);
  env[f] = parse(p);
}

if (single) env['api.env'] = env[files[0]];
if (env['api.env']) {
  try {
    loadEnv({ ...env['api.env'], NODE_ENV: 'production' } as NodeJS.ProcessEnv);
    ok.push('api.env passes every production start-up rule');
  } catch (e) {
    for (const l of String((e as Error).message).split('\n').slice(1)) problems.push(`api.env ${l.trim().replace(/^- /, '')}`);
  }
  if (env['api.env'].NODE_ENV !== 'production') problems.push('api.env NODE_ENV: must be production');
  if (user(env['api.env'].DATABASE_URL) !== 'shecare_app') problems.push('api.env DATABASE_URL: the API must connect as the restricted shecare_app role');
}
const same = (label: string, a: string, b: string) => (a && a === b ? ok.push(`${label}: match`) : problems.push(`${label}: do not match`));
if (env['api.env'] && env['redis.env']) same('redis.env REDIS_PASSWORD vs api.env REDIS_URL password', env['redis.env'].REDIS_PASSWORD, pw(env['api.env'].REDIS_URL));
if (env['migrate.env'] && env['postgres.env']) {
  same('postgres.env POSTGRES_PASSWORD vs migrate.env password', env['postgres.env'].POSTGRES_PASSWORD, pw(env['migrate.env'].MIGRATE_DATABASE_URL));
  same('postgres.env POSTGRES_USER vs migrate.env user', env['postgres.env'].POSTGRES_USER, user(env['migrate.env'].MIGRATE_DATABASE_URL));
}
const roles = resolve(dir, 'db-roles.env');
if (!single && existsSync(roles) && env['api.env']) same('db-roles.env APP_DB_PASSWORD vs api.env DATABASE_URL password', parse(roles).APP_DB_PASSWORD, pw(env['api.env'].DATABASE_URL));

for (const l of ok) console.warn(`  ✓ ${l}`);
for (const l of problems) console.warn(`  ✗ ${l}`);
console.warn(problems.length ? `\nNOT production ready: ${problems.length} issue(s).` : '\nProduction environment is complete.');
process.exit(problems.length ? 1 : 0);
