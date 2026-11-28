/**
 * Builds docs/API_SECURITY_REPORT.md and docs/API_TEST_REPORT.md from a recorded live run (default
 * qa/results/api-results-run7-rls.json, or the path given as the first argument) and the
 * OpenAPI document, so every row is machine-recorded evidence rather than hand-written claims.
 *   shecare-backend/node_modules/.bin/tsx qa/report/gen-api-report.ts [qa/results/<run>.json]
 */
import { readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

interface R { op: string; module: string; scenario: string; expected: string; actual: string; status: 'PASS' | 'FAIL' | 'BLOCKED' }
const root = resolve(__dirname, '../..');
const runFile = process.argv[2] ?? 'qa/results/api-results-run7-rls.json';
const run = JSON.parse(readFileSync(resolve(root, runFile), 'utf8')) as { at: string; durationSec: number; throttledWaits: number; operations: string[]; untested: string[]; results: R[] };
const spec = JSON.parse(readFileSync(resolve(root, 'docs/api/openapi.json'), 'utf8')) as { paths: Record<string, Record<string, { tags?: string[]; security?: unknown[] }>> };

const tagOf = (op: string) => {
  const [m, p] = op.split(' ');
  return spec.paths[`/api/v1${p}`]?.[m.toLowerCase()]?.tags?.[0] ?? (p.startsWith('/health') ? 'health' : p.startsWith('/files') ? 'documents' : p.startsWith('/webhooks') ? 'subscriptions' : 'other');
};
const PUBLIC = /^(GET \/health|GET \/auth\/csrf|POST \/auth\/(register|login|verify-email|password\/(forgot|reset))$|GET \/content|GET \/plans|GET \/life-stages|POST \/contact|POST \/webhooks|PUT \/files|GET \/files)/;
const authOf = (op: string) => (op.includes(' /admin/') ? 'admin RBAC' : PUBLIC.test(op) ? (op.includes('/files') ? 'signed URL' : op.includes('/webhooks') ? 'signature' : 'public') : op.startsWith('POST /auth/verify-email/resend') || op.match(/ \/(me|sessions|onboarding|auth\/(refresh|logout|password\/change|email\/change)|privacy|notifications|support|subscription|checkout|assistant)/) ? 'session' : 'verified session + owner');

const by = new Map<string, R[]>();
for (const r of run.results) by.set(r.op, [...(by.get(r.op) ?? []), r]);
const ops = [...run.operations].sort((a, b) => tagOf(a).localeCompare(tagOf(b)) || a.split(' ')[1].localeCompare(b.split(' ')[1]) || a.localeCompare(b));
const count = (s: R['status']) => run.results.filter((r) => r.status === s).length;
const esc = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const cats: Record<string, RegExp> = {
  'Unauthenticated (401)': /anonymous|401/i,
  'Other user’s records / manipulated IDs (404)': /other user|isolation|IDOR|foreign|another user/i,
  'Role / privilege (403)': /forbidden|cannot|separation|403|member/i,
  'Validation / malicious payloads (400/422)': /invalid|malformed|oversized|injection|XSS|too (large|short|many)|weak|bad|empty/i,
  'Concurrency / duplicates (409, idempotency)': /stale|version|idempot|duplicate|overlap|409/i,
  'Rate limiting (429)': /rate limit/i,
  'CSRF / origin': /CSRF|Origin/i,
};

let md = `# API security report

Generated from the recorded live run: \`${runFile}\` (run at ${run.at}, ${Math.round(run.durationSec / 60)} min, against the running development stack with **PostgreSQL row-level security enabled**, real rate limits, CSRF and sessions). Regenerate with \`tsx qa/report/gen-api-report.ts ${runFile}\`.

## Summary

| | Count |
|---|---|
| API operations discovered (OpenAPI ${run.operations.length - 5} + health 2 + signed file transfer 2 + provider webhook 1) | **${run.operations.length}** |
| Operations exercised against the live server | **${run.operations.length - run.untested.length}** |
| Recorded scenarios | **${run.results.length}** |
| PASS | **${count('PASS')}** |
| FAIL | **${count('FAIL')}** |
| BLOCKED (external credentials) | **${count('BLOCKED')}** |
| Rate-limit waits honoured (no bypass) | ${run.throttledWaits} |

## Security scenario coverage

| Category (keyword match on scenario text; one scenario can count in several) | Scenarios |
|---|---|
${Object.entries(cats).map(([k, re]) => `| ${k} | ${run.results.filter((r) => re.test(r.scenario) || re.test(r.expected)).length} |`).join('\n')}

Auth column: **public** (no session), **session** (any signed-in account), **verified session + owner** (verified email; the record must belong to the caller, enforced in the service, the repository query **and** PostgreSQL RLS), **admin RBAC** (role permission, audited), **signed URL** / **signature** (HMAC or provider signature).

## Per-endpoint results

| Module | Method | Endpoint | Auth | Scenario | Expected | Actual | Status |
|---|---|---|---|---|---|---|---|
`;
for (const op of ops) {
  const [m, p] = op.split(' ');
  for (const r of by.get(op) ?? []) md += `| ${tagOf(op)} | ${m} | \`${p}\` | ${authOf(op)} | ${esc(r.scenario)} | ${esc(r.expected)} | ${esc(r.actual === r.expected ? 'as expected' : r.actual)} | ${r.status === 'PASS' ? '✅ PASS' : r.status === 'BLOCKED' ? '⛔ BLOCKED' : '❌ FAIL'} |\n`;
}
md += `
## Blocked items

${run.results.filter((r) => r.status === 'BLOCKED').map((r) => `* \`${r.op}\` — ${r.scenario}: ${r.actual}`).join('\n')}
`;
writeFileSync(resolve(root, 'docs/API_SECURITY_REPORT.md'), md);
writeFileSync(resolve(root, 'docs/API_TEST_REPORT.md'), md.replace('# API security report', '# API test report\n\nEvery API operation with its recorded scenarios (success, validation, auth, ownership, concurrency). Same evidence as `API_SECURITY_REPORT.md`.'));
console.warn(`API_SECURITY_REPORT.md: ${ops.length} operations, ${run.results.length} scenarios`);
