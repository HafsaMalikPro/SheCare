import { INestApplication } from '@nestjs/common';
import { grantRole } from '../../src/cli/grant-role';
import { ENV, type Env } from '../../src/config/configuration';
import { PrismaService } from '../../src/infrastructure/prisma.service';
import { StorageService } from '../../src/infrastructure/storage';
import { createApp, signedInUser } from '../utils';

describe('operator CLI and storage URLs', () => {
  let app: INestApplication;
  beforeAll(async () => (app = await createApp()));
  afterAll(() => app.close());

  it('grant-role: grants, audits as a system action and signs the account out (privilege change)', async () => {
    const c = await signedInUser(app);
    const prisma = app.get(PrismaService);
    await grantRole(prisma, c.email, 'support_agent');
    expect(await prisma.userRoleAssignment.count({ where: { userId: c.userId, role: 'support_agent' } })).toBe(1);
    const audit = await prisma.auditLog.findFirst({ where: { subjectUserId: c.userId, action: 'admin.role_granted' } });
    expect(audit?.actorType).toBe('system');
    expect((await c.get('/me')).status).toBe(401);
    // Idempotent, and revocable.
    await grantRole(prisma, c.email, 'support_agent');
    await grantRole(prisma, c.email, 'support_agent', true);
    expect(await prisma.userRoleAssignment.count({ where: { userId: c.userId } })).toBe(0);
  });

  it('grant-role refuses unknown or unverified accounts', async () => {
    const prisma = app.get(PrismaService);
    await expect(grantRole(prisma, 'nobody@example.test', 'super_admin')).rejects.toThrow(/No account/);
    const u = await signedInUser(app, { verified: false });
    await expect(grantRole(prisma, u.email, 'super_admin')).rejects.toThrow(/verify/);
  });

  it('local signed URLs use STORAGE_LOCAL_URL_BASE when set, else API_URL', async () => {
    const env = app.get<Env>(ENV);
    const storage = app.get(StorageService);
    const prev = env.STORAGE_LOCAL_URL_BASE;
    expect((await storage.signedDownload('documents/x', 'x.pdf', 'application/pdf')).url.startsWith(`${env.API_URL}/api/v1/files/`)).toBe(true);
    env.STORAGE_LOCAL_URL_BASE = 'http://localhost:3000/';
    expect((await storage.signedDownload('documents/x', 'x.pdf', 'application/pdf')).url.startsWith('http://localhost:3000/api/v1/files/')).toBe(true);
    env.STORAGE_LOCAL_URL_BASE = prev;
  });
});
