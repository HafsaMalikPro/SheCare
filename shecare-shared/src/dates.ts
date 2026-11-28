/**
 * Local-date utilities (NFR-DATA-01, DI-6).
 * Day-level health events are stored as a calendar date ("YYYY-MM-DD") plus the IANA timezone in force at entry.
 * Timed events are stored as UTC instants plus timezone. These helpers never use the host machine's timezone.
 */

export type LocalDate = string; // YYYY-MM-DD

const LOCAL_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function isValidLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== 'string') return false;
  const m = LOCAL_DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (y < 1900 || y > 2200) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function isValidTime(value: unknown): value is string {
  return typeof value === 'string' && TIME_RE.test(value);
}

const tzCache = new Map<string, boolean>();
export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || tz.length === 0 || tz.length > 64) return false;
  const cached = tzCache.get(tz);
  if (cached !== undefined) return cached;
  let ok = false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    ok = true;
  } catch {
    ok = false;
  }
  tzCache.set(tz, ok);
  return ok;
}

function parts(instant: Date, tz: string) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const out: Record<string, string> = {};
  for (const p of fmt.formatToParts(instant)) out[p.type] = p.value;
  return out;
}

/** Calendar date of an instant in a timezone. */
export function localDateOf(instant: Date, tz: string): LocalDate {
  const p = parts(instant, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

/** Wall-clock "HH:mm" of an instant in a timezone. */
export function localTimeOf(instant: Date, tz: string): string {
  const p = parts(instant, tz);
  return `${p.hour}:${p.minute}`;
}

export function todayIn(tz: string, now: Date = new Date()): LocalDate {
  return localDateOf(now, tz);
}

/** Date → "YYYY-MM-DD" using UTC fields (Prisma maps `@db.Date` to UTC midnight). */
export function toLocalDate(d: Date): LocalDate {
  return d.toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" → Date at UTC midnight (for Prisma `@db.Date` columns). */
export function fromLocalDate(s: LocalDate): Date {
  if (!isValidLocalDate(s)) throw new RangeError(`Invalid local date: ${s}`);
  return new Date(`${s}T00:00:00.000Z`);
}

export function addDays(d: LocalDate, n: number): LocalDate {
  const dt = fromLocalDate(d);
  dt.setUTCDate(dt.getUTCDate() + n);
  return toLocalDate(dt);
}

/** Whole days from a to b (b - a). */
export function diffDays(a: LocalDate, b: LocalDate): number {
  return Math.round((fromLocalDate(b).getTime() - fromLocalDate(a).getTime()) / 86_400_000);
}

export function compareLocalDates(a: LocalDate, b: LocalDate): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Offset (ms) of a timezone at an instant: localWallClockAsUTC - instant. */
function tzOffsetMs(instant: Date, tz: string): number {
  const p = parts(instant, tz);
  const asUtc = Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day), Number(p.hour), Number(p.minute), Number(p.second));
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * The UTC instant for a wall-clock time on a local date in a timezone. DST-safe: for a skipped hour
 * (spring forward) the result moves forward; for a repeated hour (fall back) the first occurrence is used.
 */
export function zonedToUtc(date: LocalDate, time: string, tz: string): Date {
  if (!isValidTime(time)) throw new RangeError(`Invalid time: ${time}`);
  const [h, m] = time.split(':').map(Number);
  const base = fromLocalDate(date).getTime() + (h * 60 + m) * 60_000;
  let guess = base - tzOffsetMs(new Date(base), tz);
  // Second pass corrects for an offset change between the guess and the target.
  const offset2 = tzOffsetMs(new Date(guess), tz);
  guess = base - offset2;
  return new Date(guess);
}

/** Minutes since midnight for "HH:mm". */
export function minutesOf(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/**
 * Whether a wall-clock time falls inside quiet hours. Supports overnight windows (22:00–07:00).
 * start === end means no quiet hours.
 */
export function isWithinQuietHours(time: string, start: string | null | undefined, end: string | null | undefined): boolean {
  if (!start || !end || start === end) return false;
  const t = minutesOf(time);
  const s = minutesOf(start);
  const e = minutesOf(end);
  return s < e ? t >= s && t < e : t >= s || t < e;
}

/** Inclusive list of local dates between from and to (max 1100 days to bound work). */
export function eachDay(from: LocalDate, to: LocalDate): LocalDate[] {
  const n = diffDays(from, to);
  if (n < 0) return [];
  const out: LocalDate[] = [];
  for (let i = 0; i <= Math.min(n, 1100); i++) out.push(addDays(from, i));
  return out;
}
