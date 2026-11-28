import { Injectable } from '@nestjs/common';
import {
  DEFAULT_MODULES, ESSENTIAL_NOTIFICATION_CATEGORIES, MODULES, NOTIFICATION_CATEGORIES, permissionsFor,
  type AdminRole, type Goal, type HideableContentTopic, type LifeStage, type MeResponse, type ModuleKey,
} from 'shecare-shared';
import { Errors } from '../../common/errors';
import { currentContext } from '../../common/request-context';
import { FeatureFlagService } from '../../infrastructure/feature-flags';
import { PrismaService, type Tx } from '../../infrastructure/prisma.service';

/** Account bootstrap and the `/me` view model shared by auth and profile endpoints. */
@Injectable()
export class AccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly flags: FeatureFlagService,
  ) {}

  /** Creates the user plus default profile, preferences, modules, notification settings and the essential-processing consent. */
  async createAccount(tx: Tx, input: { email: string; passwordHash: string; timezone: string }) {
    const now = new Date();
    const user = await tx.user.create({
      data: {
        email: input.email,
        passwordHash: input.passwordHash,
        ageConfirmedAt: now,
        termsAcceptedAt: now,
        onboardingStep: 'region',
        profile: { create: { timezone: input.timezone } },
        preference: { create: {} },
        notifPreference: { create: {} },
        moduleSettings: { create: MODULES.map((m) => ({ module: m, enabled: DEFAULT_MODULES.includes(m) })) },
        notifCategories: {
          // Defaults: essential categories on; reminders off until the user opts in (FR-NOTIF-03).
          create: NOTIFICATION_CATEGORIES.map((c) => ({ category: c, email: ESSENTIAL_NOTIFICATION_CATEGORIES.includes(c), inApp: ESSENTIAL_NOTIFICATION_CATEGORIES.includes(c) })),
        },
      },
    });
    const essential = await tx.consentVersion.findFirst({ where: { purpose: 'essential' }, orderBy: { version: 'desc' } });
    if (!essential) throw new Error('Reference data missing: essential consent version');
    const ctx = currentContext();
    await tx.consentRecord.create({
      data: { userId: user.id, consentVersionId: essential.id, purpose: 'essential', granted: true, source: 'registration', ipHash: ctx?.ipHash, userAgent: ctx?.userAgent },
    });
    return user;
  }

  async me(userId: string): Promise<MeResponse> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        profile: true,
        preference: true,
        goals: true,
        lifeStages: { where: { endedAt: null } },
        moduleSettings: true,
        roles: true,
        deletionRequests: { where: { status: 'confirmed' }, orderBy: { requestedAt: 'desc' }, take: 1 },
      },
    });
    if (!user) throw Errors.unauthorized();
    const roles = user.roles.map((r) => r.role as AdminRole);
    const modules = Object.fromEntries(MODULES.map((m) => [m, DEFAULT_MODULES.includes(m)])) as Record<ModuleKey, boolean>;
    for (const s of user.moduleSettings) if (s.module in modules) modules[s.module as ModuleKey] = s.enabled;
    const flags = await this.flags.all();
    const pref = user.preference;
    const pending = user.deletionRequests[0];
    return {
      id: user.id,
      email: user.email,
      emailVerified: Boolean(user.emailVerifiedAt),
      onboardingCompleted: Boolean(user.onboardingCompletedAt),
      onboardingStep: user.onboardingStep,
      createdAt: user.createdAt.toISOString(),
      profile: {
        displayName: user.profile?.displayName ?? null,
        country: user.profile?.country ?? null,
        language: user.profile?.language ?? 'en',
        locale: user.profile?.locale ?? 'en-GB',
        timezone: user.profile?.timezone ?? 'UTC',
      },
      preferences: {
        temperatureUnit: (pref?.temperatureUnit as 'C' | 'F') ?? 'C',
        weightUnit: (pref?.weightUnit as 'kg' | 'lb') ?? 'kg',
        theme: (pref?.theme as 'system' | 'light' | 'dark') ?? 'system',
        typicalCycleLength: pref?.typicalCycleLength ?? null,
        typicalPeriodLength: pref?.typicalPeriodLength ?? null,
        showEstimates: pref?.showEstimates ?? true,
        hiddenContentTopics: (pref?.hiddenContentTopics ?? []) as HideableContentTopic[],
      },
      goals: user.goals.map((g) => g.goal as Goal),
      lifeStages: user.lifeStages.map((s) => s.stage as LifeStage),
      modules,
      roles,
      permissions: permissionsFor(roles),
      flags,
      pendingDeletion: pending ? { scheduledPurgeAt: pending.scheduledPurgeAt.toISOString() } : null,
    };
  }
}
