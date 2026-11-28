import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, diffDays, isValidLocalDate, isValidTimeZone, isWithinQuietHours, localDateOf, localTimeOf, zonedToUtc } from './dates';

test('isValidLocalDate rejects impossible dates', () => {
  assert.equal(isValidLocalDate('2026-02-29'), false);
  assert.equal(isValidLocalDate('2028-02-29'), true);
  assert.equal(isValidLocalDate('2026-13-01'), false);
  assert.equal(isValidLocalDate('26-01-01'), false);
});

test('timezone validation', () => {
  assert.equal(isValidTimeZone('Europe/London'), true);
  assert.equal(isValidTimeZone('Mars/Olympus'), false);
});

test('local date arithmetic is timezone independent', () => {
  assert.equal(addDays('2026-03-28', 2), '2026-03-30');
  assert.equal(diffDays('2026-01-01', '2026-03-01'), 59);
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
});

test('local date of an instant follows the target timezone', () => {
  const instant = new Date('2026-11-25T23:30:00Z');
  assert.equal(localDateOf(instant, 'UTC'), '2026-11-25');
  assert.equal(localDateOf(instant, 'Asia/Karachi'), '2026-11-26');
  assert.equal(localDateOf(instant, 'America/Los_Angeles'), '2026-11-25');
});

test('zonedToUtc handles DST transitions (Europe/London spring forward 2026-03-29)', () => {
  // 00:30 local is GMT (UTC+0); 02:30 local is BST (UTC+1).
  assert.equal(zonedToUtc('2026-03-29', '00:30', 'Europe/London').toISOString(), '2026-03-29T00:30:00.000Z');
  assert.equal(zonedToUtc('2026-03-29', '02:30', 'Europe/London').toISOString(), '2026-03-29T01:30:00.000Z');
  assert.equal(localTimeOf(zonedToUtc('2026-10-25', '09:00', 'Europe/London'), 'Europe/London'), '09:00');
});

test('quiet hours support overnight windows', () => {
  assert.equal(isWithinQuietHours('23:00', '22:00', '07:00'), true);
  assert.equal(isWithinQuietHours('06:59', '22:00', '07:00'), true);
  assert.equal(isWithinQuietHours('07:00', '22:00', '07:00'), false);
  assert.equal(isWithinQuietHours('13:00', '12:00', '14:00'), true);
  assert.equal(isWithinQuietHours('13:00', null, null), false);
});
