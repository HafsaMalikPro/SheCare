import { Body, Controller, Get, HttpCode, Patch, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  GOAL_LABELS, GOALS, LIFE_STAGE_LABELS, LIFE_STAGES, MODULE_LABELS, MODULES, STAGE_MODULE_SUGGESTIONS, onboardingProgressSchema,
  setGoalsSchema, setLifeStagesSchema, setModulesSchema, updatePreferencesSchema, updateProfileSchema,
} from 'shecare-shared';
import type { z } from 'zod';
import { AllowUnverified, CurrentUser, Public, PublicCacheable } from '../../common/auth-decorators';
import type { AuthUser } from '../../common/request-context';
import { ZBody } from '../../common/zod';
import { AuditService } from '../../infrastructure/audit';
import { PrismaService } from '../../infrastructure/prisma.service';
import { AccountService } from './account.service';

@ApiTags('profile')
@Controller()
export class UsersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly accounts: AccountService,
    private readonly audit: AuditService,
  ) {}

  @AllowUnverified()
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.accounts.me(user.id);
  }

  /**
   * FR-PROF-02: the timezone is used for new local dates. Changing it never rewrites stored local dates,
   * because day-level events are stored as calendar dates (plus the timezone in force at entry).
   */
  @AllowUnverified()
  @Patch('me')
  async updateProfile(@CurrentUser() user: AuthUser, @ZBody(updateProfileSchema) body: z.infer<typeof updateProfileSchema>) {
    await this.prisma.userProfile.update({ where: { userId: user.id }, data: body });
    await this.audit.record({ action: 'profile.updated', subjectUserId: user.id, resourceType: 'user_profile', resourceId: user.id, changedFields: Object.keys(body) });
    return this.accounts.me(user.id);
  }

  @Get('me/preferences')
  async preferences(@CurrentUser() user: AuthUser) {
    return (await this.accounts.me(user.id)).preferences;
  }

  @Patch('me/preferences')
  async updatePreferences(@CurrentUser() user: AuthUser, @ZBody(updatePreferencesSchema) body: z.infer<typeof updatePreferencesSchema>) {
    await this.prisma.userPreference.update({ where: { userId: user.id }, data: body });
    await this.audit.record({ action: 'preferences.updated', subjectUserId: user.id, resourceType: 'user_preference', resourceId: user.id, changedFields: Object.keys(body) });
    return (await this.accounts.me(user.id)).preferences;
  }

  @Public()
  @PublicCacheable(3600)
  @Get('life-stages')
  lifeStages() {
    return {
      lifeStages: LIFE_STAGES.map((s) => ({ key: s, label: LIFE_STAGE_LABELS[s], suggestedModules: STAGE_MODULE_SUGGESTIONS[s] })),
      goals: GOALS.map((g) => ({ key: g, label: GOAL_LABELS[g] })),
      modules: MODULES.map((m) => ({ key: m, label: MODULE_LABELS[m] })),
    };
  }

  @Get('me/life-stages')
  async myLifeStages(@CurrentUser() user: AuthUser) {
    const rows = await this.prisma.userLifeStage.findMany({ where: { userId: user.id }, orderBy: { startedAt: 'desc' } });
    return {
      current: rows.filter((r) => !r.endedAt).map((r) => r.stage),
      history: rows.map((r) => ({ stage: r.stage, startedAt: r.startedAt.toISOString(), endedAt: r.endedAt?.toISOString() ?? null })),
    };
  }

  /**
   * Life-stage change (§11.5, DI-4): appends history rows and closes removed stages. It writes ONLY to
   * user_life_stages; no health record is touched, and nothing is inferred from logged data (NN-9).
   */
  @Put('me/life-stages')
  async setLifeStages(@CurrentUser() user: AuthUser, @ZBody(setLifeStagesSchema) body: z.infer<typeof setLifeStagesSchema>) {
    const wanted = new Set(body.stages);
    await this.prisma.$transaction(async (tx) => {
      const current = await tx.userLifeStage.findMany({ where: { userId: user.id, endedAt: null } });
      const currentSet = new Set(current.map((c) => c.stage));
      const removed = current.filter((c) => !wanted.has(c.stage as never));
      if (removed.length) await tx.userLifeStage.updateMany({ where: { id: { in: removed.map((r) => r.id) } }, data: { endedAt: new Date() } });
      const added = [...wanted].filter((s) => !currentSet.has(s));
      if (added.length) await tx.userLifeStage.createMany({ data: added.map((stage) => ({ userId: user.id, stage })) });
      await this.audit.record({ action: 'life_stages.updated', subjectUserId: user.id, resourceType: 'user_life_stage', meta: { added: added.join(','), removed: removed.map((r) => r.stage).join(',') } }, tx);
    });
    return this.myLifeStages(user);
  }

  @Get('me/goals')
  async goals(@CurrentUser() user: AuthUser) {
    return (await this.accounts.me(user.id)).goals;
  }

  @Put('me/goals')
  async setGoals(@CurrentUser() user: AuthUser, @ZBody(setGoalsSchema) body: z.infer<typeof setGoalsSchema>) {
    await this.prisma.$transaction([
      this.prisma.userGoal.deleteMany({ where: { userId: user.id, goal: { notIn: body.goals } } }),
      this.prisma.userGoal.createMany({ data: body.goals.map((goal) => ({ userId: user.id, goal })), skipDuplicates: true }),
    ]);
    await this.audit.record({ action: 'goals.updated', subjectUserId: user.id, resourceType: 'user_goal' });
    return (await this.accounts.me(user.id)).goals;
  }

  @Get('me/modules')
  async modules(@CurrentUser() user: AuthUser) {
    return (await this.accounts.me(user.id)).modules;
  }

  /** FR-ONB-04/06: dashboard modules change only when the user changes them; records are never removed. */
  @Put('me/modules')
  async setModules(@CurrentUser() user: AuthUser, @ZBody(setModulesSchema) body: z.infer<typeof setModulesSchema>) {
    await this.prisma.$transaction(
      body.modules.map((m) =>
        this.prisma.userModuleSetting.upsert({
          where: { userId_module: { userId: user.id, module: m.module } },
          create: { userId: user.id, module: m.module, enabled: m.enabled },
          update: { enabled: m.enabled },
        }),
      ),
    );
    await this.audit.record({ action: 'modules.updated', subjectUserId: user.id, resourceType: 'user_module_setting', changedFields: body.modules.map((m) => m.module) });
    return (await this.accounts.me(user.id)).modules;
  }

  /** FR-ONB-07: onboarding can be resumed; progress is saved per step. */
  @Post('onboarding/progress')
  @HttpCode(200)
  async progress(@CurrentUser() user: AuthUser, @ZBody(onboardingProgressSchema) body: z.infer<typeof onboardingProgressSchema>) {
    await this.prisma.user.update({ where: { id: user.id }, data: { onboardingStep: body.step } });
    return { step: body.step };
  }

  @Post('onboarding/complete')
  @HttpCode(200)
  async complete(@CurrentUser() user: AuthUser, @Body() _body: unknown) {
    await this.prisma.user.update({ where: { id: user.id }, data: { onboardingCompletedAt: new Date(), onboardingStep: 'done' } });
    await this.audit.record({ action: 'onboarding.completed', subjectUserId: user.id });
    return this.accounts.me(user.id);
  }
}
