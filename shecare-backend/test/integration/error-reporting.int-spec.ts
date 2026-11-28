import { createServer, type Server } from 'http';
import { flushErrorReporting, initErrorReporting, reportError, scrubMessage } from '../../src/infrastructure/error-reporting';

/** Error reporting is real (Sentry SDK → envelope endpoint) and never ships health data or identifiers. */
describe('error reporting (Sentry adapter)', () => {
  let server: Server;
  const envelopes: string[] = [];
  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        envelopes.push(`${req.url}\n${body}`);
        res.writeHead(200, { 'Content-Type': 'application/json' }).end('{}');
      });
    });
    await new Promise<void>((ok) => server.listen(3499, '127.0.0.1', ok));
  });
  afterAll(() => new Promise((ok) => server.close(ok)));

  it('scrubs messages to one line without quoted values, emails, ids or long numbers', () => {
    expect(scrubMessage('Invalid `tx.user.create()` for "amara@example.test"\nwhere id = 01a213c3-fe8f-7562-a9e1-00554ce8368a')).toBe('Invalid [redacted] for [redacted]');
    expect(scrubMessage('lookup failed for zoe.park@qa.shecare.test with code 4521987')).toBe('lookup failed for [email] with code [n]');
  });

  it('is off without a DSN, and delivers a scrubbed event to the configured endpoint with a DSN', async () => {
    expect(initErrorReporting({ SENTRY_DSN: undefined, NODE_ENV: 'test' }, 'api')).toBe(false);
    expect(initErrorReporting({ SENTRY_DSN: 'http://publickey@127.0.0.1:3499/42', NODE_ENV: 'test' }, 'api')).toBe(true);
    reportError(new Error('Query failed for "Heavier than usual" belonging to amara.okafor@qa.shecare.test'), { requestId: 'req_abc', route: '/api/v1/period-entries/:id' });
    await flushErrorReporting(5000);
    const sent = envelopes.find((e) => e.startsWith('/api/42/envelope/'));
    expect(sent).toBeDefined();
    expect(sent).toContain('Query failed for [redacted] belonging to [email]');
    expect(sent).toContain('req_abc');
    expect(sent).not.toMatch(/Heavier than usual|amara\.okafor|"request"|"user"/);
  });
});

describe('error logging never contains health data', () => {
  it('a Prisma validation error that echoes record values is logged scrubbed (message first line + code frames only)', async () => {
    const { ErrorEnvelopeFilter } = await import('../../src/common/http');
    const logged: unknown[] = [];
    const filter = new ErrorEnvelopeFilter();
    (filter as unknown as { logger: { error: (o: unknown) => void } }).logger = { error: (o: unknown) => logged.push(o) };
    const err = new Error('Invalid `prisma.moodLog.create()` invocation:\n{\n  data: {\n    notes: "Felt suicidal after the miscarriage"\n  }\n}\nArgument `mood` is missing.');
    const res = { headersSent: false, setHeader: () => undefined, status: () => ({ json: () => undefined }) };
    filter.catch(err, { switchToHttp: () => ({ getResponse: () => res, getRequest: () => ({ id: 'req_x', method: 'POST', path: '/api/v1/mood-logs' }) }) } as never);
    const text = JSON.stringify(logged);
    expect(text).toContain('Invalid [redacted] invocation:');
    expect(text).not.toMatch(/suicidal|miscarriage|notes/);
  });
});
