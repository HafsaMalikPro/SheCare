import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';
import type { AdminRole } from 'shecare-shared';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infrastructure/prisma.service';
import { setupApp } from '../src/setup-app';

export const ORIGIN = 'http://localhost:3000';
export const PASSWORD = 'a perfectly long passphrase';

export async function createApp(): Promise<INestApplication> {
  const mod = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = mod.createNestApplication({ bodyParser: false, logger: false });
  setupApp(app);
  await app.init();
  return app;
}

/** A browser-like client: keeps cookies, echoes the CSRF token and sends the web Origin. */
export class Client {
  readonly agent: ReturnType<typeof request.agent>;
  csrf = '';
  userId = '';
  email = '';

  constructor(readonly app: INestApplication) {
    this.agent = request.agent(app.getHttpServer());
  }

  async init() {
    const res = await this.agent.get('/api/v1/auth/csrf');
    this.csrf = res.body.data.csrfToken ?? /sc_csrf=([^;]+)/.exec(String(res.headers['set-cookie']))?.[1] ?? '';
    return this;
  }

  private withHeaders(req: request.Test) {
    return req.set('X-CSRF-Token', this.csrf).set('Origin', ORIGIN);
  }
  get(path: string) {
    return this.agent.get(`/api/v1${path}`);
  }
  post(path: string, body: object = {}) {
    return this.withHeaders(this.agent.post(`/api/v1${path}`)).send(body);
  }
  patch(path: string, body: object) {
    return this.withHeaders(this.agent.patch(`/api/v1${path}`)).send(body);
  }
  put(path: string, body: object) {
    return this.withHeaders(this.agent.put(`/api/v1${path}`)).send(body);
  }
  delete(path: string, body?: object) {
    const r = this.withHeaders(this.agent.delete(`/api/v1${path}`));
    return body ? r.send(body) : r;
  }
}

export function uniqueEmail(prefix = 'user') {
  return `${prefix}-${randomUUID().slice(0, 8)}@example.test`;
}

/** Register through the API, mark verified directly (verification itself is tested in auth.int-spec) and sign in. */
export async function signedInUser(app: INestApplication, opts: { verified?: boolean; roles?: AdminRole[]; timezone?: string } = {}) {
  const c = await new Client(app).init();
  const email = uniqueEmail();
  const reg = await c.post('/auth/register', { email, password: PASSWORD, ageConfirmed: true, acceptTerms: true, timezone: opts.timezone ?? 'Europe/London' });
  if (reg.status !== 202) throw new Error(`register failed ${reg.status} ${JSON.stringify(reg.body)}`);
  const prisma = app.get(PrismaService);
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  if (opts.verified !== false) await prisma.user.update({ where: { id: user.id }, data: { emailVerifiedAt: new Date() } });
  for (const role of opts.roles ?? []) await prisma.userRoleAssignment.create({ data: { userId: user.id, role } });
  const login = await c.post('/auth/login', { email, password: PASSWORD });
  if (login.status !== 200) throw new Error(`login failed ${login.status} ${JSON.stringify(login.body)}`);
  c.userId = user.id;
  c.email = email;
  return c;
}

/** YYYY-MM-DD n days before today in UTC (tests use Europe/London; offsets avoid midnight edge cases). */
export function daysAgo(n: number) {
  const d = new Date(Date.now() - n * 86_400_000);
  return d.toISOString().slice(0, 10);
}
