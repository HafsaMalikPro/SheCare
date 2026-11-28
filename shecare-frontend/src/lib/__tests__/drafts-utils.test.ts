import { describe, expect, it, vi } from 'vitest';
import { clearAllDrafts, draftKey, loadDraft, saveDraft } from '../drafts';
import { formatLocalDate, pretty, safeReturnTo, todayLocal } from '../utils';

describe('drafts (G-10: sessionStorage only)', () => {
  it('round-trips a draft and never touches localStorage', () => {
    saveDraft(draftKey('a'), { notes: 'x' });
    expect(loadDraft(draftKey('a'))).toEqual({ notes: 'x' });
    expect(localStorage.length).toBe(0);
  });
  it('expires stale drafts', () => {
    saveDraft(draftKey('old'), { v: 1 });
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 13 * 3_600_000);
    expect(loadDraft(draftKey('old'))).toBeNull();
    vi.restoreAllMocks();
  });
  it('clearAllDrafts removes only SheCare drafts (logout)', () => {
    saveDraft(draftKey('a'), 1);
    sessionStorage.setItem('other', 'keep');
    clearAllDrafts();
    expect(sessionStorage.getItem(draftKey('a'))).toBeNull();
    expect(sessionStorage.getItem('other')).toBe('keep');
  });
});

describe('utils', () => {
  it('safeReturnTo only allows same-site relative paths (no open redirects)', () => {
    expect(safeReturnTo('/timeline?types=mood')).toBe('/timeline?types=mood');
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)', '', null]) expect(safeReturnTo(bad)).toBe('/dashboard');
  });
  it('formats calendar dates without timezone shifts (DI-6)', () => {
    process.env.TZ = 'America/Los_Angeles';
    expect(formatLocalDate('2026-03-08')).toBe('8 Mar 2026'); // DST day in the US
    expect(formatLocalDate(null)).toBe('—');
  });
  it('todayLocal uses the user timezone, not the device', () => {
    const now = new Date('2026-11-25T23:30:00Z');
    vi.useFakeTimers().setSystemTime(now);
    expect(todayLocal('Europe/London')).toBe('2026-11-25');
    expect(todayLocal('Asia/Karachi')).toBe('2026-11-26');
    expect(todayLocal('America/New_York')).toBe('2026-11-25');
    vi.useRealTimers();
  });
  it('pretty-prints enum values', () => expect(pretty('hot_flash')).toBe('Hot flash'));
});
