import { Controller, Get, Patch, Post, Put } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Pregnancy } from '@prisma/client';
import {
  birthRecordSchema, fertilityProfileSchema, fromLocalDate, menopauseProfileSchema, nutritionPreferenceSchema, pregnancySchema, recordUpdate, todayIn, toLocalDate,
} from 'shecare-shared';
import type { z } from 'zod';
import { CurrentUser } from '../../common/auth-decorators';
import { FieldCipher } from '../../common/crypto';
import { Errors } from '../../common/errors';
import type { AuthUser } from '../../common/request-context';
import { UuidParam, ZBody } from '../../common/zod';
import { AuditService, changedFieldNames } from '../../infrastructure/audit';
import { FeatureFlagService } from '../../infrastructure/feature-flags';
import { PrismaService } from '../../infrastructure/prisma.service';

const dateOrNull = (v: string | null | undefined) => (v === undefined ? undefined : v ? fromLocalDate(v) : null);
const out = (d: Date | null | undefined) => (d ? toLocalDate(d) : null);

/**
 * Singleton profiles (fertility journey, menopause stage, nutrition preferences). Created only by user choice
 * (FR-FERT-01, FR-MENO-01); the stage is always user-set, never inferred (NN-9).
 */
@ApiTags('life-stage profiles')
@Controller()
export class ProfilesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly flags: FeatureFlagService,
  ) {}

  @Get('fertility/profile')
  async fertility(@CurrentUser() user: AuthUser) {
    await this.flags.require('module_fertility');
    const p = await this.prisma.fertilityProfile.findUnique({ where: { ownerUserId: user.id } });
    return p ? { id: p.id, status: p.status, startedOn: out(p.startedOn), notes: p.notes, version: p.version, updatedAt: p.updatedAt.toISOString() } : null;
  }

  @Put('fertility/profile')
  async setFertility(@CurrentUser() user: AuthUser, @ZBody(fertilityProfileSchema) body: z.infer<typeof fertilityProfileSchema>) {
    await this.flags.require('module_fertility');
    const data = { status: body.status, startedOn: dateOrNull(body.startedOn) ?? null, notes: body.notes ?? null };
    const p = await this.prisma.fertilityProfile.upsert({ where: { ownerUserId: user.id }, create: { ownerUserId: user.id, ...data }, update: { ...data, version: { increment: 1 } } });
    await this.audit.record({ action: 'fertility_profile.saved', subjectUserId: user.id, resourceType: 'fertility_profile', resourceId: p.id, changedFields: Object.keys(body) });
    return this.fertility(user);
  }

  @Get('menopause/profile')
  async menopause(@CurrentUser() user: AuthUser) {
    const p = await this.prisma.menopauseProfile.findUnique({ where: { ownerUserId: user.id } });
    return p ? { id: p.id, stage: p.stage, lastPeriodDate: out(p.lastPeriodDate), notes: p.notes, version: p.version, updatedAt: p.updatedAt.toISOString() } : null;
  }

  @Patch('menopause/profile')
  async setMenopause(@CurrentUser() user: AuthUser, @ZBody(menopauseProfileSchema) body: z.infer<typeof menopauseProfileSchema>) {
    if (body.lastPeriodDate && body.lastPeriodDate > todayIn(user.timezone)) throw Errors.invalid('DATE_IN_FUTURE', 'The last period date cannot be in the future.');
    const data = { stage: body.stage, lastPeriodDate: dateOrNull(body.lastPeriodDate) ?? null, notes: body.notes ?? null };
    const p = await this.prisma.menopauseProfile.upsert({ where: { ownerUserId: user.id }, create: { ownerUserId: user.id, ...data }, update: { ...data, version: { increment: 1 } } });
    await this.audit.record({ action: 'menopause_profile.saved', subjectUserId: user.id, resourceType: 'menopause_profile', resourceId: p.id, changedFields: Object.keys(body) });
    return this.menopause(user);
  }

  @Get('wellness/nutrition-preferences')
  async nutrition(@CurrentUser() user: AuthUser) {
    await this.flags.require('module_wellness');
    const p = await this.prisma.nutritionPreference.findUnique({ where: { ownerUserId: user.id } });
    return p ? { id: p.id, dietaryPattern: p.dietaryPattern, allergies: p.allergies, notes: p.notes, version: p.version } : null;
  }

  @Put('wellness/nutrition-preferences')
  async setNutrition(@CurrentUser() user: AuthUser, @ZBody(nutritionPreferenceSchema) body: z.infer<typeof nutritionPreferenceSchema>) {
    await this.flags.require('module_wellness');
    const data = { dietaryPattern: body.dietaryPattern ?? null, allergies: body.allergies, notes: body.notes ?? null };
    const p = await this.prisma.nutritionPreference.upsert({ where: { ownerUserId: user.id }, create: { ownerUserId: user.id, ...data }, update: { ...data, version: { increment: 1 } } });
    await this.audit.record({ action: 'nutrition_preference.saved', subjectUserId: user.id, resourceType: 'nutrition_preference', resourceId: p.id, changedFields: Object.keys(body) });
    return this.nutrition(user);
  }
}

const pregnancyUpdate = recordUpdate(pregnancySchema);

/**
 * Pregnancy episodes (FR-PREG-*, DI-3): many per user, each separate. Ending an episode records an end date and
 * keeps every event, appointment and journal entry. The system never infers pregnancy or its outcome (NN-9).
 */
@ApiTags('pregnancy')
@Controller('pregnancies')
export class PregnanciesController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly flags: FeatureFlagService,
    private readonly cipher: FieldCipher,
  ) {}

  private dto(p: Pregnancy & { _count?: { events: number; appointments: number } }) {
    return {
      id: p.id,
      label: p.label,
      startedOn: out(p.startedOn),
      startBasis: p.startBasis,
      estimatedDueDate: out(p.estimatedDueDate),
      estimatedDueDateIsEstimate: true,
      status: p.status,
      endedOn: out(p.endedOn),
      notes: p.notes,
      version: p.version,
      counts: p._count ?? undefined,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    };
  }

  private validate(user: AuthUser, v: { startedOn?: string | null; endedOn?: string | null; status?: string }) {
    const today = todayIn(user.timezone);
    if (v.startedOn && v.startedOn > today) throw Errors.invalid('DATE_IN_FUTURE', 'The start date cannot be in the future.');
    if (v.endedOn && v.endedOn > today) throw Errors.invalid('DATE_IN_FUTURE', 'The end date cannot be in the future.');
    if (v.endedOn && v.startedOn && v.endedOn < v.startedOn) throw Errors.invalid('INVALID_DATE_RANGE', 'The end date must be on or after the start date.');
  }

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    await this.flags.require('module_pregnancy');
    const rows = await this.prisma.pregnancy.findMany({ where: { ownerUserId: user.id }, orderBy: { createdAt: 'desc' }, include: { _count: { select: { events: true, appointments: true } } } });
    return rows.map((r) => this.dto(r));
  }

  @Post()
  async create(@CurrentUser() user: AuthUser, @ZBody(pregnancySchema) body: z.infer<typeof pregnancySchema>) {
    await this.flags.require('module_pregnancy');
    this.validate(user, body);
    const p = await this.prisma.pregnancy.create({
      data: {
        ownerUserId: user.id,
        label: body.label ?? null,
        startedOn: dateOrNull(body.startedOn) ?? null,
        startBasis: body.startBasis ?? null,
        estimatedDueDate: dateOrNull(body.estimatedDueDate) ?? null,
        status: body.status,
        endedOn: body.status === 'ended' ? (dateOrNull(body.endedOn) ?? fromLocalDate(todayIn(user.timezone))) : null,
        notes: body.notes ?? null,
        timezone: user.timezone,
      },
    });
    await this.audit.record({ action: 'pregnancy.created', subjectUserId: user.id, resourceType: 'pregnancy', resourceId: p.id });
    return this.dto(p);
  }

  @Get(':id')
  async get(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    await this.flags.require('module_pregnancy');
    const p = await this.prisma.pregnancy.findFirst({ where: { id, ownerUserId: user.id }, include: { _count: { select: { events: true, appointments: true } } } });
    if (!p) throw Errors.notFound('Pregnancy');
    return this.dto(p);
  }

  @Patch(':id')
  async update(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @ZBody(pregnancyUpdate) body: z.infer<typeof pregnancyUpdate>) {
    await this.flags.require('module_pregnancy');
    const existing = await this.prisma.pregnancy.findFirst({ where: { id, ownerUserId: user.id } });
    if (!existing) throw Errors.notFound('Pregnancy');
    if (existing.version !== body.version) throw Errors.versionConflict(existing.version);
    const merged = { startedOn: body.startedOn !== undefined ? body.startedOn : out(existing.startedOn), endedOn: body.endedOn !== undefined ? body.endedOn : out(existing.endedOn), status: body.status ?? existing.status };
    this.validate(user, merged);
    const data = {
      ...(body.label !== undefined ? { label: body.label } : {}),
      ...(body.startedOn !== undefined ? { startedOn: dateOrNull(body.startedOn) } : {}),
      ...(body.startBasis !== undefined ? { startBasis: body.startBasis } : {}),
      ...(body.estimatedDueDate !== undefined ? { estimatedDueDate: dateOrNull(body.estimatedDueDate) } : {}),
      ...(body.notes !== undefined ? { notes: body.notes } : {}),
      status: merged.status,
      endedOn: merged.status === 'ended' ? (merged.endedOn ? fromLocalDate(merged.endedOn) : fromLocalDate(todayIn(user.timezone))) : null,
    };
    const res = await this.prisma.pregnancy.updateMany({ where: { id, ownerUserId: user.id, version: body.version }, data: { ...data, version: { increment: 1 } } });
    if (res.count !== 1) throw Errors.versionConflict(existing.version + 1);
    await this.audit.record({ action: merged.status === 'ended' && existing.status !== 'ended' ? 'pregnancy.ended' : 'pregnancy.updated', subjectUserId: user.id, resourceType: 'pregnancy', resourceId: id, changedFields: changedFieldNames(existing, data) });
    return this.get(user, id);
  }

  @Get(':id/birth-record')
  async birth(@CurrentUser() user: AuthUser, @UuidParam('id') id: string) {
    await this.flags.require('module_pregnancy');
    const p = await this.prisma.pregnancy.findFirst({ where: { id, ownerUserId: user.id }, include: { birthRecord: true } });
    if (!p) throw Errors.notFound('Pregnancy');
    const b = p.birthRecord;
    return b ? { id: b.id, localDate: out(b.localDate), deliveryType: b.deliveryType, notes: this.cipher.decrypt(b.notes), version: b.version } : null;
  }

  /** Recorded only by the user (FR-PREG-03). Notes are encrypted at application level (G-11). */
  @Put(':id/birth-record')
  async setBirth(@CurrentUser() user: AuthUser, @UuidParam('id') id: string, @ZBody(birthRecordSchema) body: z.infer<typeof birthRecordSchema>) {
    await this.flags.require('module_pregnancy');
    const p = await this.prisma.pregnancy.findFirst({ where: { id, ownerUserId: user.id } });
    if (!p) throw Errors.notFound('Pregnancy');
    if (body.localDate && body.localDate > todayIn(user.timezone)) throw Errors.invalid('DATE_IN_FUTURE', 'This date cannot be in the future.');
    const data = { localDate: dateOrNull(body.localDate) ?? null, deliveryType: body.deliveryType ?? null, notes: this.cipher.encrypt(body.notes ?? null) };
    const b = await this.prisma.birthRecord.upsert({ where: { pregnancyId: id }, create: { ownerUserId: user.id, pregnancyId: id, timezone: user.timezone, ...data }, update: { ...data, version: { increment: 1 } } });
    await this.audit.record({ action: 'birth_record.saved', subjectUserId: user.id, resourceType: 'birth_record', resourceId: b.id });
    return this.birth(user, id);
  }
}
