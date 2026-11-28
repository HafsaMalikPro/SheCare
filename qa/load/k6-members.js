// SheCare realistic member load test (docs/SCALABILITY_AND_LOAD_TEST_REPORT.md).
// Each VU is one synthetic member with their own pre-issued session (qa/load/seed-load.cjs), opening a random page and
// then thinking 2–5 s. Production rate limits stay ON (per-session ceiling; every VU has its own session).
//   k6 run -e VUS=500 -e API_URLS=http://localhost:4401,http://localhost:4402 --summary-export out.json qa/load/k6-members.js
import http from 'k6/http';
import { check, sleep } from 'k6';
import { SharedArray } from 'k6/data';
import { Counter, Trend } from 'k6/metrics';

const users = new SharedArray('users', () => JSON.parse(open('./tokens.json')));
const APIS = (__ENV.API_URLS || 'http://localhost:4401').split(',');
const ORIGIN = __ENV.ORIGIN || 'http://localhost:3300';
const VUS = Number(__ENV.VUS || 100);

export const options = {
  scenarios: { members: { executor: 'ramping-vus', startVUs: 0, stages: [{ duration: '20s', target: VUS }, { duration: '60s', target: VUS }, { duration: '10s', target: 0 }], gracefulRampDown: '10s' } },
  thresholds: { http_req_failed: ['rate<0.01'], 'read_ms': ['p(95)<300'], 'timeline_ms': ['p(95)<600'], 'write_ms': ['p(95)<300'], leaks: ['count==0'] },
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};
const read = new Trend('read_ms', true);
const write = new Trend('write_ms', true);
const timeline = new Trend('timeline_ms', true);
const leaks = new Counter('leaks');
const serverErrors = new Counter('server_errors');

function call(method, path, body, trend, name) {
  const u = users[(__VU - 1) % users.length];
  const api = APIS[(__VU - 1) % APIS.length];
  const headers = { Cookie: `sc_session=${u.token}; sc_csrf=k6csrf0123456789abcdef`, Origin: ORIGIN, 'X-CSRF-Token': 'k6csrf0123456789abcdef', 'Content-Type': 'application/json' };
  const r = http.request(method, `${api}/api/v1${path}`, body ? JSON.stringify(body) : null, { headers, tags: { name } });
  trend.add(r.timings.duration);
  if (r.status >= 500) serverErrors.add(1);
  return r;
}

const day = (n) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);

export default function () {
  const u = users[(__VU - 1) % users.length];
  const p = Math.random();
  if (p < 0.35) {
    const me = call('GET', '/me', null, read, 'GET /me');
    if (!check(me, { 'me 200': (r) => r.status === 200 }) || me.json('data.email') !== u.email) leaks.add(me.status === 200 ? 1 : 0);
    check(call('GET', '/predictions/period', null, read, 'GET /predictions/period'), { 'prediction 200': (r) => r.status === 200 });
    check(call('GET', '/timeline?limit=10', null, timeline, 'GET /timeline'), { 'timeline 200': (r) => r.status === 200 });
    check(call('GET', '/notifications', null, read, 'GET /notifications'), { 'notifications 200': (r) => r.status === 200 });
  } else if (p < 0.5) {
    const m = day(0).slice(0, 8);
    check(call('GET', `/cycles/calendar?from=${m}01&to=${m}28`, null, read, 'GET /cycles/calendar'), { 'calendar 200': (r) => r.status === 200 });
    check(call('GET', '/period-entries?limit=20', null, read, 'GET /period-entries'), { 'periods 200': (r) => r.status === 200 });
  } else if (p < 0.75) {
    const r = call('POST', '/mood-logs', { localDate: day(Math.floor(Math.random() * 60)), mood: 1 + Math.floor(Math.random() * 5), tags: ['calm'] }, write, 'POST /mood-logs');
    check(r, { 'mood 201': (x) => x.status === 201 });
    check(call('GET', '/mood-logs?limit=30', null, read, 'GET /mood-logs'), { 'moods 200': (x) => x.status === 200 });
    if (r.status === 201 && Math.random() < 0.3) check(call('PATCH', `/mood-logs/${r.json('data.id')}`, { version: 1, mood: 3 }, write, 'PATCH /mood-logs/:id'), { 'patch 200': (x) => x.status === 200 });
  } else if (p < 0.9) {
    const first = call('GET', '/timeline?limit=30', null, timeline, 'GET /timeline');
    check(first, { 'timeline 200': (r) => r.status === 200 });
    const cursor = first.status === 200 ? first.json('meta.nextCursor') : null;
    if (cursor) check(call('GET', `/timeline?limit=30&cursor=${encodeURIComponent(cursor)}`, null, timeline, 'GET /timeline (page 2)'), { 'timeline p2 200': (r) => r.status === 200 });
  } else {
    check(call('GET', '/insights', null, read, 'GET /insights'), { 'insights 200': (r) => r.status === 200 });
    check(call('GET', `/reports/preview?from=${day(90)}&to=${day(0)}&categories=period,mood,sleep,symptom`, null, read, 'GET /reports/preview'), { 'preview 200': (r) => r.status === 200 });
  }
  sleep(2 + Math.random() * 3);
}
