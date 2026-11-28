#!/usr/bin/env node
/**
 * Privacy guard (docs/competitor-research/PRIVACY_AND_TRUST_IMPROVEMENTS.md): fails if an advertising, analytics,
 * session-replay or attribution SDK is added as a dependency, or if source code references a known tracker domain.
 * SheCare's promise is that reproductive-health data never reaches such vendors. Usage:
 *   node scripts/check-no-trackers.mjs [repoRoot]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

export const BLOCKED_PACKAGES = [
  /^@?segment(\/|$)|^@segment\//, /^analytics-node$/, /^mixpanel/, /^posthog/, /^@amplitude\//, /^amplitude-js$/, /^react-ga4?$/,
  /^@next\/third-parties$/, /^ga-gtag$/, /^react-gtm-module$/, /^@vercel\/analytics$/, /^@hotjar\//, /^@fullstory\//, /^logrocket/,
  /^@datadog\/browser-rum/, /^react-facebook-pixel$/, /^@appsflyer\//, /^react-native-appsflyer$/, /^@heap\//, /^@intercom\//, /^@braze\//,
  /^clarity-js$/, /^@microsoft\/clarity$/, /^smartlook/, /^@sentry\/replay$/,
];
export const BLOCKED_DOMAINS = [
  'googletagmanager.com', 'google-analytics.com', 'doubleclick.net', 'connect.facebook.net', 'facebook.com/tr', 'mixpanel.com',
  'api.segment.io', 'cdn.segment.com', 'posthog.com', 'amplitude.com', 'hotjar.com', 'fullstory.com', 'clarity.ms', 'appsflyer.com',
  'branch.io', 'adjust.com', 'tiktok.com/i18n/pixel', 'snap.licdn.com', 'flurry.com', 'rudderstack.com',
];
const SOURCE_DIRS = ['shecare-frontend/src', 'shecare-frontend/public', 'shecare-backend/src', 'shecare-shared/src'];
const PACKAGE_FILES = ['package.json', 'shecare-frontend/package.json', 'shecare-backend/package.json', 'shecare-shared/package.json'];
const TEXT = /\.(ts|tsx|js|jsx|mjs|cjs|html|css|json)$/;

function walk(dir, out = []) {
  let entries;
  try { entries = readdirSync(dir); } catch { return out; }
  for (const e of entries) {
    if (e === 'node_modules' || e.startsWith('.next')) continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (TEXT.test(e)) out.push(p);
  }
  return out;
}

export function findTrackers(root) {
  const problems = [];
  for (const f of PACKAGE_FILES) {
    let pkg;
    try { pkg = JSON.parse(readFileSync(join(root, f), 'utf8')); } catch { continue; }
    for (const section of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
      for (const name of Object.keys(pkg[section] ?? {})) if (BLOCKED_PACKAGES.some((re) => re.test(name))) problems.push(`${f}: tracking package "${name}"`);
    }
  }
  for (const d of SOURCE_DIRS) {
    for (const file of walk(join(root, d))) {
      const text = readFileSync(file, 'utf8');
      for (const domain of BLOCKED_DOMAINS) if (text.includes(domain)) problems.push(`${relative(root, file)}: tracker domain "${domain}"`);
    }
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const problems = findTrackers(process.argv[2] ?? process.cwd());
  if (problems.length) {
    console.error('Tracker guard FAILED: health data must never reach advertising or analytics vendors.\n' + problems.map((p) => `  - ${p}`).join('\n'));
    process.exit(1);
  }
  console.log('Tracker guard: no advertising, analytics or session-replay SDKs or domains found.');
}
