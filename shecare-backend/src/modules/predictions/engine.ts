import { createHash } from 'crypto';
import { addDays, diffDays, PREDICTION_METHOD_VERSION, type LocalDate } from 'shecare-shared';

/**
 * cycle-median-v1 (G-01 recommendation). Transparent statistics over the user's CONFIRMED period starts only:
 * median and median absolute deviation (MAD) of recent cycle lengths. No fixed 28-day assumption (FR-CYC-06).
 * The engine abstains instead of guessing when history is sparse or highly variable (NN-4, FR-PRED-05).
 * Pure and deterministic: identical inputs always produce identical output (FR-PRED-06).
 */

export const METHOD_VERSION = PREDICTION_METHOD_VERSION;
export const MIN_CYCLES = 3;
export const SUFFICIENT_CYCLES = 6;
export const MAX_CYCLES_USED = 12;
export const MIN_PLAUSIBLE_DAYS = 15;
export const MAX_PLAUSIBLE_DAYS = 90;
export const MAX_MAD_DAYS = 7;
export const MAX_SPREAD_LIMITED = 20;

export interface PeriodInput {
  id: string;
  startDate: LocalDate;
  endDate: LocalDate | null;
}

export interface EngineSettings {
  typicalCycleLength: number | null;
}

export type AbstainReason = 'no_periods' | 'not_enough_cycles' | 'highly_irregular';

export interface EngineResult {
  methodVersion: string;
  inputsHash: string;
  sufficiency: 'sufficient' | 'limited' | 'insufficient';
  prediction: { rangeStart: LocalDate; rangeEnd: LocalDate; mostLikely: LocalDate; confidence: 'low' | 'moderate' | 'high' } | null;
  abstainReason: AbstainReason | null;
  explanation: {
    summary: string;
    cyclesUsed: { startDate: LocalDate; nextStartDate: LocalDate; lengthDays: number; periodEntryId: string | null }[];
    cyclesExcluded: { startDate: LocalDate; lengthDays: number; reason: string }[];
    statistics: { count: number; medianDays: number | null; minDays: number | null; maxDays: number | null; spreadDays: number | null };
    settingsUsed: { typicalCycleLength: number | null };
    missingData: string[];
    caveats: string[];
  };
  uncertainty: { madDays: number | null; halfWidthDays: number | null; basis: 'history' | 'user_setting' | null };
}

export function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function mad(values: number[]): number {
  const m = median(values);
  return median(values.map((v) => Math.abs(v - m)));
}

export function inputsHash(periods: PeriodInput[], settings: EngineSettings): string {
  const canonical = [...periods].sort((a, b) => (a.startDate === b.startDate ? a.id.localeCompare(b.id) : a.startDate < b.startDate ? -1 : 1)).map((p) => `${p.id}|${p.startDate}|${p.endDate ?? ''}`);
  return createHash('sha256').update(JSON.stringify({ m: METHOD_VERSION, p: canonical, s: settings.typicalCycleLength ?? null })).digest('hex');
}

const BASE_CAVEATS = [
  'Estimates use only periods you recorded. Missing or late entries change the result.',
  'Cycles naturally vary. Stress, illness, travel, medication and life stage can all shift timing.',
];

export function predictNextPeriod(periodsIn: PeriodInput[], settings: EngineSettings): EngineResult {
  const periods = [...periodsIn].sort((a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : a.id.localeCompare(b.id)));
  const hash = inputsHash(periods, settings);
  const cyclesUsed: EngineResult['explanation']['cyclesUsed'] = [];
  const cyclesExcluded: EngineResult['explanation']['cyclesExcluded'] = [];
  for (let i = 1; i < periods.length; i++) {
    const len = diffDays(periods[i - 1].startDate, periods[i].startDate);
    if (len < MIN_PLAUSIBLE_DAYS) cyclesExcluded.push({ startDate: periods[i - 1].startDate, lengthDays: len, reason: `Shorter than ${MIN_PLAUSIBLE_DAYS} days, which may be spotting or a split entry` });
    else if (len > MAX_PLAUSIBLE_DAYS) cyclesExcluded.push({ startDate: periods[i - 1].startDate, lengthDays: len, reason: `Longer than ${MAX_PLAUSIBLE_DAYS} days, which may be a gap in your records` });
    else cyclesUsed.push({ startDate: periods[i - 1].startDate, nextStartDate: periods[i].startDate, lengthDays: len, periodEntryId: periods[i - 1].id });
  }
  const recent = cyclesUsed.slice(-MAX_CYCLES_USED);
  const lengths = recent.map((c) => c.lengthDays);
  const stats = {
    count: lengths.length,
    medianDays: lengths.length ? median(lengths) : null,
    minDays: lengths.length ? Math.min(...lengths) : null,
    maxDays: lengths.length ? Math.max(...lengths) : null,
    spreadDays: lengths.length ? Math.max(...lengths) - Math.min(...lengths) : null,
  };
  const missingData: string[] = [];
  const caveats = [...BASE_CAVEATS];
  if (cyclesExcluded.length) caveats.push(`${cyclesExcluded.length} cycle(s) were left out because they look unusually short or long. You can correct the entries if needed.`);
  const base = { methodVersion: METHOD_VERSION, inputsHash: hash, explanation: { cyclesUsed: recent, cyclesExcluded, statistics: stats, settingsUsed: { typicalCycleLength: settings.typicalCycleLength }, missingData, caveats } };

  if (periods.length === 0) {
    missingData.push('No periods recorded yet.');
    return { ...base, sufficiency: 'insufficient', prediction: null, abstainReason: 'no_periods', uncertainty: { madDays: null, halfWidthDays: null, basis: null }, explanation: { ...base.explanation, summary: 'Not enough data yet. Record a period to start your history.' } };
  }
  const lastStart = periods[periods.length - 1].startDate;

  if (lengths.length < MIN_CYCLES) {
    missingData.push(`${MIN_CYCLES} complete cycles are needed for an estimate based on your history (you have ${lengths.length}).`);
    if (settings.typicalCycleLength) {
      const L = settings.typicalCycleLength;
      const halfWidth = 4;
      const mostLikely = addDays(lastStart, L);
      caveats.push('This estimate uses the typical cycle length you entered in Settings, not your recorded history, so it is shown with low confidence.');
      return {
        ...base,
        sufficiency: 'limited',
        prediction: { rangeStart: addDays(mostLikely, -halfWidth), rangeEnd: addDays(mostLikely, halfWidth), mostLikely, confidence: 'low' },
        abstainReason: null,
        uncertainty: { madDays: null, halfWidthDays: halfWidth, basis: 'user_setting' },
        explanation: { ...base.explanation, summary: `Based on the ${L}-day cycle length you set, counted from your last recorded period on ${lastStart}. Low confidence until more cycles are recorded.` },
      };
    }
    return {
      ...base,
      sufficiency: 'insufficient',
      prediction: null,
      abstainReason: 'not_enough_cycles',
      uncertainty: { madDays: null, halfWidthDays: null, basis: null },
      explanation: { ...base.explanation, summary: `Not enough data yet. After ${MIN_CYCLES} complete cycles SheCare can show an estimated range. You can also set a typical cycle length in Settings.` },
    };
  }

  const m = stats.medianDays!;
  const d = mad(lengths);
  const limited = lengths.length < SUFFICIENT_CYCLES;
  if (d > MAX_MAD_DAYS || (limited && stats.spreadDays! > MAX_SPREAD_LIMITED)) {
    caveats.push('Irregular cycles are common, for example with PCOS, after pregnancy or in perimenopause. This is a pattern in your records, not a diagnosis.');
    return {
      ...base,
      sufficiency: 'insufficient',
      prediction: null,
      abstainReason: 'highly_irregular',
      uncertainty: { madDays: d, halfWidthDays: null, basis: 'history' },
      explanation: { ...base.explanation, summary: `Your recorded cycles vary a lot (from ${stats.minDays} to ${stats.maxDays} days), so a single estimated date would not be reliable. Here is your observed pattern instead.` },
    };
  }
  const halfWidth = Math.min(10, Math.max(2, Math.ceil(1.5 * d) + (limited ? 2 : 1)));
  const rounded = Math.round(m);
  const mostLikely = addDays(lastStart, rounded);
  const confidence: 'low' | 'moderate' | 'high' = !limited && d <= 2 ? 'high' : d <= 4 ? 'moderate' : 'low';
  if (limited) missingData.push(`Confidence improves after ${SUFFICIENT_CYCLES} recorded cycles (you have ${lengths.length}).`);
  if (settings.typicalCycleLength && Math.abs(settings.typicalCycleLength - rounded) > 3) {
    caveats.push(`Your recorded cycles (median ${rounded} days) differ from the ${settings.typicalCycleLength}-day length in your settings. Recorded history is used.`);
  }
  return {
    ...base,
    sufficiency: limited ? 'limited' : 'sufficient',
    prediction: { rangeStart: addDays(mostLikely, -halfWidth), rangeEnd: addDays(mostLikely, halfWidth), mostLikely, confidence },
    abstainReason: null,
    uncertainty: { madDays: d, halfWidthDays: halfWidth, basis: 'history' },
    explanation: {
      ...base.explanation,
      summary: `Based on your last ${lengths.length} recorded cycles (median ${m} days, ranging ${stats.minDays}–${stats.maxDays}), counted from your last period on ${lastStart}. The range widens when cycles vary more.`,
    },
  };
}
