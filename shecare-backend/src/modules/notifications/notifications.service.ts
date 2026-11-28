import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  addDays, ESSENTIAL_NOTIFICATION_CATEGORIES, fromLocalDate, isWithinQuietHours, localTimeOf, minutesOf, NOTIFICATION_CATEGORIES, todayIn,
  type NotificationCategory, type NotificationDto, type NotificationPreferencesDto, type NotificationPreferencesInput,
} from 'shecare-shared';
import { Errors } from '../../common/errors';
import { AuditService } from '../../infrastructure/audit';
import { PrismaService } from '../../infrastructure/prisma.service';
import { RedisService } from '../../infrastructure/redis';
import { EmailJobsService } from '../mailer/email-jobs.service';
import { PredictionsService } from '../predictions/predictions.service';

const REMINDER_WINDOW_MIN = 30;
/**
 * Catch-up after a late or missed scan (worker restart, outage, starved event loop): reminders whose time passed since
 * the previous scan are still sent, once (dedup keys). Bounded so a long outage never produces stale reminders.
 */
export const MAX_CATCH_UP_MIN = 180;
export const LAST_SCAN_KEY = 'notifications:reminder-scan:last-at';

/**
 * Notifications (FR-NOTIF-*): email + in-product only. Defaults are essential-only (FR-NOTIF-03). Quiet hours are
 * evaluated at send time in the user's CURRENT timezone, every send has a dedup key (no duplicates on retry), and
 * per-day caps apply. Email subjects and bodies never contain health details (FR-NOTIF-04). No streaks, ever.
 */
@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly emails: EmailJobsService,
    private readonly audit: AuditService,
    private readonly predictions: PredictionsService,
    private readonly redis: RedisService,
  ) {}

  /** Minutes to look back: the normal window, widened to cover the time since the last scan (capped). */
  private async lookbackMinutes(now: Date): Promise<number> {
    const last = Number(await this.redis.client.get(LAST_SCAN_KEY).catch(() => null));
    if (!last || last >= now.getTime()) return REMINDER_WINDOW_MIN;
    const since = Math.ceil((now.getTime() - last) / 60_000) + 1;
    return Math.min(Math.max(REMINDER_WINDOW_MIN, since), MAX_CATCH_UP_MIN);
  }

  async preferences(userId: string): Promise<NotificationPreferencesDto> {
    const [pref, cats] = await Promise.all([
      this.prisma.notificationPreference.upsert({ where: { userId }, create: { userId }, update: {} }),
      this.prisma.notificationCategorySetting.findMany({ where: { userId } }),
    ]);
    return {
      emailEnabled: pref.emailEnabled,
      inAppEnabled: pref.inAppEnabled,
      pauseAll: pref.pauseAll,
      quietHoursStart: pref.quietHoursStart,
      quietHoursEnd: pref.quietHoursEnd,
      maxPerDay: pref.maxPerDay,
      categories: NOTIFICATION_CATEGORIES.map((category) => {
        const essential = ESSENTIAL_NOTIFICATION_CATEGORIES.includes(category);
        const c = cats.find((x) => x.category === category);
        return { category, email: essential || (c?.email ?? false), inApp: essential || (c?.inApp ?? false), essential };
      }),
    };
  }

  async setPreferences(userId: string, input: NotificationPreferencesInput) {
    if ((input.quietHoursStart === null) !== (input.quietHoursEnd === null)) throw Errors.invalid('QUIET_HOURS_INCOMPLETE', 'Set both a start and an end for quiet hours, or clear both.');
    await this.prisma.$transaction([
      this.prisma.notificationPreference.upsert({
        where: { userId },
        create: { userId, emailEnabled: input.emailEnabled, inAppEnabled: input.inAppEnabled, pauseAll: input.pauseAll, quietHoursStart: input.quietHoursStart, quietHoursEnd: input.quietHoursEnd, maxPerDay: input.maxPerDay },
        update: { emailEnabled: input.emailEnabled, inAppEnabled: input.inAppEnabled, pauseAll: input.pauseAll, quietHoursStart: input.quietHoursStart, quietHoursEnd: input.quietHoursEnd, maxPerDay: input.maxPerDay },
      }),
      ...input.categories
        .filter((c) => !ESSENTIAL_NOTIFICATION_CATEGORIES.includes(c.category))
        .map((c) => this.prisma.notificationCategorySetting.upsert({ where: { userId_category: { userId, category: c.category } }, create: { userId, category: c.category, email: c.email, inApp: c.inApp }, update: { email: c.email, inApp: c.inApp } })),
    ]);
    await this.audit.record({ action: 'notifications.preferences_updated', subjectUserId: userId, resourceType: 'notification_preference' });
    return this.preferences(userId);
  }

  async list(userId: string, unreadOnly: boolean): Promise<{ items: NotificationDto[]; unread: number }> {
    const [rows, unread] = await Promise.all([
      this.prisma.notification.findMany({ where: { userId, ...(unreadOnly ? { readAt: null } : {}) }, orderBy: { createdAt: 'desc' }, take: 50 }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { unread, items: rows.map((n) => ({ id: n.id, category: n.category as NotificationCategory, title: n.title, body: n.body, link: n.link, readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString() })) };
  }

  async markRead(userId: string, id: string) {
    const r = await this.prisma.notification.updateMany({ where: { id, userId, readAt: null }, data: { readAt: new Date() } });
    if (r.count === 0 && !(await this.prisma.notification.findFirst({ where: { id, userId } }))) throw Errors.notFound('Notification');
  }

  async markAllRead(userId: string) {
    await this.prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  }

  /**
   * Deliver one notification, idempotently (dedupKey). Returns what happened per channel for the delivery audit.
   * `now` is injectable for tests (quiet hours across timezone changes, DST).
   */
  async notify(userId: string, category: NotificationCategory, content: { title: string; body: string; link?: string }, dedupKey: string, now = new Date()) {
    const [prefs, profile] = await Promise.all([this.preferences(userId), this.prisma.userProfile.findUnique({ where: { userId }, select: { timezone: true } })]);
    const tz = profile?.timezone ?? 'UTC';
    const essential = ESSENTIAL_NOTIFICATION_CATEGORIES.includes(category);
    const cat = prefs.categories.find((c) => c.category === category)!;
    const results: Record<string, string> = {};

    const record = async (channel: string, status: string, detail?: string) => {
      results[channel] = status;
      try {
        await this.prisma.notificationDelivery.create({ data: { userId, category, channel, dedupKey: `${dedupKey}:${channel}`, status, detail } });
        return true;
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          results[channel] = 'duplicate';
          return false;
        }
        throw e;
      }
    };

    if (!essential) {
      if (prefs.pauseAll) {
        await record('in_app', 'skipped_paused');
        await record('email', 'skipped_paused');
        return results;
      }
      const startOfDay = fromLocalDate(todayIn(tz, now));
      const sentToday = await this.prisma.notificationDelivery.count({ where: { userId, status: 'sent', category: { notIn: ESSENTIAL_NOTIFICATION_CATEGORIES }, attemptedAt: { gte: new Date(startOfDay.getTime() - 14 * 3_600_000) } } });
      // Approximate local day window (±14 h covers every UTC offset); cap counts both channels as one message.
      if (prefs.maxPerDay === 0 || sentToday / 2 >= prefs.maxPerDay) {
        await record('in_app', 'skipped_cap');
        return results;
      }
    }

    if ((essential || (cat.inApp && prefs.inAppEnabled))) {
      if (await record('in_app', 'sent')) {
        await this.prisma.notification.create({ data: { userId, category, title: content.title, body: content.body, link: content.link ?? null, dedupKey } }).catch((e) => {
          if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')) throw e;
        });
      }
    } else await record('in_app', 'skipped_preference');

    if (essential || (cat.email && prefs.emailEnabled)) {
      const quiet = !essential && isWithinQuietHours(localTimeOf(now, tz), prefs.quietHoursStart, prefs.quietHoursEnd);
      if (quiet) await record('email', 'skipped_quiet_hours');
      else if (await record('email', 'sent')) await this.emails.dispatch({ kind: 'notification', userId }, `notification:${dedupKey}`);
    } else await record('email', 'skipped_preference');
    return results;
  }

  /** Scheduled scan (every 15 min): medication, appointment, estimate and gentle logging reminders. */
  async scan(now = new Date()) {
    const window = await this.lookbackMinutes(now);
    const users = await this.prisma.notificationCategorySetting.findMany({
      where: { category: { in: ['medication_reminders', 'appointment_reminders', 'period_estimates', 'logging_reminders'] }, OR: [{ email: true }, { inApp: true }], user: { status: 'active', emailVerifiedAt: { not: null } } },
      select: { userId: true, category: true },
    });
    const byUser = new Map<string, Set<string>>();
    for (const u of users) byUser.set(u.userId, (byUser.get(u.userId) ?? new Set()).add(u.category));
    let sent = 0;
    for (const [userId, cats] of byUser) {
      try {
        sent += await this.scanUser(userId, cats, now, window);
      } catch (e) {
        this.logger.warn(`Reminder scan failed for one user: ${(e as Error).message}`);
      }
    }
    // The watermark only moves forward (a scan for an earlier instant never shrinks the next look-back).
    const prev = Number(await this.redis.client.get(LAST_SCAN_KEY).catch(() => null));
    if (!prev || now.getTime() > prev) await this.redis.client.set(LAST_SCAN_KEY, String(now.getTime()), 'EX', 7 * 86_400).catch(() => undefined);
    return { users: byUser.size, attempted: sent, lookbackMinutes: window };
  }

  private async scanUser(userId: string, cats: Set<string>, now: Date, window = REMINDER_WINDOW_MIN) {
    const profile = await this.prisma.userProfile.findUnique({ where: { userId }, select: { timezone: true } });
    const tz = profile?.timezone ?? 'UTC';
    const today = todayIn(tz, now);
    const nowMin = minutesOf(localTimeOf(now, tz));
    let n = 0;
    if (cats.has('medication_reminders')) {
      const meds = await this.prisma.medication.findMany({ where: { ownerUserId: userId, reminderTimes: { isEmpty: false }, localDate: { lte: fromLocalDate(today) }, OR: [{ endedOn: null }, { endedOn: { gte: fromLocalDate(today) } }] } });
      for (const m of meds) {
        for (const t of m.reminderTimes) {
          const diff = nowMin - minutesOf(t);
          if (diff >= 0 && diff < window) {
            await this.notify(userId, 'medication_reminders', { title: 'Medication reminder', body: `It's time for a reminder you set (${t}).`, link: '/medications' }, `${userId}:medication:${m.id}:${today}:${t}`, now);
            n++;
          }
        }
      }
    }
    if (cats.has('appointment_reminders') && nowMin >= 9 * 60) {
      const tomorrow = addDays(today, 1);
      const appts = await this.prisma.appointment.findMany({ where: { ownerUserId: userId, reminder: true, status: 'scheduled', localDate: fromLocalDate(tomorrow) }, select: { id: true } });
      for (const a of appts) {
        await this.notify(userId, 'appointment_reminders', { title: 'Upcoming appointment', body: 'You have an appointment tomorrow. Your saved questions are on the appointment page.', link: '/appointments' }, `${userId}:appointment:${a.id}:${tomorrow}`, now);
        n++;
      }
    }
    if (cats.has('period_estimates') && nowMin >= 9 * 60) {
      const user = await this.prisma.user.findUnique({ where: { id: userId }, include: { roles: true, profile: true } });
      if (user) {
        const dto = await this.predictions.latest({ id: userId, email: user.email, emailVerified: true, timezone: tz, roles: [], sessionId: null, status: user.status });
        if (dto.status === 'estimate' && dto.rangeStart && addDays(today, 2) === dto.rangeStart) {
          await this.notify(userId, 'period_estimates', { title: 'Estimated window coming up', body: 'Your estimated period window starts in about two days. It is an estimate and may change.', link: '/cycle' }, `${userId}:estimate:${dto.id}`, now);
          n++;
        }
      }
    }
    if (cats.has('logging_reminders') && nowMin >= 18 * 60 && nowMin < 18 * 60 + window) {
      const since = fromLocalDate(addDays(today, -3));
      const recent = (await this.prisma.symptomLog.count({ where: { ownerUserId: userId, createdAt: { gte: since } } })) + (await this.prisma.moodLog.count({ where: { ownerUserId: userId, createdAt: { gte: since } } }));
      const lastReminder = await this.prisma.notification.findFirst({ where: { userId, category: 'logging_reminders' }, orderBy: { createdAt: 'desc' } });
      if (recent === 0 && (!lastReminder || now.getTime() - lastReminder.createdAt.getTime() > 7 * 86_400_000)) {
        await this.notify(userId, 'logging_reminders', { title: 'A gentle reminder', body: 'If it helps, you can add a quick note about how you are today. Skipping days is completely fine.', link: '/dashboard' }, `${userId}:logging:${today}`, now);
        n++;
      }
    }
    return n;
  }

  /** Cleanup for old notifications (retention). */
  async prune() {
    const cutoff = new Date(Date.now() - 180 * 86_400_000);
    const a = await this.prisma.notification.deleteMany({ where: { createdAt: { lt: cutoff } } });
    const b = await this.prisma.notificationDelivery.deleteMany({ where: { attemptedAt: { lt: cutoff } } });
    return a.count + b.count;
  }
}

