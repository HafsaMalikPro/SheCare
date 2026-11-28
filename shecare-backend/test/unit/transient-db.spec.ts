import { Prisma } from '@prisma/client';
import { ErrorEnvelopeFilter } from '../../src/common/http';

/** A briefly unreachable database (seen in the live Chrome run: Prisma P1001 → generic 500) must be a retryable 503. */
function run(exception: unknown) {
  const headers: Record<string, string> = {};
  const out: { status?: number; body?: { error: { code: string; message: string; requestId: string } } } = {};
  const res = { headersSent: false, setHeader: (k: string, v: string) => (headers[k] = v), status: (s: number) => ((out.status = s), { json: (b: never) => (out.body = b) }) };
  const req = { id: 'req_test', method: 'GET', path: '/api/v1/timeline', route: { path: '/api/v1/timeline' }, headers: {} };
  const host = { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) };
  new ErrorEnvelopeFilter().catch(exception, host as never);
  return { ...out, headers };
}

describe('transient database errors', () => {
  it.each(['P1001', 'P1002', 'P1017', 'P2024'])('%s → 503 SERVICE_TEMPORARILY_UNAVAILABLE with Retry-After, no internals leaked', (code) => {
    const r = run(new Prisma.PrismaClientKnownRequestError("Can't reach database server at `localhost:5432`", { code, clientVersion: '6' }));
    expect(r.status).toBe(503);
    expect(r.headers['Retry-After']).toBe('5');
    expect(r.body?.error.code).toBe('SERVICE_TEMPORARILY_UNAVAILABLE');
    expect(r.body?.error.requestId).toBe('req_test');
    expect(JSON.stringify(r.body)).not.toMatch(/localhost|5432|database server|P1001/);
  });

  it('a real defect (unknown error) is still a 500, not disguised as unavailability', () => {
    const r = run(new Error('boom'));
    expect(r.status).toBe(500);
    expect(r.headers['Retry-After']).toBeUndefined();
    expect(r.body?.error.code).toBe('INTERNAL_ERROR');
  });
});
