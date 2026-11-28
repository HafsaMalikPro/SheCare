import { z } from 'zod';
import {
  ADMIN_ROLES, APPOINTMENT_STATUSES, CERVICAL_MUCUS_TYPES, CONDITION_STATUSES, CONSENT_PURPOSES, CONTENT_KINDS, DELIVERY_TYPES,
  EXERCISE_INTENSITIES, FEEDING_METHODS, HIDEABLE_CONTENT_TOPICS, FERTILITY_LOG_KINDS, FLOW_LEVELS, GOALS, HEALTH_METRIC_TYPES, LH_RESULTS, LIFE_STAGES,
  MEAL_TYPES, MEDICATION_LOG_STATUSES, MENOPAUSE_STAGES, MENOPAUSE_SYMPTOMS, MODULES, MOOD_TAGS, NOTIFICATION_CATEGORIES,
  PCOS_JOURNAL_CATEGORIES, PREGNANCY_EVENT_KINDS, PREGNANCY_START_BASIS, PUMPING_SIDES, RECORD_TYPES, SUPPORT_CATEGORIES,
  SYMPTOM_CATEGORIES, TREATMENT_KINDS, TRIGGER_TYPES,
  PLAN_INTERVALS,
} from './constants';
import { isValidLocalDate, isValidTime, isValidTimeZone } from './dates';

/* ───────────────────────── primitives ───────────────────────── */

export const localDate = z.string().refine(isValidLocalDate, { message: 'Use a valid date (YYYY-MM-DD)' });
export const timeOfDay = z.string().refine(isValidTime, { message: 'Use a valid time (HH:mm)' });
export const timezone = z.string().refine(isValidTimeZone, { message: 'Unknown timezone' });
export const instant = z.iso.datetime({ offset: true, message: 'Use an ISO 8601 date-time with offset' });
export const uuid = z.uuid();
export const notes = z.string().trim().max(4000).nullish();
export const shortText = (max = 120) => z.string().trim().min(1, 'Required').max(max);
export const optionalText = (max = 200) => z.string().trim().max(max).nullish();
export const severity = z.number().int().min(1).max(5);
export const version = z.number().int().min(1);
export const tags = z.array(z.string().trim().min(1).max(40)).max(20);
export const email = z.email({ message: 'Enter a valid email address' }).trim().toLowerCase().max(254);
/** OWASP: length over composition rules. 10–128 characters. */
export const password = z.string().min(10, 'Use at least 10 characters').max(128, 'Use at most 128 characters');

/* ───────────────────────── auth ───────────────────────── */

export const registerSchema = z.object({
  email,
  password,
  ageConfirmed: z.literal(true, { message: 'You must be 18 or over to use SheCare' }),
  acceptTerms: z.literal(true, { message: 'Please accept the terms and privacy notice' }),
  timezone: timezone.optional(),
});
export const loginSchema = z.object({ email, password: z.string().min(1, 'Required').max(128) });
export const tokenSchema = z.object({ token: z.string().min(20).max(200) });
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({ token: z.string().min(20).max(200), password });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1).max(128), newPassword: password });
export const changeEmailSchema = z.object({ newEmail: email, currentPassword: z.string().min(1).max(128) });
export const revokeAllSessionsSchema = z.object({ exceptCurrent: z.boolean().default(true) });

/* ───────────────────────── profile & onboarding ───────────────────────── */

export const updateProfileSchema = z.object({
  displayName: z.string().trim().max(80).nullish(),
  country: z.string().trim().regex(/^[A-Z]{2}$/, 'Use a 2-letter country code').nullish(),
  language: z.string().trim().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/).optional(),
  locale: z.string().trim().regex(/^[a-z]{2,3}(-[A-Z]{2})?$/).optional(),
  timezone: timezone.optional(),
});
export const updatePreferencesSchema = z.object({
  temperatureUnit: z.enum(['C', 'F']).optional(),
  weightUnit: z.enum(['kg', 'lb']).optional(),
  theme: z.enum(['system', 'light', 'dark']).optional(),
  typicalCycleLength: z.number().int().min(15).max(90).nullish(),
  typicalPeriodLength: z.number().int().min(1).max(15).nullish(),
  showEstimates: z.boolean().optional(),
  hiddenContentTopics: z.array(z.enum(HIDEABLE_CONTENT_TOPICS)).max(HIDEABLE_CONTENT_TOPICS.length).optional(),
});
export const setLifeStagesSchema = z.object({ stages: z.array(z.enum(LIFE_STAGES)).max(LIFE_STAGES.length) });
export const setGoalsSchema = z.object({ goals: z.array(z.enum(GOALS)).max(GOALS.length) });
export const setModulesSchema = z.object({
  modules: z.array(z.object({ module: z.enum(MODULES), enabled: z.boolean() })).min(1).max(MODULES.length),
});
export const onboardingProgressSchema = z.object({ step: z.enum(['region', 'goals', 'history', 'consent', 'notifications', 'done']) });

/* ───────────────────────── consent & privacy ───────────────────────── */

export const consentChangeSchema = z.object({
  changes: z.array(z.object({ purpose: z.enum(CONSENT_PURPOSES), granted: z.boolean() })).min(1).max(CONSENT_PURPOSES.length),
});
export const deletionRequestSchema = z.object({
  password: z.string().min(1).max(128),
  confirmText: z.literal('DELETE', { message: 'Type DELETE to confirm' }),
});

/* ───────────────────────── cycle ───────────────────────── */

export const flowItem = z.object({ localDate, flow: z.enum(FLOW_LEVELS) });
export const createPeriodEntrySchema = z.object({
  startDate: localDate,
  endDate: localDate.nullish(),
  notes,
  source: z.enum(['manual', 'from_estimate_prompt']).default('manual'),
  flows: z.array(flowItem).max(20).optional(),
});
export const updatePeriodEntrySchema = z.object({
  version,
  startDate: localDate.optional(),
  endDate: localDate.nullish(),
  notes,
  flows: z.array(flowItem).max(20).optional(),
});
export const spottingSchema = z.object({ localDate, notes, colour: z.enum(['pink', 'red', 'brown', 'other']).nullish() });
export const updateSpottingSchema = spottingSchema.partial().extend({ version });
export const calendarQuerySchema = z.object({ from: localDate, to: localDate });

/* ───────────────────────── symptoms ───────────────────────── */

const symptomRef = {
  symptomDefinitionId: uuid.nullish(),
  customSymptomId: uuid.nullish(),
};
const exactlyOneRef = (v: { symptomDefinitionId?: string | null; customSymptomId?: string | null }) =>
  Boolean(v.symptomDefinitionId) !== Boolean(v.customSymptomId);

export const createSymptomLogSchema = z
  .object({ ...symptomRef, localDate, time: timeOfDay.nullish(), severity: severity.nullish(), notes, tags: tags.optional() })
  .refine(exactlyOneRef, { message: 'Choose exactly one symptom', path: ['symptomDefinitionId'] });
export const updateSymptomLogSchema = z.object({ version, localDate: localDate.optional(), time: timeOfDay.nullish(), severity: severity.nullish(), notes, tags: tags.optional() });
export const batchSymptomLogSchema = z.object({
  localDate,
  time: timeOfDay.nullish(),
  notes,
  items: z
    .array(z.object({ ...symptomRef, severity: severity.nullish() }).refine(exactlyOneRef, { message: 'Choose exactly one symptom' }))
    .min(1, 'Choose at least one symptom')
    .max(40),
});
export const customSymptomSchema = z.object({ name: shortText(60), category: z.enum(SYMPTOM_CATEGORIES).default('other') });
export const updateCustomSymptomSchema = z.object({ name: shortText(60).optional(), category: z.enum(SYMPTOM_CATEGORIES).optional(), archived: z.boolean().optional() });
export const symptomTemplateSchema = z.object({
  name: shortText(60),
  items: z.array(z.object(symptomRef).refine(exactlyOneRef, { message: 'Choose exactly one symptom' })).min(1).max(30),
});
export const symptomFavouriteSchema = z.object(symptomRef).refine(exactlyOneRef, { message: 'Choose exactly one symptom' });

/* ───────────────────────── generic owned records ─────────────────────────
 * Each schema is the create body; updates use `.partial()` plus `version` (see recordUpdate()).
 * Timed events carry `occurredAt` (instant) and the server derives `localDate` in the user's timezone.
 */

export const moodSchema = z.object({ localDate, time: timeOfDay.nullish(), mood: z.number().int().min(1).max(5), tags: z.array(z.enum(MOOD_TAGS)).max(12).default([]), notes });
export const sleepSchema = z.object({
  localDate,
  durationMinutes: z.number().int().min(0).max(24 * 60),
  quality: z.number().int().min(1).max(5).nullish(),
  bedtime: timeOfDay.nullish(),
  wakeTime: timeOfDay.nullish(),
  awakenings: z.number().int().min(0).max(50).nullish(),
  notes,
});
export const healthMetricSchema = z
  .object({
    type: z.enum(HEALTH_METRIC_TYPES),
    localDate,
    time: timeOfDay.nullish(),
    value: z.number().positive().max(1000),
    secondaryValue: z.number().positive().max(300).nullish(),
    unit: z.enum(['mmHg', 'bpm', 'kg', 'lb']),
    notes,
  })
  .refine((v) => v.type !== 'blood_pressure' || (v.unit === 'mmHg' && v.secondaryValue != null), { message: 'Blood pressure needs systolic and diastolic values in mmHg', path: ['secondaryValue'] })
  .refine((v) => v.type !== 'heart_rate' || v.unit === 'bpm', { message: 'Heart rate is recorded in bpm', path: ['unit'] })
  .refine((v) => v.type !== 'weight' || v.unit === 'kg' || v.unit === 'lb', { message: 'Weight is recorded in kg or lb', path: ['unit'] });

export const pcosJournalSchema = z.object({ localDate, category: z.enum(PCOS_JOURNAL_CATEGORIES), title: optionalText(120), notes: z.string().trim().min(1, 'Required').max(4000), tags: tags.default([]) });
export const conditionSchema = z.object({ name: shortText(120), status: z.enum(CONDITION_STATUSES), sinceYear: z.number().int().min(1900).max(2200).nullish(), notes });

export const fertilityProfileSchema = z.object({ status: z.enum(['active', 'paused', 'ended']), startedOn: localDate.nullish(), notes });
export const bbtSchema = z.object({ localDate, time: timeOfDay.nullish(), temperature: z.number().min(30).max(110), unit: z.enum(['C', 'F']), disturbed: z.boolean().default(false), notes })
  .refine((v) => (v.unit === 'C' ? v.temperature >= 34 && v.temperature <= 42 : v.temperature >= 93 && v.temperature <= 108), { message: 'Temperature is outside the plausible range for the unit', path: ['temperature'] });
export const lhTestSchema = z.object({ localDate, time: timeOfDay.nullish(), result: z.enum(LH_RESULTS), brand: optionalText(80), notes });
export const cervicalMucusSchema = z.object({ localDate, type: z.enum(CERVICAL_MUCUS_TYPES), notes });
export const fertilityLogSchema = z.object({ localDate, kind: z.enum(FERTILITY_LOG_KINDS), notes });

export const pregnancySchema = z.object({
  label: optionalText(80),
  startedOn: localDate.nullish(),
  startBasis: z.enum(PREGNANCY_START_BASIS).nullish(),
  estimatedDueDate: localDate.nullish(),
  status: z.enum(['active', 'ended']).default('active'),
  endedOn: localDate.nullish(),
  notes,
});
export const pregnancyEventSchema = z.object({ localDate, kind: z.enum(PREGNANCY_EVENT_KINDS), title: shortText(120), notes });
export const pregnancyAppointmentSchema = z.object({ localDate, time: timeOfDay.nullish(), provider: optionalText(120), location: optionalText(160), purpose: optionalText(160), notes });
export const birthRecordSchema = z.object({ localDate: localDate.nullish(), deliveryType: z.enum(DELIVERY_TYPES).nullish(), notes });

export const postpartumJournalSchema = z.object({
  localDate,
  pregnancyId: uuid.nullish(),
  physicalRecovery: z.number().int().min(1).max(5).nullish(),
  painLevel: z.number().int().min(0).max(10).nullish(),
  bleeding: z.enum(['none', 'light', 'moderate', 'heavy']).nullish(),
  mood: z.number().int().min(1).max(5).nullish(),
  notes,
});
export const feedingSchema = z.object({ localDate, time: timeOfDay.nullish(), method: z.enum(FEEDING_METHODS), durationMinutes: z.number().int().min(0).max(300).nullish(), amountMl: z.number().int().min(0).max(1000).nullish(), notes });
export const pumpingSchema = z.object({ localDate, time: timeOfDay.nullish(), side: z.enum(PUMPING_SIDES), durationMinutes: z.number().int().min(0).max(300).nullish(), amountMl: z.number().int().min(0).max(1000).nullish(), notes });

export const menopauseProfileSchema = z.object({ stage: z.enum(MENOPAUSE_STAGES), lastPeriodDate: localDate.nullish(), notes });
export const menopauseEpisodeSchema = z.object({ localDate, time: timeOfDay.nullish(), symptom: z.enum(MENOPAUSE_SYMPTOMS), severity, durationMinutes: z.number().int().min(0).max(1440).nullish(), notes });
export const triggerSchema = z.object({ localDate, time: timeOfDay.nullish(), trigger: z.enum(TRIGGER_TYPES), episodeId: uuid.nullish(), notes });
export const treatmentSchema = z.object({ name: shortText(120), kind: z.enum(TREATMENT_KINDS), startedOn: localDate, endedOn: localDate.nullish(), notes });

export const medicationSchema = z.object({
  name: shortText(120),
  dose: optionalText(80),
  schedule: optionalText(160),
  startedOn: localDate.nullish(),
  endedOn: localDate.nullish(),
  reminderTimes: z.array(timeOfDay).max(6).default([]),
  notes,
});
export const medicationLogSchema = z.object({ medicationId: uuid, localDate, time: timeOfDay.nullish(), status: z.enum(MEDICATION_LOG_STATUSES), notes });
export const clinicianSchema = z.object({ name: shortText(120), specialty: optionalText(120), clinic: optionalText(160), contact: optionalText(200), notes });
export const appointmentSchema = z.object({
  title: shortText(120),
  localDate,
  time: timeOfDay.nullish(),
  clinicianId: uuid.nullish(),
  location: optionalText(160),
  status: z.enum(APPOINTMENT_STATUSES).default('scheduled'),
  reminder: z.boolean().default(false),
  questions: z.string().trim().max(4000).nullish(),
  notes,
});

export const hydrationSchema = z.object({ localDate, amountMl: z.number().int().min(1).max(10000), notes });
export const exerciseSchema = z.object({ localDate, time: timeOfDay.nullish(), activity: shortText(80), durationMinutes: z.number().int().min(1).max(1440), intensity: z.enum(EXERCISE_INTENSITIES).nullish(), notes });
export const nutritionLogSchema = z.object({ localDate, meal: z.enum(MEAL_TYPES), description: shortText(300), notes });
export const nutritionPreferenceSchema = z.object({ dietaryPattern: optionalText(80), allergies: z.array(z.string().trim().min(1).max(60)).max(30).default([]), notes });

/**
 * Update schema for a record resource: every field optional plus the required `version`.
 * Defaults are removed first: Zod keeps `.default()` inside `.partial()`, which would overwrite stored values
 * with defaults on PATCH. (Schemas with refinements must pass their un-refined base object.)
 */
export function recordUpdate<T extends z.ZodObject>(schema: T): z.ZodType<Partial<z.output<T>> & { version: number }> {
  const shape: Record<string, z.ZodType> = {};
  for (const [k, v] of Object.entries(schema.shape as Record<string, z.ZodType>)) {
    shape[k] = v instanceof z.ZodDefault ? (v.unwrap() as z.ZodType) : v;
  }
  return z.object(shape).partial().extend({ version }) as unknown as z.ZodType<Partial<z.output<T>> & { version: number }>;
}

/** Query for owner-scoped history lists: optional local-date range (validated, from ≤ to) and cursor paging. */
export const listQuerySchema = z
  .object({
    from: localDate.optional(),
    to: localDate.optional(),
    cursor: z.string().max(400).optional(),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: '"from" must be on or before "to"', path: ['from'] });

/* ───────────────────────── timeline, insights, reports ───────────────────────── */

export const timelineQuerySchema = z.object({
  from: localDate.optional(),
  to: localDate.optional(),
  types: z.preprocess((v) => (typeof v === 'string' ? v.split(',').filter(Boolean) : v), z.array(z.enum(RECORD_TYPES)).optional()),
  q: z.string().trim().max(100).optional(),
  cursor: z.string().max(400).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});
export const createReportSchema = z.object({
  from: localDate,
  to: localDate,
  categories: z.array(z.enum(RECORD_TYPES)).min(1, 'Choose at least one category').max(RECORD_TYPES.length),
  format: z.enum(['pdf', 'csv']),
  template: z.enum(['basic', 'doctor']).default('basic'),
  includeNotes: z.boolean().default(true),
});
export const reportPreviewQuerySchema = z.object({
  from: localDate,
  to: localDate,
  categories: z.preprocess((v) => (typeof v === 'string' ? v.split(',').filter(Boolean) : v), z.array(z.enum(RECORD_TYPES)).min(1)),
});

/* ───────────────────────── documents ───────────────────────── */

export const DOCUMENT_MIME_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'] as const;
export const DOCUMENT_MAX_BYTES = 15 * 1024 * 1024;
export const documentUploadSchema = z.object({
  fileName: z.string().trim().min(1).max(160),
  mimeType: z.enum(DOCUMENT_MIME_TYPES, { message: 'Upload a PDF, PNG, JPEG or WebP file' }),
  sizeBytes: z.number().int().min(1).max(DOCUMENT_MAX_BYTES, 'Files can be up to 15 MB'),
  category: z.enum(['lab_result', 'imaging', 'letter', 'prescription', 'other']).default('other'),
  notes,
});
export const documentCompleteSchema = z.object({ documentId: uuid });

/* ───────────────────────── notifications ───────────────────────── */

export const notificationPreferencesSchema = z.object({
  emailEnabled: z.boolean(),
  inAppEnabled: z.boolean(),
  pauseAll: z.boolean(),
  quietHoursStart: timeOfDay.nullable(),
  quietHoursEnd: timeOfDay.nullable(),
  maxPerDay: z.number().int().min(0).max(10),
  categories: z.array(z.object({ category: z.enum(NOTIFICATION_CATEGORIES), email: z.boolean(), inApp: z.boolean() })).max(NOTIFICATION_CATEGORIES.length),
});

/* ───────────────────────── support & public ───────────────────────── */

export const supportTicketSchema = z.object({ subject: shortText(140), message: z.string().trim().min(10, 'Please add a little more detail').max(5000), category: z.enum(SUPPORT_CATEGORIES) });
export const supportReplySchema = z.object({ body: z.string().trim().min(1).max(5000) });
export const contactSchema = z.object({
  name: shortText(80),
  email,
  subject: shortText(140),
  message: z.string().trim().min(10, 'Please add a little more detail').max(5000),
  /** Honeypot: real users never fill this field. */
  website: z.string().max(0).optional(),
});

/* ───────────────────────── content & AI ───────────────────────── */

export const slug = z.string().trim().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Lowercase letters, numbers and dashes').min(3).max(100);
export const createArticleSchema = z.object({ slug, categoryId: uuid, kind: z.enum(CONTENT_KINDS).default('article'), locale: z.string().default('en') });
export const contentVersionSchema = z.object({
  title: shortText(160),
  summary: z.string().trim().min(1).max(400),
  body: z.string().trim().min(1).max(60000),
  sourceIds: z.array(uuid).max(40).default([]),
  reviewIntervalDays: z.number().int().min(30).max(730).default(365),
});
export const contentReviewSchema = z.object({ decision: z.enum(['approved', 'changes_requested']), comments: z.string().trim().max(4000).nullish() });
export const medicalSourceSchema = z.object({ title: shortText(300), publisher: shortText(160), url: z.url({ protocol: /^https$/ }), publishedOn: localDate.nullish() });
export const categorySchema = z.object({ slug, name: shortText(80), description: optionalText(300), sortOrder: z.number().int().min(0).max(1000).default(0) });
export const reviewerProfileSchema = z.object({ credentials: shortText(200), displayName: shortText(120) });

export const assistantMessageSchema = z.object({ content: z.string().trim().min(1).max(2000), includeMyRecords: z.boolean().default(false) });
export const assistantFeedbackSchema = z.object({ rating: z.enum(['helpful', 'not_helpful', 'report']), comment: z.string().trim().max(1000).nullish() });
export const promptVersionSchema = z.object({ systemPrompt: z.string().trim().min(50).max(20000), notes: optionalText(400) });

/* ───────────────────────── billing & admin ───────────────────────── */

export const checkoutSchema = z.object({ planCode: z.string().trim().min(1).max(60) });
export const planSchema = z.object({
  code: z.string().trim().regex(/^[a-z0-9_]+$/).min(2).max(60),
  name: shortText(80),
  description: optionalText(400),
  priceCents: z.number().int().min(0).max(1_000_000),
  currency: z.string().regex(/^[A-Z]{3}$/),
  interval: z.enum(PLAN_INTERVALS),
  providerPriceId: optionalText(120),
  features: z.array(z.string()).max(20).default([]),
  active: z.boolean().default(true),
});
export const featureFlagUpdateSchema = z.object({ enabled: z.boolean() });
export const roleChangeSchema = z.object({ role: z.enum(ADMIN_ROLES), grant: z.boolean() });
export const ticketStatusSchema = z.object({ status: z.enum(['open', 'pending', 'resolved', 'closed']) });
export const privacyAccessSchema = z.object({ reason: z.string().trim().min(10).max(500) });

/* ───────────────────────── import ───────────────────────── */

export const importCreateSchema = z.object({
  kind: z.enum(['periods', 'symptoms']),
  fileName: z.string().trim().min(1).max(160),
  csv: z.string().min(1).max(2_000_000),
});
export const importCommitSchema = z.object({
  mapping: z.record(z.string(), z.string().max(120)),
  skipDuplicates: z.boolean().default(true),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type CreatePeriodEntryInput = z.infer<typeof createPeriodEntrySchema>;
export type UpdatePeriodEntryInput = z.infer<typeof updatePeriodEntrySchema>;
export type BatchSymptomLogInput = z.infer<typeof batchSymptomLogSchema>;
export type CreateReportInput = z.infer<typeof createReportSchema>;
export type TimelineQuery = z.infer<typeof timelineQuerySchema>;
export type NotificationPreferencesInput = z.infer<typeof notificationPreferencesSchema>;
