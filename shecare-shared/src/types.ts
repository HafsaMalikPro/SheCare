/**
 * API response contracts shared by the API and the web client. The API returns `{ data, meta }`
 * success envelopes and `{ error: { code, message, details, requestId } }` error envelopes (§16.1).
 */
import type { AdminRole, ConsentPurpose, FeatureFlagKey, Goal, HideableContentTopic, LifeStage, ModuleKey, NotificationCategory, Permission, RecordType } from './constants';
import type { LocalDate } from './dates';

export interface ApiErrorBody {
  error: { code: string; message: string; details?: unknown; requestId?: string };
}

export interface CursorPage<T> {
  data: T[];
  meta: { nextCursor: string | null; hasMore: boolean; requestId?: string };
}

export interface MeResponse {
  id: string;
  email: string;
  emailVerified: boolean;
  onboardingCompleted: boolean;
  onboardingStep: string | null;
  createdAt: string;
  profile: { displayName: string | null; country: string | null; language: string; locale: string; timezone: string };
  preferences: {
    temperatureUnit: 'C' | 'F';
    weightUnit: 'kg' | 'lb';
    theme: 'system' | 'light' | 'dark';
    typicalCycleLength: number | null;
    typicalPeriodLength: number | null;
    showEstimates: boolean;
    hiddenContentTopics: HideableContentTopic[];
  };
  goals: Goal[];
  lifeStages: LifeStage[];
  modules: Record<ModuleKey, boolean>;
  roles: AdminRole[];
  permissions: Permission[];
  flags: Partial<Record<FeatureFlagKey, boolean>>;
  pendingDeletion: { scheduledPurgeAt: string | null } | null;
}

export interface SessionInfo {
  id: string;
  current: boolean;
  deviceLabel: string;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
}

export interface ConsentState {
  purpose: ConsentPurpose;
  granted: boolean;
  version: number;
  title: string;
  description: string;
  recordedAt: string | null;
  required: boolean;
}

export interface ConsentHistoryItem {
  id: string;
  purpose: ConsentPurpose;
  granted: boolean;
  version: number;
  recordedAt: string;
  source: string;
}

export interface PrivacyRequest {
  id: string;
  type: 'export' | 'deletion';
  status: string;
  requestedAt: string;
  completedAt: string | null;
  expiresAt: string | null;
  scheduledPurgeAt?: string | null;
  sizeBytes?: number | null;
}

export interface FlowObservationDto {
  id: string;
  localDate: LocalDate;
  flow: 'light' | 'medium' | 'heavy' | 'very_heavy';
}

export interface PeriodEntryDto {
  id: string;
  startDate: LocalDate;
  endDate: LocalDate | null;
  timezone: string;
  source: 'manual' | 'import' | 'from_estimate_prompt';
  notes: string | null;
  version: number;
  flows: FlowObservationDto[];
  createdAt: string;
  updatedAt: string;
}

export interface SpottingDto {
  id: string;
  localDate: LocalDate;
  colour: string | null;
  notes: string | null;
  version: number;
}

export interface CycleDto {
  startDate: LocalDate;
  endDate: LocalDate | null;
  lengthDays: number | null;
  periodLengthDays: number | null;
  periodEntryId: string;
}

export type CalendarItem =
  | { kind: 'confirmed_period'; status: 'confirmed'; date: LocalDate; periodEntryId: string; flow: string | null }
  | { kind: 'spotting'; status: 'confirmed'; date: LocalDate; spottingId: string }
  | { kind: 'estimated_period'; status: 'estimated'; date: LocalDate; predictionId: string; confidence: string };

export interface PredictionDto {
  id: string | null;
  /** `off`: the user switched estimates off (Settings → Profile). Nothing estimated is shown or sent. */
  status: 'estimate' | 'abstained' | 'off' | 'paused';
  methodVersion: string;
  calculatedAt: string | null;
  sufficiency: 'sufficient' | 'limited' | 'insufficient';
  rangeStart: LocalDate | null;
  rangeEnd: LocalDate | null;
  mostLikely: LocalDate | null;
  confidence: 'low' | 'moderate' | 'high' | null;
  reason: string;
  disclaimer: string;
  stale: boolean;
}

export interface PredictionExplanation {
  predictionRunId: string;
  methodVersion: string;
  calculatedAt: string;
  sufficiency: 'sufficient' | 'limited' | 'insufficient';
  summary: string;
  cyclesUsed: { startDate: LocalDate; nextStartDate: LocalDate; lengthDays: number; periodEntryId: string | null }[];
  cyclesExcluded: { startDate: LocalDate; lengthDays: number; reason: string }[];
  statistics: { count: number; medianDays: number | null; minDays: number | null; maxDays: number | null; spreadDays: number | null };
  settingsUsed: { typicalCycleLength: number | null };
  missingData: string[];
  caveats: string[];
  disclaimer: string;
}

export interface SymptomDefinitionDto {
  id: string;
  code: string;
  name: string;
  category: string;
}

export interface SymptomLogDto {
  id: string;
  symptomDefinitionId: string | null;
  customSymptomId: string | null;
  name: string;
  category: string;
  localDate: LocalDate;
  occurredAt: string | null;
  timezone: string;
  severity: number | null;
  notes: string | null;
  tags: string[];
  version: number;
  createdAt: string;
}

export interface TimelineItem {
  id: string;
  type: RecordType;
  status: 'confirmed' | 'estimated';
  localDate: LocalDate;
  occurredAt: string | null;
  title: string;
  detail: string | null;
  notes: string | null;
  resourcePath: string;
  updatedAt: string;
  edited: boolean;
}

export interface InsightDto {
  id: string;
  kind: string;
  title: string;
  body: string;
  sampleSize: number;
  from: LocalDate | null;
  to: LocalDate | null;
  caveats: string[];
  evidence: { resourceType: string; resourceId: string }[];
  computedAt: string;
  premium: boolean;
}

export interface ReportDto {
  id: string;
  from: LocalDate;
  to: LocalDate;
  categories: RecordType[];
  format: 'pdf' | 'csv';
  template: 'basic' | 'doctor';
  status: 'queued' | 'processing' | 'ready' | 'failed' | 'expired';
  sizeBytes: number | null;
  createdAt: string;
  completedAt: string | null;
  expiresAt: string | null;
  download: { url: string; expiresAt: string } | null;
  error: string | null;
}

export interface ReportPreview {
  from: LocalDate;
  to: LocalDate;
  timezone: string;
  sections: { type: RecordType; label: string; count: number; sample: { localDate: LocalDate; title: string; detail: string | null }[] }[];
  totalRecords: number;
  caveats: string[];
}

export interface AuditHistoryItem {
  id: string;
  action: string;
  actorType: string;
  changedFields: string[];
  createdAt: string;
}

export interface NotificationPreferencesDto {
  emailEnabled: boolean;
  inAppEnabled: boolean;
  pauseAll: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  maxPerDay: number;
  categories: { category: NotificationCategory; email: boolean; inApp: boolean; essential: boolean }[];
}

export interface NotificationDto {
  id: string;
  category: NotificationCategory;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface ArticleSummary {
  id: string;
  slug: string;
  kind: string;
  title: string;
  summary: string;
  category: { slug: string; name: string };
  publishedAt: string;
  reviewedAt: string | null;
  version: number;
  bookmarked?: boolean;
}

export interface ArticleDetail extends ArticleSummary {
  body: string;
  reviewer: { name: string; credentials: string } | null;
  nextReviewDue: string | null;
  sources: { id: string; title: string; publisher: string; url: string; publishedOn: string | null }[];
}

export interface DocumentDto {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  category: string;
  notes: string | null;
  status: 'pending_upload' | 'pending_scan' | 'available' | 'rejected';
  rejectionReason: string | null;
  createdAt: string;
}

export interface PlanDto {
  code: string;
  name: string;
  description: string | null;
  priceCents: number;
  currency: string;
  interval: 'week' | 'month' | 'year';
  features: string[];
  purchasable: boolean;
}

export interface SubscriptionDto {
  status: 'none' | 'active' | 'trialing' | 'past_due' | 'cancelled' | 'expired';
  plan: PlanDto | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  entitlements: string[];
}
