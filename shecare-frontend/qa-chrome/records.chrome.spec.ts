import { expect, type Page } from '@playwright/test';
import { apiGet, asUser, noBrokenValues, shot, watch, type AccountKey } from './qa';

/**
 * Every record workspace in Google Chrome: the list matches the API, then create → edit → refresh → delete through
 * the real forms, verifying each step against the backend.
 */
type Fill = (page: Page) => Promise<void>;
interface W {
  name: string;
  user: AccountKey;
  url: string;
  api: string;
  add: string;
  notesLabel?: string;
  fill: Fill;
  /** What the API row must contain after creation. */
  expectRow: Record<string, unknown>;
}

/** Field labels; optional fields render "<label>Optional" (two spans). */
const lbl = (label: string) => new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*(Optional)?$`);
const sel = (label: string, value: string): Fill => async (p) => { await p.getByRole('dialog').getByLabel(lbl(label)).selectOption(value); };
const txt = (label: string, value: string): Fill => async (p) => { await p.getByRole('dialog').getByLabel(lbl(label)).fill(value); };
const scale = (label: string, n: number): Fill => async (p) => { await p.getByRole('dialog').getByRole('radiogroup', { name: label }).getByRole('radio').nth(n - 1).click(); };
const all = (...f: Fill[]): Fill => async (p) => { for (const x of f) await x(p); };

const W: W[] = [
  { name: 'mood', user: 'amara', url: '/mood', api: '/mood-logs', add: 'Add mood entry', fill: scale('Mood (1 very low – 5 very good)', 4), expectRow: { mood: 4 } },
  { name: 'sleep', user: 'amara', url: '/sleep', api: '/sleep-logs', add: 'Add sleep entry', fill: all(txt('Minutes asleep', '425'), scale('Quality', 3)), expectRow: { durationMinutes: 425, quality: 3 } },
  { name: 'health metric', user: 'amara', url: '/metrics', api: '/health-metrics', add: 'Add measurement', fill: all(sel('Measurement', 'heart_rate'), txt('Value (systolic for blood pressure)', '64'), sel('Unit', 'bpm')), expectRow: { type: 'heart_rate', unit: 'bpm' } },
  { name: 'spotting', user: 'amara', url: '/cycle?tab=spotting', api: '/spotting-entries', add: 'Add spotting', fill: sel('Colour', 'pink'), expectRow: { colour: 'pink' } },
  { name: 'PCOS journal', user: 'amara', url: '/my/pcos?tab=journal', api: '/pcos/journal', add: 'Add journal entry', notesLabel: 'What you noticed', fill: all(sel('Category', 'stress'), txt('Title', 'Exam week')), expectRow: { category: 'stress', title: 'Exam week' } },
  { name: 'reported condition', user: 'amara', url: '/my/pcos?tab=conditions', api: '/conditions', add: 'Add a condition you report', fill: all(txt('Condition (as you describe it)', 'Hashimoto’s thyroiditis'), sel('Status', 'under_investigation')), expectRow: { name: 'Hashimoto’s thyroiditis', status: 'under_investigation' } },
  { name: 'BBT', user: 'grace', url: '/my/fertility?tab=bbt', api: '/fertility/bbt', add: 'Add temperature', fill: all(txt('Temperature', '36.55'), sel('Unit', 'C')), expectRow: { unit: 'C' } },
  { name: 'LH test', user: 'grace', url: '/my/fertility?tab=lh', api: '/fertility/lh-tests', add: 'Add lh test', fill: sel('Result', 'positive'), expectRow: { result: 'positive' } },
  { name: 'cervical mucus', user: 'grace', url: '/my/fertility?tab=cm', api: '/fertility/cervical-mucus', add: 'Add cervical mucus', fill: sel('Observation', 'creamy'), expectRow: { type: 'creamy' } },
  { name: 'fertility note', user: 'grace', url: '/my/fertility?tab=notes', api: '/fertility/logs', add: 'Add note', fill: sel('Type', 'appointment'), expectRow: { kind: 'appointment' } },
  { name: 'postpartum recovery', user: 'leila', url: '/my/postpartum?tab=recovery', api: '/postpartum/logs', add: 'Add a check-in', fill: sel('Bleeding', 'light'), expectRow: { bleeding: 'light' } },
  { name: 'feeding', user: 'leila', url: '/my/postpartum?tab=feeding', api: '/postpartum/feeding-logs', add: 'Add feed', fill: all(sel('Method', 'breast_left'), txt('Minutes', '18')), expectRow: { method: 'breast_left', durationMinutes: 18 } },
  { name: 'pumping', user: 'leila', url: '/my/postpartum?tab=pumping', api: '/postpartum/pumping-logs', add: 'Add pumping session', fill: all(sel('Side', 'left'), txt('Amount (ml)', '95')), expectRow: { side: 'left', amountMl: 95 } },
  { name: 'menopause episode', user: 'sofia', url: '/my/menopause?tab=episodes', api: '/menopause/symptom-episodes', add: 'Log an episode', fill: all(sel('Symptom', 'night_sweat'), scale('Severity', 3)), expectRow: { symptom: 'night_sweat', severity: 3 } },
  { name: 'trigger', user: 'sofia', url: '/my/menopause?tab=triggers', api: '/menopause/triggers', add: 'Add possible trigger', fill: sel('Possible trigger', 'heat'), expectRow: { trigger: 'heat' } },
  { name: 'treatment', user: 'sofia', url: '/my/menopause?tab=treatments', api: '/menopause/treatments', add: 'Add treatment', fill: all(txt('Name', 'Magnesium glycinate'), sel('Type', 'supplement')), expectRow: { name: 'Magnesium glycinate', kind: 'supplement' } },
  { name: 'medication', user: 'amara', url: '/medications?tab=meds', api: '/medications', add: 'Add medication', fill: all(txt('Name', 'Folic acid'), txt('Dose', '400 mcg')), expectRow: { name: 'Folic acid', dose: '400 mcg' } },
  { name: 'medication dose', user: 'amara', url: '/medications?tab=doses', api: '/medication-logs', add: 'Log a dose', fill: async (p) => { const s = p.getByRole('dialog').getByLabel(lbl('Medication')); await s.selectOption({ index: 1 }); await sel('Status', 'taken')(p); }, expectRow: { status: 'taken' } },
  { name: 'clinician', user: 'amara', url: '/appointments?tab=clinicians', api: '/clinicians', add: 'Add clinician', fill: all(txt('Name', 'Dr. Helen Moore'), txt('Specialty', 'Dermatology')), expectRow: { name: 'Dr. Helen Moore', specialty: 'Dermatology' } },
  { name: 'appointment', user: 'amara', url: '/appointments?tab=appts', api: '/appointments', add: 'Add appointment', fill: all(txt('What is it for?', 'Thyroid blood test'), sel('Status', 'scheduled')), expectRow: { title: 'Thyroid blood test', status: 'scheduled' } },
  { name: 'hydration', user: 'amara', url: '/wellness?tab=hydration', api: '/wellness/hydration', add: 'Add water', fill: txt('Amount (ml)', '750'), expectRow: { amountMl: 750 } },
  { name: 'exercise', user: 'amara', url: '/wellness?tab=exercise', api: '/wellness/exercise', add: 'Add activity', fill: all(txt('Activity', 'Pilates'), txt('Minutes', '45')), expectRow: { activity: 'Pilates', durationMinutes: 45 } },
  { name: 'nutrition', user: 'amara', url: '/wellness?tab=nutrition', api: '/wellness/nutrition', add: 'Add meal', fill: all(sel('Meal', 'lunch'), txt('What you ate', 'Chickpea and spinach salad')), expectRow: { meal: 'lunch', description: 'Chickpea and spinach salad' } },
];

for (const w of W) {
  const test = asUser(w.user);
  test(`${w.name}: list matches API, then create → edit → refresh → delete in the UI`, async ({ page }) => {
    const problems = watch(page);
    await page.goto(w.url);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const main = page.locator('main');
    const cards = main.locator('li').filter({ has: page.getByRole('button', { name: 'Edit' }) });

    // 1) What the UI lists equals what the API returns (first page of 30).
    const before = await apiGet<{ id: string; notes?: string }[]>(page, `${w.api}?limit=100`);
    await expect(cards).toHaveCount(Math.min(before.length, 30));
    if (before.length) await noBrokenValues(page);

    // 2) Create through the form.
    const marker = `QA ${w.name} ${Date.now()}`;
    await main.getByRole('button', { name: w.add, exact: true }).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await w.fill(page);
    await dialog.getByLabel(lbl(w.notesLabel ?? 'Notes')).fill(marker);
    await dialog.getByRole('button', { name: /^Save / }).click();
    await expect(dialog).toBeHidden();
    const card = cards.filter({ hasText: marker });
    await expect(card).toHaveCount(1);
    const after = await apiGet<Record<string, unknown>[]>(page, `${w.api}?limit=100`);
    const created = after.find((r) => r.notes === marker)!;
    expect(created, 'row persisted').toBeTruthy();
    expect(created).toMatchObject(w.expectRow);
    expect(after.length).toBe(before.length + 1);
    await shot(page, `record-${w.name.replace(/\W+/g, '-')}`);

    // 3) Edit through the form → version 2, "Edited" badge.
    await card.getByRole('button', { name: 'Edit' }).click();
    await page.getByRole('dialog').getByLabel(lbl(w.notesLabel ?? 'Notes')).fill(`${marker} (edited)`);
    await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
    const edited = cards.filter({ hasText: `${marker} (edited)` });
    await expect(edited).toHaveCount(1);
    await expect(edited.getByText('Edited', { exact: true })).toBeVisible();
    expect((await apiGet<{ version: number }>(page, `${w.api}/${created.id}`)).version).toBe(2);

    // 4) Survives a browser refresh.
    await page.reload();
    await expect(cards.filter({ hasText: `${marker} (edited)` })).toHaveCount(1);

    // 5) Correction history, then delete through the confirm dialog.
    await cards.filter({ hasText: marker }).getByRole('button', { name: 'Correction history' }).click();
    await expect(page.getByRole('dialog', { name: 'Correction history' }).getByRole('listitem')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await cards.filter({ hasText: marker }).getByRole('button', { name: 'Delete' }).click();
    // Wait for the real DELETE (while the modal is open the list is aria-hidden, so a role-based count reads 0 early).
    const [delRes] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === 'DELETE' && r.url().endsWith(`${w.api}/${created.id}`)),
      page.getByRole('dialog', { name: 'Delete this entry?' }).getByRole('button', { name: 'Delete' }).click(),
    ]);
    expect(delRes.status()).toBe(204);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(cards.filter({ hasText: marker })).toHaveCount(0);
    expect((await page.request.get(`/api/v1${w.api}/${created.id}`)).status()).toBe(404);
    expect(problems).toEqual([]);
  });
}
