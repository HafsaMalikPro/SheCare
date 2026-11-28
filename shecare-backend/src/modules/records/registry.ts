import {
  appointmentSchema, bbtSchema, cervicalMucusSchema, clinicianSchema, conditionSchema, exerciseSchema, feedingSchema, fertilityLogSchema,
  healthMetricSchema, hydrationSchema, lhTestSchema, medicationLogSchema, medicationSchema, menopauseEpisodeSchema, moodSchema,
  nutritionLogSchema, pcosJournalSchema, postpartumJournalSchema, pregnancyAppointmentSchema, pregnancyEventSchema, pumpingSchema,
  recordUpdate, sleepSchema, spottingSchema, treatmentSchema, triggerSchema, type FeatureFlagKey, type ModuleKey, type RecordType,
} from 'shecare-shared';
import { z } from 'zod';

type Row = Record<string, any>;

/**
 * A health-record resource served by the generic engine. Every resource is owner-scoped (DI-5), versioned
 * (FR-CYC-05), audited (FR-SYM-10) and contributes to the timeline, reports and export with the same date logic.
 */
export interface RecordResourceDef {
  type: RecordType | 'clinician';
  /** URL path under /api/v1. Nested resources use `:parentId`. */
  path: string;
  model: string;
  module: ModuleKey;
  flag?: FeatureFlagKey;
  label: string;
  create: z.ZodType;
  update: z.ZodType;
  /** Columns stored as calendar dates (`@db.Date`). Everything else Date-typed is an instant. */
  dateKeys: string[];
  /** Input field that maps to the `localDate` column when it is named differently (e.g. `startedOn`). */
  localDateFrom?: string;
  /** Dates may be in the future (appointments, medication plans). Logs cannot be future-dated. */
  allowFuture?: boolean;
  /** Fields encrypted at application level (G-11). Encrypted fields are excluded from text search. */
  encrypted?: string[];
  /** Parent resource for nested paths: the parent must belong to the same owner. */
  parent?: { field: string; model: string; label: string };
  /** Foreign keys in the body that must point at the caller's own records (IDOR defence). */
  references?: { field: string; model: string; label: string }[];
  /** Searchable plain-text columns. */
  search?: string[];
  title: (r: Row) => string;
  detail: (r: Row) => string | null;
  /** Not shown in the timeline (reference data such as clinicians). */
  timeline?: boolean;
}

const pretty = (v: unknown) => (typeof v === 'string' ? v.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : '');
const num = (v: unknown) => (v === null || v === undefined ? null : typeof v === 'object' && 'toNumber' in (v as object) ? (v as { toNumber(): number }).toNumber() : Number(v));
const join = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(' · ') || null;
const minutes = (m: number | null | undefined) => (m == null ? null : m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ''}`.trim() : `${m} min`);

/** Update schemas are built from an un-refined base so `.partial()` is allowed; refinements re-run on the merged record in the service. */
const upd = (base: z.ZodObject) => recordUpdate(base);

const metricBase = z.object({
  type: z.enum(['blood_pressure', 'heart_rate', 'weight']),
  localDate: z.string(),
  time: z.string().nullish(),
  value: z.number().positive().max(1000),
  secondaryValue: z.number().positive().max(300).nullish(),
  unit: z.enum(['mmHg', 'bpm', 'kg', 'lb']),
  notes: z.string().trim().max(4000).nullish(),
});
const bbtBase = z.object({
  localDate: z.string(),
  time: z.string().nullish(),
  temperature: z.number().min(30).max(110),
  unit: z.enum(['C', 'F']),
  disturbed: z.boolean(),
  notes: z.string().trim().max(4000).nullish(),
});

export const RECORD_RESOURCES: RecordResourceDef[] = [
  {
    type: 'spotting', path: 'spotting-entries', model: 'spottingEntry', module: 'cycle', label: 'Spotting entry',
    create: spottingSchema, update: upd(spottingSchema), dateKeys: ['localDate'], search: ['notes'],
    title: () => 'Spotting', detail: (r) => (r.colour ? `Colour: ${r.colour}` : null),
  },
  {
    type: 'mood', path: 'mood-logs', model: 'moodLog', module: 'mood', label: 'Mood entry',
    create: moodSchema, update: upd(moodSchema), dateKeys: ['localDate'], search: ['notes'],
    title: (r) => `Mood ${r.mood}/5`, detail: (r) => join(r.tags?.length ? r.tags.map(pretty).join(', ') : null),
  },
  {
    type: 'sleep', path: 'sleep-logs', model: 'sleepLog', module: 'sleep', label: 'Sleep entry',
    create: sleepSchema, update: upd(sleepSchema), dateKeys: ['localDate'], search: ['notes'],
    title: (r) => `Slept ${minutes(r.durationMinutes)}`, detail: (r) => join(r.quality ? `Quality ${r.quality}/5` : null, r.awakenings != null ? `${r.awakenings} awakenings` : null),
  },
  {
    type: 'metric', path: 'health-metrics', model: 'healthMetric', module: 'metrics', label: 'Measurement',
    create: healthMetricSchema, update: upd(metricBase), dateKeys: ['localDate'], search: ['notes'],
    title: (r) => pretty(r.type),
    detail: (r) => (r.type === 'blood_pressure' ? `${num(r.value)}/${num(r.secondaryValue)} ${r.unit}` : `${num(r.value)} ${r.unit}`),
  },
  {
    type: 'pcos_journal', path: 'pcos/journal', model: 'pCOSJournal', module: 'pcos', label: 'Journal entry',
    create: pcosJournalSchema, update: upd(pcosJournalSchema), dateKeys: ['localDate'], search: ['notes', 'title'],
    title: (r) => r.title || `${pretty(r.category)} note`, detail: (r) => join(pretty(r.category), r.tags?.length ? r.tags.join(', ') : null),
  },
  {
    type: 'condition', path: 'conditions', model: 'conditionRecord', module: 'pcos', label: 'Reported condition',
    create: conditionSchema, update: upd(conditionSchema), dateKeys: ['localDate'], encrypted: ['notes'], search: ['name'],
    title: (r) => `${r.name} (self-reported)`, detail: (r) => join(pretty(r.status), r.sinceYear ? `since ${r.sinceYear}` : null),
  },
  {
    type: 'bbt', path: 'fertility/bbt', model: 'bBTLog', module: 'fertility', flag: 'module_fertility', label: 'Temperature',
    create: bbtSchema, update: upd(bbtBase), dateKeys: ['localDate'], search: ['notes'],
    title: (r) => `BBT ${num(r.temperature)?.toFixed(2)} °${r.unit}`, detail: (r) => (r.disturbed ? 'Marked as possibly disturbed (illness, travel, late night…)' : null),
  },
  {
    type: 'lh_test', path: 'fertility/lh-tests', model: 'lHTest', module: 'fertility', flag: 'module_fertility', label: 'LH test',
    create: lhTestSchema, update: upd(lhTestSchema), dateKeys: ['localDate'], search: ['notes', 'brand'],
    title: (r) => `LH test: ${pretty(r.result)}`, detail: (r) => r.brand ?? null,
  },
  {
    type: 'cervical_mucus', path: 'fertility/cervical-mucus', model: 'cervicalMucusLog', module: 'fertility', flag: 'module_fertility', label: 'Cervical mucus',
    create: cervicalMucusSchema, update: upd(cervicalMucusSchema), dateKeys: ['localDate'], search: ['notes'],
    title: (r) => `Cervical mucus: ${pretty(r.type)}`, detail: () => null,
  },
  {
    type: 'fertility_log', path: 'fertility/logs', model: 'fertilityLog', module: 'fertility', flag: 'module_fertility', label: 'Fertility note',
    create: fertilityLogSchema, update: upd(fertilityLogSchema), dateKeys: ['localDate'], search: ['notes'],
    title: (r) => pretty(r.kind), detail: () => null,
  },
  {
    type: 'pregnancy_event', path: 'pregnancies/:parentId/events', model: 'pregnancyEvent', module: 'pregnancy', flag: 'module_pregnancy', label: 'Pregnancy event',
    create: pregnancyEventSchema, update: upd(pregnancyEventSchema), dateKeys: ['localDate'], allowFuture: true, search: ['title', 'notes'],
    parent: { field: 'pregnancyId', model: 'pregnancy', label: 'Pregnancy' },
    title: (r) => r.title, detail: (r) => pretty(r.kind),
  },
  {
    type: 'pregnancy_appointment', path: 'pregnancies/:parentId/appointments', model: 'pregnancyAppointment', module: 'pregnancy', flag: 'module_pregnancy', label: 'Pregnancy appointment',
    create: pregnancyAppointmentSchema, update: upd(pregnancyAppointmentSchema), dateKeys: ['localDate'], allowFuture: true, search: ['purpose', 'provider', 'notes'],
    parent: { field: 'pregnancyId', model: 'pregnancy', label: 'Pregnancy' },
    title: (r) => r.purpose || 'Pregnancy appointment', detail: (r) => join(r.provider, r.location),
  },
  {
    type: 'postpartum_journal', path: 'postpartum/logs', model: 'postpartumJournal', module: 'postpartum', flag: 'module_postpartum', label: 'Recovery journal',
    create: postpartumJournalSchema, update: upd(postpartumJournalSchema), dateKeys: ['localDate'], search: ['notes'],
    references: [{ field: 'pregnancyId', model: 'pregnancy', label: 'Pregnancy' }],
    title: () => 'Recovery check-in',
    detail: (r) => join(r.physicalRecovery ? `Recovery ${r.physicalRecovery}/5` : null, r.painLevel != null ? `Pain ${r.painLevel}/10` : null, r.mood ? `Mood ${r.mood}/5` : null, r.bleeding ? `Bleeding: ${r.bleeding}` : null),
  },
  {
    type: 'feeding', path: 'postpartum/feeding-logs', model: 'feedingLog', module: 'postpartum', flag: 'module_postpartum', label: 'Feeding',
    create: feedingSchema, update: upd(feedingSchema), dateKeys: ['localDate'], search: ['notes'],
    title: (r) => `Feeding: ${pretty(r.method)}`, detail: (r) => join(minutes(r.durationMinutes), r.amountMl != null ? `${r.amountMl} ml` : null),
  },
  {
    type: 'pumping', path: 'postpartum/pumping-logs', model: 'pumpingLog', module: 'postpartum', flag: 'module_postpartum', label: 'Pumping',
    create: pumpingSchema, update: upd(pumpingSchema), dateKeys: ['localDate'], search: ['notes'],
    title: (r) => `Pumping (${r.side})`, detail: (r) => join(minutes(r.durationMinutes), r.amountMl != null ? `${r.amountMl} ml` : null),
  },
  {
    type: 'menopause_episode', path: 'menopause/symptom-episodes', model: 'menopauseSymptomEpisode', module: 'menopause', label: 'Symptom episode',
    create: menopauseEpisodeSchema, update: upd(menopauseEpisodeSchema), dateKeys: ['localDate'], search: ['notes'],
    title: (r) => pretty(r.symptom), detail: (r) => join(`Severity ${r.severity}/5`, minutes(r.durationMinutes)),
  },
  {
    type: 'trigger', path: 'menopause/triggers', model: 'triggerObservation', module: 'menopause', label: 'Trigger',
    create: triggerSchema, update: upd(triggerSchema), dateKeys: ['localDate'], search: ['notes'],
    references: [{ field: 'episodeId', model: 'menopauseSymptomEpisode', label: 'Symptom episode' }],
    title: (r) => `Possible trigger: ${pretty(r.trigger)}`, detail: () => null,
  },
  {
    type: 'treatment', path: 'menopause/treatments', model: 'treatmentRecord', module: 'menopause', label: 'Treatment',
    create: treatmentSchema, update: upd(treatmentSchema), dateKeys: ['localDate', 'endedOn'], localDateFrom: 'startedOn', allowFuture: true, search: ['name', 'notes'],
    title: (r) => r.name, detail: (r) => join(pretty(r.kind), r.endedOn ? `until ${r.endedOn}` : 'ongoing'),
  },
  {
    type: 'medication', path: 'medications', model: 'medication', module: 'medications', label: 'Medication',
    create: medicationSchema, update: upd(medicationSchema), dateKeys: ['localDate', 'endedOn'], localDateFrom: 'startedOn', allowFuture: true, search: ['name', 'notes'],
    title: (r) => `Started ${r.name}`, detail: (r) => join(r.dose, r.schedule, r.endedOn ? `until ${r.endedOn}` : null),
  },
  {
    type: 'medication_log', path: 'medication-logs', model: 'medicationLog', module: 'medications', label: 'Medication dose',
    create: medicationLogSchema, update: upd(medicationLogSchema.omit({ medicationId: true })), dateKeys: ['localDate'], search: ['notes'],
    references: [{ field: 'medicationId', model: 'medication', label: 'Medication' }],
    title: (r) => `${r.medication?.name ?? 'Medication'}: ${r.status}`, detail: () => null,
  },
  {
    type: 'clinician', path: 'clinicians', model: 'clinicianReference', module: 'appointments', label: 'Clinician', timeline: false,
    create: clinicianSchema, update: upd(clinicianSchema), dateKeys: [], search: ['name', 'clinic'],
    title: (r) => r.name, detail: (r) => join(r.specialty, r.clinic),
  },
  {
    type: 'appointment', path: 'appointments', model: 'appointment', module: 'appointments', label: 'Appointment',
    create: appointmentSchema, update: upd(appointmentSchema), dateKeys: ['localDate'], allowFuture: true, search: ['title', 'notes', 'questions'],
    references: [{ field: 'clinicianId', model: 'clinicianReference', label: 'Clinician' }],
    title: (r) => r.title, detail: (r) => join(pretty(r.status), r.clinician?.name, r.location),
  },
  {
    type: 'hydration', path: 'wellness/hydration', model: 'hydrationLog', module: 'wellness', flag: 'module_wellness', label: 'Hydration',
    create: hydrationSchema, update: upd(hydrationSchema), dateKeys: ['localDate'], search: ['notes'],
    title: (r) => `${r.amountMl} ml water`, detail: () => null,
  },
  {
    type: 'exercise', path: 'wellness/exercise', model: 'exerciseLog', module: 'wellness', flag: 'module_wellness', label: 'Exercise',
    create: exerciseSchema, update: upd(exerciseSchema), dateKeys: ['localDate'], search: ['activity', 'notes'],
    title: (r) => r.activity, detail: (r) => join(minutes(r.durationMinutes), r.intensity ? pretty(r.intensity) : null),
  },
  {
    type: 'nutrition', path: 'wellness/nutrition', model: 'nutritionLog', module: 'wellness', flag: 'module_wellness', label: 'Meal',
    create: nutritionLogSchema, update: upd(nutritionLogSchema), dateKeys: ['localDate'], search: ['description', 'notes'],
    title: (r) => `${pretty(r.meal)}: ${r.description}`, detail: () => null,
  },
];

export function resourceByType(type: string) {
  return RECORD_RESOURCES.find((d) => d.type === type);
}

/** Relations to include when reading a resource (for titles). */
export function includeFor(def: RecordResourceDef): Record<string, boolean | object> | undefined {
  if (def.model === 'medicationLog') return { medication: { select: { name: true } } };
  if (def.model === 'appointment') return { clinician: { select: { name: true } } };
  return undefined;
}
