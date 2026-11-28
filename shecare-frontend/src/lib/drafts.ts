/**
 * Form drafts for session recovery (§13.6, G-10): kept in sessionStorage only (never localStorage), keyed by
 * route, restored after re-login and cleared on submit or logout. No service-worker caching of health data.
 */
const PREFIX = 'sc_draft:';
let active: { key: string; read: () => unknown } | null = null;

export function draftKey(name: string) {
  return `${PREFIX}${name}`;
}

/** The currently mounted form registers how to read its values, so a 401 can save them. */
export function registerActiveDraft(key: string, read: () => unknown) {
  active = { key, read };
  return () => {
    if (active?.key === key) active = null;
  };
}

export function saveActiveDraft() {
  if (!active || typeof sessionStorage === 'undefined') return;
  try {
    sessionStorage.setItem(active.key, JSON.stringify({ savedAt: Date.now(), values: active.read() }));
  } catch {
    /* storage full or disabled: nothing to do */
  }
}

export function saveDraft(key: string, values: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ savedAt: Date.now(), values }));
  } catch {
    /* ignore */
  }
}

export function loadDraft<T>(key: string, maxAgeMs = 12 * 3_600_000): T | null {
  if (typeof sessionStorage === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt: number; values: T };
    if (Date.now() - parsed.savedAt > maxAgeMs) {
      sessionStorage.removeItem(key);
      return null;
    }
    return parsed.values;
  } catch {
    return null;
  }
}

export function clearDraft(key: string) {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}

export function clearAllDrafts() {
  try {
    for (const k of Object.keys(sessionStorage)) if (k.startsWith(PREFIX)) sessionStorage.removeItem(k);
  } catch {
    /* ignore */
  }
}
