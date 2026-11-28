/**
 * Domain constants shared by the API and the web app. One source of truth (NFR-MAINT-01).
 * Lists marked [Proposed] come from PROJECT_DOCUMENTATION.md §25 gap recommendations.
 */

/** Life stages [Proposed G-18]. Multi-select. Drive dashboard configuration only (FR-ONB-06). */
export const LIFE_STAGES = [
  'general_cycle',
  'irregular_pcos',
  'trying_to_conceive',
  'pregnancy',
  'postpartum',
  'perimenopause',
  'menopause',
  'post_menopause',
] as const;
export type LifeStage = (typeof LIFE_STAGES)[number];

export const LIFE_STAGE_LABELS: Record<LifeStage, string> = {
  general_cycle: 'Tracking my cycle',
  irregular_pcos: 'Irregular cycles or PCOS',
  trying_to_conceive: 'Trying to conceive',
  pregnancy: 'Pregnancy',
  postpartum: 'Postpartum',
  perimenopause: 'Perimenopause',
  menopause: 'Menopause',
  post_menopause: 'Post-menopause',
};

export const GOALS = [
  'track_cycle',
  'understand_symptoms',
  'manage_pcos',
  'trying_to_conceive',
  'pregnancy_support',
  'postpartum_recovery',
  'menopause_support',
  'sleep_and_mood',
  'appointment_prep',
  'medications',
  'general_wellbeing',
] as const;
export type Goal = (typeof GOALS)[number];

export const GOAL_LABELS: Record<Goal, string> = {
  track_cycle: 'Keep a clear cycle record',
  understand_symptoms: 'Understand my symptoms',
  manage_pcos: 'Organise PCOS or irregular-cycle records',
  trying_to_conceive: 'Organise trying-to-conceive records',
  pregnancy_support: 'Keep pregnancy records',
  postpartum_recovery: 'Track my postpartum recovery',
  menopause_support: 'Track perimenopause or menopause changes',
  sleep_and_mood: 'Notice sleep and mood patterns',
  appointment_prep: 'Prepare for healthcare appointments',
  medications: 'Keep track of medications',
  general_wellbeing: 'General wellbeing',
};

/** Modules a user can switch on. A module never requires a menstrual cycle unless it is the cycle module (FR-CYC-08). */
export const MODULES = [
  'cycle',
  'symptoms',
  'mood',
  'sleep',
  'metrics',
  'pcos',
  'fertility',
  'pregnancy',
  'postpartum',
  'menopause',
  'medications',
  'appointments',
  'documents',
  'wellness',
  'education',
  'assistant',
] as const;
export type ModuleKey = (typeof MODULES)[number];

export const MODULE_LABELS: Record<ModuleKey, string> = {
  cycle: 'Cycle calendar',
  symptoms: 'Symptoms',
  mood: 'Mood',
  sleep: 'Sleep',
  metrics: 'Health measurements',
  pcos: 'PCOS & irregular cycles',
  fertility: 'Fertility signals',
  pregnancy: 'Pregnancy',
  postpartum: 'Postpartum',
  menopause: 'Perimenopause & menopause',
  medications: 'Medications',
  appointments: 'Appointments',
  documents: 'Documents',
  wellness: 'Hydration, exercise & nutrition',
  education: 'Education library',
  assistant: 'Education assistant',
};

/** Modules switched on by default for a new account. Everything else is opt-in by the user. */
export const DEFAULT_MODULES: ModuleKey[] = ['symptoms', 'mood', 'sleep', 'education'];

/**
 * Modules suggested when a user picks a life stage or goal. A suggestion only pre-ticks a checkbox in
 * onboarding; the user confirms. Nothing is inferred from logged data (NN-9).
 */
export const STAGE_MODULE_SUGGESTIONS: Record<LifeStage, ModuleKey[]> = {
  general_cycle: ['cycle', 'symptoms', 'mood'],
  irregular_pcos: ['cycle', 'pcos', 'symptoms', 'metrics'],
  trying_to_conceive: ['cycle', 'fertility', 'appointments'],
  pregnancy: ['pregnancy', 'appointments', 'symptoms'],
  postpartum: ['postpartum', 'mood', 'sleep'],
  perimenopause: ['menopause', 'cycle', 'sleep', 'mood'],
  menopause: ['menopause', 'sleep', 'mood'],
  post_menopause: ['menopause', 'sleep', 'metrics'],
};

/** Purpose-specific consent [Proposed G-16]. `essential` cannot be withdrawn without deleting the account. */
export const CONSENT_PURPOSES = ['essential', 'product_analytics', 'research', 'ai_processing', 'marketing_email'] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number];
export const OPTIONAL_CONSENT_PURPOSES: ConsentPurpose[] = ['product_analytics', 'research', 'ai_processing', 'marketing_email'];

export const ADMIN_ROLES = ['support_agent', 'content_editor', 'clinical_reviewer', 'privacy_officer', 'super_admin'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

export const ADMIN_ROLE_LABELS: Record<AdminRole, string> = {
  support_agent: 'Support agent',
  content_editor: 'Content editor',
  clinical_reviewer: 'Clinical reviewer',
  privacy_officer: 'Privacy officer',
  super_admin: 'Super admin',
};

/** Admin permissions. Mapping to roles follows the §7.2 permission matrix (deny by default). */
export const PERMISSIONS = [
  'content.draft',
  'content.review',
  'content.publish',
  'privacy.requests',
  'audit.read',
  'support.manage',
  'flags.manage',
  'roles.manage',
  'users.metadata',
  'subscriptions.manage',
  'system.health',
  'ai.prompts',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<AdminRole, Permission[]> = {
  support_agent: ['support.manage', 'users.metadata'],
  content_editor: ['content.draft'],
  clinical_reviewer: ['content.draft', 'content.review', 'content.publish'],
  privacy_officer: ['privacy.requests', 'audit.read'],
  super_admin: ['content.draft', 'flags.manage', 'roles.manage', 'audit.read', 'support.manage', 'users.metadata', 'subscriptions.manage', 'system.health', 'ai.prompts'],
};

export function permissionsFor(roles: readonly AdminRole[]): Permission[] {
  return [...new Set(roles.flatMap((r) => ROLE_PERMISSIONS[r] ?? []))];
}

export const FLOW_LEVELS = ['light', 'medium', 'heavy', 'very_heavy'] as const;
export type FlowLevel = (typeof FLOW_LEVELS)[number];

export const SYMPTOM_CATEGORIES = ['pain', 'digestive', 'skin_hair', 'energy', 'emotional', 'sleep', 'vasomotor', 'breast', 'urogenital', 'cognitive', 'other'] as const;
export type SymptomCategory = (typeof SYMPTOM_CATEGORIES)[number];

export const MOOD_TAGS = ['calm', 'happy', 'energetic', 'anxious', 'irritable', 'sad', 'low', 'overwhelmed', 'stressed', 'content', 'tearful', 'numb'] as const;

export const HEALTH_METRIC_TYPES = ['blood_pressure', 'heart_rate', 'weight'] as const;
export type HealthMetricType = (typeof HEALTH_METRIC_TYPES)[number];

export const LH_RESULTS = ['negative', 'faint', 'positive', 'peak', 'invalid'] as const;
export const CERVICAL_MUCUS_TYPES = ['dry', 'sticky', 'creamy', 'watery', 'egg_white', 'not_checked'] as const;
export const FERTILITY_LOG_KINDS = ['intercourse', 'appointment', 'test', 'note'] as const;
export const PCOS_JOURNAL_CATEGORIES = ['lifestyle', 'nutrition', 'activity', 'stress', 'treatment', 'skin_hair', 'other'] as const;
export const CONDITION_STATUSES = ['clinician_diagnosed', 'under_investigation', 'suspected', 'resolved', 'prefer_not_to_say'] as const;
export const MENOPAUSE_STAGES = ['perimenopause', 'menopause', 'post_menopause', 'unsure'] as const;
export const MENOPAUSE_SYMPTOMS = ['hot_flash', 'night_sweat', 'brain_fog', 'joint_pain', 'palpitations', 'mood_change', 'sleep_disturbance', 'vaginal_dryness', 'headache', 'fatigue', 'other'] as const;
export const TRIGGER_TYPES = ['caffeine', 'alcohol', 'stress', 'heat', 'spicy_food', 'exercise', 'poor_sleep', 'other'] as const;
export const TREATMENT_KINDS = ['hormone_therapy', 'non_hormonal_medication', 'supplement', 'lifestyle', 'therapy', 'other'] as const;
export const PREGNANCY_START_BASIS = ['last_period', 'conception_date', 'clinician_estimate', 'other'] as const;
export const PREGNANCY_EVENT_KINDS = ['milestone', 'scan', 'test', 'symptom', 'note'] as const;
export const DELIVERY_TYPES = ['vaginal', 'caesarean', 'other', 'prefer_not_to_say'] as const;
export const FEEDING_METHODS = ['breast_left', 'breast_right', 'breast_both', 'bottle_expressed', 'bottle_formula', 'other'] as const;
export const PUMPING_SIDES = ['left', 'right', 'both'] as const;
export const MEDICATION_LOG_STATUSES = ['taken', 'skipped'] as const;
export const APPOINTMENT_STATUSES = ['scheduled', 'completed', 'cancelled'] as const;
export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack', 'other'] as const;
export const EXERCISE_INTENSITIES = ['light', 'moderate', 'vigorous'] as const;

export const NOTIFICATION_CATEGORIES = ['security', 'account', 'period_estimates', 'medication_reminders', 'appointment_reminders', 'logging_reminders', 'product_updates'] as const;
export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];
/** Essential categories cannot be switched off (account security), and are never paused by "pause all". */
export const ESSENTIAL_NOTIFICATION_CATEGORIES: NotificationCategory[] = ['security', 'account'];

export const NOTIFICATION_CATEGORY_LABELS: Record<NotificationCategory, string> = {
  security: 'Security alerts (always on)',
  account: 'Account and privacy requests (always on)',
  period_estimates: 'Estimated period window',
  medication_reminders: 'Medication reminders',
  appointment_reminders: 'Appointment reminders',
  logging_reminders: 'Gentle logging reminders',
  product_updates: 'Product and plan updates',
};

/** Record types shown in the unified timeline and selectable in reports. */
export const RECORD_TYPES = [
  'period',
  'spotting',
  'symptom',
  'mood',
  'sleep',
  'metric',
  'pcos_journal',
  'condition',
  'bbt',
  'lh_test',
  'cervical_mucus',
  'fertility_log',
  'pregnancy_event',
  'pregnancy_appointment',
  'postpartum_journal',
  'feeding',
  'pumping',
  'menopause_episode',
  'trigger',
  'treatment',
  'medication',
  'medication_log',
  'appointment',
  'hydration',
  'exercise',
  'nutrition',
] as const;
export type RecordType = (typeof RECORD_TYPES)[number];

export const RECORD_TYPE_LABELS: Record<RecordType, string> = {
  period: 'Period',
  spotting: 'Spotting',
  symptom: 'Symptom',
  mood: 'Mood',
  sleep: 'Sleep',
  metric: 'Measurement',
  pcos_journal: 'PCOS journal',
  condition: 'Reported condition',
  bbt: 'Basal body temperature',
  lh_test: 'LH test',
  cervical_mucus: 'Cervical mucus',
  fertility_log: 'Fertility note',
  pregnancy_event: 'Pregnancy event',
  pregnancy_appointment: 'Pregnancy appointment',
  postpartum_journal: 'Recovery journal',
  feeding: 'Feeding',
  pumping: 'Pumping',
  menopause_episode: 'Menopause symptom',
  trigger: 'Trigger',
  treatment: 'Treatment',
  medication: 'Medication',
  medication_log: 'Medication dose',
  appointment: 'Appointment',
  hydration: 'Hydration',
  exercise: 'Exercise',
  nutrition: 'Nutrition',
};

/** Feature flags. Modules gated by readiness (FR-ADM-05). The AI assistant is OFF by default (§19.3). */
export const FEATURE_FLAGS = {
  ai_assistant: { description: 'Context-aware education assistant (requires the AI readiness gate)', default: false },
  module_fertility: { description: 'Fertility and trying-to-conceive workspace', default: true },
  module_pregnancy: { description: 'Pregnancy episodes', default: true },
  module_postpartum: { description: 'Postpartum recovery', default: true },
  module_wellness: { description: 'Hydration, exercise and nutrition (P2)', default: true },
  premium_gating: { description: 'Enforce premium entitlements on premium-candidate features (Phase 5; off until pricing is approved, G-13)', default: false },
  csv_import: { description: 'Historical CSV import', default: true },
} as const;
export type FeatureFlagKey = keyof typeof FEATURE_FLAGS;

/** Premium-candidate features (§20.1). Core logging, history, export, deletion and safety content are never here (NN-3). */
export const PREMIUM_FEATURES = ['advanced_insights', 'detailed_doctor_report', 'advanced_templates'] as const;
export type PremiumFeature = (typeof PREMIUM_FEATURES)[number];

/**
 * Education topics a member can hide from their own library and dashboard (e.g. after a pregnancy loss, or when not
 * trying to conceive). Safety / urgent-care content can never be hidden.
 */
export const HIDEABLE_CONTENT_TOPICS = ['fertility', 'pregnancy', 'postpartum'] as const;
export type HideableContentTopic = (typeof HIDEABLE_CONTENT_TOPICS)[number];

export const CONTENT_KINDS = ['article', 'help', 'urgent_pathway', 'ai_escalation'] as const;
export type ContentKind = (typeof CONTENT_KINDS)[number];

export const SUPPORT_CATEGORIES = ['account', 'privacy', 'data', 'billing', 'bug', 'feedback', 'other'] as const;

export const PREDICTION_METHOD_VERSION = 'cycle-median-v1';

export const PREDICTION_DISCLAIMER =
  'This is an estimate based only on the periods you have recorded. It is not a diagnosis and must not be used as contraception or to plan or avoid pregnancy.';

/** Billing intervals a subscription plan can renew on (Stripe recurring intervals). */
export const PLAN_INTERVALS = ['week', 'month', 'year'] as const;
export type PlanInterval = (typeof PLAN_INTERVALS)[number];
