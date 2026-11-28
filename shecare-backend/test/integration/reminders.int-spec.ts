import { INestApplication } from '@nestjs/common';
import { PrismaService } from '../../src/infrastructure/prisma.service';
import { RedisService } from '../../src/infrastructure/redis';
import { LAST_SCAN_KEY, NotificationsService } from '../../src/modules/notifications/notifications.service';
import { createApp, signedInUser, type Client } from '../utils';

/**
 * Scheduled reminders are delivered exactly once, even when the 15-minute scan runs late or the worker was down
 * (observed in QA run 9: scan slots processed 8–15 minutes late under heavy load).
 */
const today = () => new Date().toISOString().slice(0, 10);
const at = (hhmm: string, dayOffset = 0) => new Date(new Date(`${today()}T${hhmm}:00Z`).getTime() + dayOffset * 86_400_000);

describe('reminder scan: late scans catch up, never duplicate', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let svc: NotificationsService;
  let redis: RedisService;
  beforeAll(async () => {
    app = await createApp();
    prisma = app.get(PrismaService);
    svc = app.get(NotificationsService);
    redis = app.get(RedisService);
  });
  afterAll(() => app.close());

  async function memberWithMedication(reminder: string): Promise<Client> {
    const c = await signedInUser(app, { timezone: 'UTC' });
    await c.put('/me/modules', { modules: [{ module: 'medications', enabled: true }] });
    const prefs = (await c.get('/notifications/preferences')).body.data;
    await c.put('/notifications/preferences', { ...prefs, quietHoursStart: null, quietHoursEnd: null, maxPerDay: 10, categories: [{ category: 'medication_reminders', email: false, inApp: true }] }).expect(200);
    await c.post('/medications', { name: 'Iron', startedOn: today(), reminderTimes: [reminder] }).expect(201);
    return c;
  }
  const medNotifications = (userId: string) => prisma.notification.count({ where: { userId, category: 'medication_reminders' } });

  it('worker down for 50 minutes: the reminder that fell in the gap is still sent, exactly once', async () => {
    const c = await memberWithMedication('03:15');
    await redis.client.set(LAST_SCAN_KEY, String(at('03:00').getTime()));
    // 35 minutes after the reminder: outside the normal 30-minute window, so before this fix it was silently skipped.
    const r = await svc.scan(at('03:50'));
    expect(r.lookbackMinutes).toBeGreaterThanOrEqual(51);
    expect(await medNotifications(c.userId)).toBe(1);
    await svc.scan(at('04:05'));
    await svc.scan(at('04:20'));
    expect(await medNotifications(c.userId)).toBe(1);
  });

  it('without a gap, a reminder outside the normal window is not re-sent or invented', async () => {
    const c = await memberWithMedication('05:00');
    await redis.client.set(LAST_SCAN_KEY, String(at('05:30').getTime()));
    await svc.scan(at('05:45')); // 45 min after the reminder; the previous scan (05:30) already covered it.
    expect(await medNotifications(c.userId)).toBe(0);
  });

  it('catch-up is capped at 3 hours: a long outage never produces stale reminders', async () => {
    const stale = await memberWithMedication('06:00');
    const recent = await memberWithMedication('09:30');
    await redis.client.set(LAST_SCAN_KEY, String(at('05:00').getTime()));
    const r = await svc.scan(at('10:00')); // 5 hours since the last scan
    expect(r.lookbackMinutes).toBe(180);
    expect(await medNotifications(stale.userId)).toBe(0); // 4 h old: beyond the cap
    expect(await medNotifications(recent.userId)).toBe(1);
  });

  it('appointment reminder: only from 09:00 local the day before, delivered once across many scans', async () => {
    const c = await signedInUser(app, { timezone: 'Europe/London' });
    await c.put('/me/modules', { modules: [{ module: 'appointments', enabled: true }] });
    const prefs = (await c.get('/notifications/preferences')).body.data;
    await c.put('/notifications/preferences', { ...prefs, quietHoursStart: null, quietHoursEnd: null, categories: [{ category: 'appointment_reminders', email: false, inApp: true }] }).expect(200);
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
    await c.post('/appointments', { title: 'Check-up', localDate: tomorrow, time: '11:15', status: 'scheduled', reminder: true }).expect(201);
    const count = () => prisma.notification.count({ where: { userId: c.userId, category: 'appointment_reminders' } });
    // November: London = UTC. Before 09:00 nothing; from 09:00 exactly one, however many scans run.
    await svc.scan(at('08:45'));
    expect(await count()).toBe(0);
    for (const t of ['09:00', '09:15', '09:30', '10:15', '13:00']) await svc.scan(at(t));
    expect(await count()).toBe(1);
  });
});
