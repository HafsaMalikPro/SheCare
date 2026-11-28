import { addDays } from 'shecare-shared';
import { inputsHash, mad, median, predictNextPeriod, type PeriodInput } from '../../src/modules/predictions/engine';

const id = (i: number) => `00000000-0000-7000-8000-${String(i).padStart(12, '0')}`;
function periods(start: string, lengths: number[]): PeriodInput[] {
  const out: PeriodInput[] = [{ id: id(0), startDate: start, endDate: addDays(start, 4) }];
  let d = start;
  lengths.forEach((l, i) => {
    d = addDays(d, l);
    out.push({ id: id(i + 1), startDate: d, endDate: addDays(d, 4) });
  });
  return out;
}

describe('cycle-median-v1 prediction engine (FR-PRED-*, NN-4)', () => {
  it('statistics helpers', () => {
    expect(median([30, 26, 28])).toBe(28);
    expect(median([26, 28, 30, 32])).toBe(29);
    expect(mad([28, 28, 29, 27, 35])).toBe(1);
  });

  it('abstains with no periods', () => {
    const r = predictNextPeriod([], { typicalCycleLength: null });
    expect(r.prediction).toBeNull();
    expect(r.abstainReason).toBe('no_periods');
    expect(r.sufficiency).toBe('insufficient');
  });

  it('abstains with fewer than 3 cycles and no user setting', () => {
    const r = predictNextPeriod(periods('2026-01-01', [28, 29]), { typicalCycleLength: null });
    expect(r.abstainReason).toBe('not_enough_cycles');
    expect(r.explanation.missingData[0]).toMatch(/3 complete cycles/);
  });

  it('honours and explains the user-set cycle length with low confidence (§5.3)', () => {
    const r = predictNextPeriod(periods('2026-01-01', [30]), { typicalCycleLength: 32 });
    expect(r.sufficiency).toBe('limited');
    expect(r.prediction!.confidence).toBe('low');
    expect(r.prediction!.mostLikely).toBe(addDays('2026-01-31', 32));
    expect(r.uncertainty.basis).toBe('user_setting');
    expect(r.explanation.summary).toMatch(/32-day cycle length you set/);
  });

  it('gives a range (never a single exact day) for regular history', () => {
    const r = predictNextPeriod(periods('2026-01-01', [28, 29, 28, 27, 28, 29]), { typicalCycleLength: null });
    expect(r.sufficiency).toBe('sufficient');
    expect(r.prediction!.rangeStart < r.prediction!.rangeEnd).toBe(true);
    expect(r.prediction!.confidence).toBe('high');
    expect(r.explanation.cyclesUsed).toHaveLength(6);
  });

  it('has no fixed 28-day assumption (FR-CYC-06)', () => {
    const r = predictNextPeriod(periods('2026-01-01', [35, 36, 35, 34, 35, 36]), { typicalCycleLength: null });
    expect(r.prediction!.mostLikely).toBe(addDays(periods('2026-01-01', [35, 36, 35, 34, 35, 36]).at(-1)!.startDate, 35));
  });

  it('abstains on highly irregular cycles and reports the observed pattern', () => {
    const r = predictNextPeriod(periods('2025-06-01', [24, 45, 31, 60, 27, 52]), { typicalCycleLength: null });
    expect(r.prediction).toBeNull();
    expect(r.abstainReason).toBe('highly_irregular');
    expect(r.explanation.statistics.minDays).toBe(24);
    expect(r.explanation.statistics.maxDays).toBe(60);
    expect(r.explanation.caveats.join(' ')).toMatch(/not a diagnosis/);
  });

  it('excludes implausible gaps (missing entries) and says so', () => {
    const r = predictNextPeriod(periods('2025-01-01', [28, 120, 29, 28, 27]), { typicalCycleLength: null });
    expect(r.explanation.cyclesExcluded).toHaveLength(1);
    expect(r.explanation.cyclesExcluded[0].reason).toMatch(/gap/);
    expect(r.prediction).not.toBeNull();
  });

  it('is deterministic: same inputs → identical output and hash, independent of input order (FR-PRED-06)', () => {
    const p = periods('2026-01-01', [28, 30, 29, 31]);
    const a = predictNextPeriod(p, { typicalCycleLength: null });
    const b = predictNextPeriod([...p].reverse(), { typicalCycleLength: null });
    expect(b).toEqual(a);
    expect(inputsHash(p, { typicalCycleLength: null })).not.toBe(inputsHash(p, { typicalCycleLength: 30 }));
  });

  it('late correction changes the inputs hash (recalculation picks it up)', () => {
    const p = periods('2026-01-01', [28, 30, 29]);
    const corrected = p.map((x, i) => (i === 2 ? { ...x, startDate: addDays(x.startDate, 2) } : x));
    expect(inputsHash(corrected, { typicalCycleLength: null })).not.toBe(inputsHash(p, { typicalCycleLength: null }));
  });

  it('never uses contraceptive or diagnostic wording', () => {
    const texts = [
      predictNextPeriod(periods('2026-01-01', [28, 29, 28, 30]), { typicalCycleLength: null }),
      predictNextPeriod(periods('2025-06-01', [24, 45, 31, 60]), { typicalCycleLength: null }),
    ].map((r) => JSON.stringify(r.explanation));
    for (const t of texts) expect(t).not.toMatch(/safe day|contracept(?!ion\b.*not)|you have pcos|infertil/i);
  });
});
