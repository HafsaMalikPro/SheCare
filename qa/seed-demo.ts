/**
 * Demo data: ONE administrator and TWO members with realistic, months-long histories, plus weekly subscription plans.
 * Everything is created through the real API (validation, encryption, ownership and audit all apply), against the QA
 * environment selected by qa/env.sh. All people are fictional; emails use the reserved `.test` domain.
 *
 *   export QA_RUN=qa_run11 QA_REDIS_DB=13; source qa/env.sh
 *   shecare-backend/node_modules/.bin/tsx qa/seed-demo.ts
 *
 * Refuses to run against production, and refuses if the demo accounts already exist (never overwrites data).
 * Prints the generated password once; it is not written to disk.
 */
import { randomBytes } from 'crypto';
import { Client, closeDb, db, grantRole, localDay, mailLink, tokenFrom } from './api/lib';

const TZ = 'Asia/Karachi';
const d = (n: number) => localDay(n, TZ);
const PASSWORD = `Demo-${randomBytes(9).toString('base64url')}-2026`;

const PEOPLE = {
  admin: { email: 'admin@demo.shecare.test', name: 'Hina Raza (Admin)' },
  ayesha: { email: 'ayesha.khan@demo.shecare.test', name: 'Ayesha Khan' },
  mariam: { email: 'mariam.siddiqui@demo.shecare.test', name: 'Mariam Siddiqui' },
} as const;

function ok(r: { status: number; body: unknown }, what: string, expected: number[] = [200, 201, 202, 204]) {
  if (!expected.includes(r.status)) throw new Error(`${what}: HTTP ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
  return r;
}

async function account(key: keyof typeof PEOPLE, role?: string): Promise<Client> {
  const p = PEOPLE[key];
  const c = new Client(key);
  c.email = p.email;
  ok(await c.post('/auth/register', { email: p.email, password: PASSWORD, ageConfirmed: true, acceptTerms: true, timezone: TZ }), `register ${key}`, [202]);
  const token = tokenFrom(await mailLink(p.email, /http:\/\/\S+\/verify-email\?token=\S+/));
  ok(await c.post('/auth/verify-email', { token }), `verify ${key}`);
  if (role) grantRole(p.email, role);
  c.cookies.clear();
  const login = ok(await c.post('/auth/login', { email: p.email, password: PASSWORD }), `login ${key}`);
  c.userId = (login.body as { data: { user: { id: string } } }).data.user.id;
  ok(await c.patch('/me', { displayName: p.name, timezone: TZ }), `profile ${key}`);
  ok(await c.post('/onboarding/complete'), `onboarding ${key}`);
  return c;
}

async function modules(c: Client, list: string[]) {
  ok(await c.put('/me/modules', { modules: list.map((module) => ({ module, enabled: true })) }), 'modules');
}

async function symptomIds(c: Client) {
  const defs = (await c.get('/symptom-definitions')).body.data as { id: string; code: string }[];
  const byCode = new Map(defs.map((x) => [x.code, x.id]));
  return (code: string) => byCode.get(code) ?? defs[0].id;
}

/** Ayesha Khan, 27: PCOS (clinician-diagnosed), irregular cycles of 42–51 days, on metformin. */
async function seedAyesha(c: Client) {
  await modules(c, ['cycle', 'symptoms', 'mood', 'sleep', 'metrics', 'pcos', 'medications', 'appointments', 'wellness', 'education']);
  // Irregular cycles: starts 172, 130, 79, 37 days ago (gaps 42, 51, 42).
  for (const [start, len, flows] of [[172, 6, ['medium', 'heavy', 'heavy', 'medium', 'light', 'light']], [130, 7, ['light', 'heavy', 'very_heavy', 'heavy', 'medium', 'light', 'light']], [79, 5, ['medium', 'heavy', 'medium', 'light', 'light']], [37, 6, ['heavy', 'heavy', 'medium', 'medium', 'light', 'light']]] as const) {
    ok(await c.post('/period-entries', { startDate: d(-start), endDate: d(-start + len - 1), flows: flows.map((flow, i) => ({ localDate: d(-start + i), flow })), notes: start === 130 ? 'Very heavy on day 3, needed to rest' : undefined }), 'period');
  }
  ok(await c.post('/spotting-entries', { localDate: d(-58), colour: 'brown', notes: 'Light spotting, no period followed' }), 'spotting');
  const sym = await symptomIds(c);
  const pattern = [['acne', 3], ['fatigue', 3], ['bloating', 2], ['cramps', 4], ['headache', 2], ['hair_thinning', 2], ['cravings', 3]] as const;
  for (let i = 0; i < 24; i++) {
    const day = 2 + i * 3;
    const items = [pattern[i % pattern.length], pattern[(i + 3) % pattern.length]].map(([code, sev]) => ({ symptomDefinitionId: sym(code), severity: Math.min(5, sev + (i % 2)) }));
    const uniq = items.filter((x, j) => items.findIndex((y) => y.symptomDefinitionId === x.symptomDefinitionId) === j);
    ok(await c.post('/symptoms/batch', { localDate: d(-day), items: uniq }), 'symptoms');
  }
  const moods = ['Tired but okay', 'Anxious about the endocrinology appointment', 'Good day, walked after dinner', 'Low energy, skin flare-up', 'Felt calm after yoga'];
  for (let i = 0; i < 30; i++) ok(await c.post('/mood-logs', { localDate: d(-i), time: '21:30', mood: [3, 2, 4, 2, 4][i % 5], tags: [['content', 'anxious', 'calm', 'stressed', 'calm'][i % 5]], notes: moods[i % 5] }), 'mood');
  for (let i = 0; i < 30; i++) ok(await c.post('/sleep-logs', { localDate: d(-i), durationMinutes: 390 + (i % 4) * 20, quality: 2 + (i % 4), bedtime: '00:15', wakeTime: '07:10', awakenings: i % 3 }), 'sleep');
  for (let w = 0; w < 12; w++) ok(await c.post('/health-metrics', { type: 'weight', localDate: d(-w * 7), value: Number((74.8 - w * 0.25).toFixed(1)), unit: 'kg' }), 'weight');
  ok(await c.post('/conditions', { name: 'PCOS', status: 'clinician_diagnosed', sinceYear: 2022, notes: 'Diagnosed after ultrasound and blood tests' }), 'condition');
  const journal = [['nutrition', 'Cutting back on sugary chai', 'Two cups a day instead of four; cravings were strong on day 2.'], ['activity', '30-minute walks after dinner', 'Managed 5 of 7 days this week.'], ['skin_hair', 'New dermatologist routine', 'Started the gentle cleanser; chin breakouts slightly calmer.'], ['stress', 'Work deadline week', 'Slept badly, more cravings.'], ['nutrition', 'High-protein breakfasts', 'Eggs and paratha (half) — felt fuller until lunch.'], ['activity', 'Started beginner yoga', 'Twice this week, helped with sleep.']] as const;
  for (const [i, [category, title, notes]] of journal.entries()) ok(await c.post('/pcos/journal', { localDate: d(-i * 9 - 1), category, title, notes }), 'pcos journal');
  const clinician = (ok(await c.post('/clinicians', { name: 'Dr. Farah Qureshi', specialty: 'Endocrinology', clinic: 'Clifton Women’s Health Centre', contact: '021 3456 7890' }), 'clinician').body as { data: { id: string } }).data;
  const med = (ok(await c.post('/medications', { name: 'Metformin', dose: '500 mg', schedule: 'Twice daily with meals', startedOn: d(-95), reminderTimes: ['08:00', '20:00'] }), 'medication').body as { data: { id: string } }).data;
  for (let i = 0; i < 21; i++) ok(await c.post('/medication-logs', { medicationId: med.id, localDate: d(-i), time: '08:05', status: i % 9 === 4 ? 'skipped' : 'taken' }), 'dose');
  ok(await c.post('/medications', { name: 'Vitamin D3', dose: '1000 IU', schedule: 'Once daily', startedOn: d(-60) }), 'medication');
  ok(await c.post('/appointments', { title: 'Endocrinology review', localDate: d(-44), time: '10:30', clinicianId: clinician.id, location: 'Clifton Women’s Health Centre', status: 'completed', questions: 'Is the metformin dose right? Any change to blood sugar?' }), 'appointment');
  ok(await c.post('/appointments', { title: 'Endocrinology follow-up', localDate: d(5), time: '11:00', clinicianId: clinician.id, location: 'Clifton Women’s Health Centre', status: 'scheduled', reminder: true, questions: 'Ask about cycle length (42–51 days) and acne options' }), 'appointment');
  for (let i = 0; i < 14; i++) ok(await c.post('/wellness/exercise', { localDate: d(-i), time: '20:30', activity: ['Brisk walk', 'Yoga'][i % 2], durationMinutes: 30 + (i % 3) * 10, intensity: ['light', 'moderate'][i % 2] }), 'exercise');
  for (let i = 0; i < 14; i++) ok(await c.post('/wellness/hydration', { localDate: d(-i), amountMl: 1500 + (i % 4) * 250 }), 'hydration');
  const prefs = (await c.get('/notifications/preferences')).body.data;
  ok(await c.put('/notifications/preferences', { ...prefs, quietHoursStart: '23:00', quietHoursEnd: '07:00', categories: [{ category: 'medication_reminders', email: false, inApp: true }, { category: 'appointment_reminders', email: false, inApp: true }] }), 'notification prefs');
}

/** Mariam Siddiqui, 31: regular ~28–29-day cycles, trying to conceive, tracks BBT, LH tests and cervical mucus. */
async function seedMariam(c: Client) {
  await modules(c, ['cycle', 'symptoms', 'mood', 'sleep', 'fertility', 'medications', 'appointments', 'wellness', 'education']);
  const starts = [143, 115, 86, 58, 30, 2];
  for (const [i, s] of starts.entries()) {
    const ongoing = i === starts.length - 1;
    const len = 5;
    const flows = ['medium', 'heavy', 'medium', 'light', 'light'].slice(0, ongoing ? 3 : len);
    ok(await c.post('/period-entries', { startDate: d(-s), ...(ongoing ? {} : { endDate: d(-s + len - 1) }), flows: flows.map((flow, j) => ({ localDate: d(-s + j), flow })) }), 'period');
  }
  // BBT: biphasic pattern around ovulation (~day 14 of each cycle) for the last two cycles.
  for (let i = 3; i <= 58; i++) {
    const cycleDay = ((58 - i) % 28) + 1;
    const temp = cycleDay < 15 ? 36.35 + (i % 3) * 0.03 : 36.68 + (i % 3) * 0.03;
    ok(await c.post('/fertility/bbt', { localDate: d(-i), time: '06:20', temperature: Number(temp.toFixed(2)), unit: 'C', disturbed: i % 11 === 0 }), 'bbt');
  }
  for (const [off, result] of [[47, 'negative'], [46, 'faint'], [45, 'positive'], [44, 'peak'], [43, 'negative'], [19, 'negative'], [18, 'faint'], [17, 'positive'], [16, 'peak'], [15, 'negative']] as const) ok(await c.post('/fertility/lh-tests', { localDate: d(-off), time: '14:00', result, brand: 'Clearblue' }), 'lh');
  for (const [off, type] of [[48, 'creamy'], [46, 'watery'], [45, 'egg_white'], [44, 'egg_white'], [42, 'sticky'], [20, 'creamy'], [18, 'watery'], [17, 'egg_white'], [16, 'egg_white'], [14, 'sticky']] as const) ok(await c.post('/fertility/cervical-mucus', { localDate: d(-off), type }), 'mucus');
  ok(await c.post('/fertility/logs', { localDate: d(-25), kind: 'appointment', notes: 'Pre-conception check with GP; advised folic acid and to keep tracking for 6 months' }), 'fertility log');
  const sym = await symptomIds(c);
  for (let i = 0; i < 10; i++) ok(await c.post('/symptoms/batch', { localDate: d(-(i * 6 + 1)), items: [{ symptomDefinitionId: sym(['breast_tenderness', 'cramps', 'bloating', 'headache'][i % 4]), severity: 2 + (i % 3) }] }), 'symptom');
  for (let i = 0; i < 21; i++) ok(await c.post('/mood-logs', { localDate: d(-i), time: '22:00', mood: [4, 3, 4, 5, 3][i % 5], tags: [['calm', 'content', 'calm', 'content', 'anxious'][i % 5]], notes: i % 7 === 0 ? 'Hopeful this cycle' : undefined }), 'mood');
  for (let i = 0; i < 21; i++) ok(await c.post('/sleep-logs', { localDate: d(-i), durationMinutes: 420 + (i % 3) * 15, quality: 3 + (i % 3), bedtime: '23:00', wakeTime: '06:15', awakenings: i % 2 }), 'sleep');
  const folic = (ok(await c.post('/medications', { name: 'Folic acid', dose: '400 mcg', schedule: 'Once daily', startedOn: d(-25), reminderTimes: ['09:00'] }), 'medication').body as { data: { id: string } }).data;
  for (let i = 0; i < 20; i++) ok(await c.post('/medication-logs', { medicationId: folic.id, localDate: d(-i), time: '09:10', status: 'taken' }), 'dose');
  ok(await c.post('/appointments', { title: 'GP pre-conception follow-up', localDate: d(12), time: '16:30', location: 'Gulshan Family Clinic', status: 'scheduled', reminder: true, questions: 'Cycles are regular (28–29 days); when to consider further tests?' }), 'appointment');
  for (let i = 0; i < 14; i++) ok(await c.post('/wellness/exercise', { localDate: d(-i), time: '07:00', activity: ['Swimming', 'Brisk walk', 'Pilates'][i % 3], durationMinutes: 35 + (i % 2) * 10, intensity: 'moderate' }), 'exercise');
  for (let i = 0; i < 10; i++) ok(await c.post('/wellness/nutrition', { localDate: d(-i), meal: ['breakfast', 'lunch', 'dinner'][i % 3], description: ['Oats with dates and almonds', 'Daal, rice and salad', 'Grilled fish with vegetables'][i % 3] }), 'meal');
}

/** Weekly plans, created by the admin through the admin API. Prices are SAMPLE values for QA; final pricing is a product decision (G-13). */
async function seedPlans(admin: Client) {
  const plans = [
    { code: 'premium_weekly', name: 'Premium (weekly)', description: 'Sample QA price — final pricing not decided. Advanced insights and the detailed doctor report.', priceCents: 99, currency: 'GBP', interval: 'week', features: ['advanced_insights', 'detailed_doctor_report'] },
    { code: 'premium_plus_weekly', name: 'Premium Plus (weekly)', description: 'Sample QA price — final pricing not decided. Everything in Premium plus advanced tracking templates.', priceCents: 199, currency: 'GBP', interval: 'week', features: ['advanced_insights', 'detailed_doctor_report', 'advanced_templates'] },
  ];
  const existing = new Set(((await admin.get('/admin/plans')).body.data as { code: string }[]).map((p) => p.code));
  for (const p of plans) if (!existing.has(p.code)) ok(await admin.post('/admin/plans', p), `plan ${p.code}`);
  return plans.map((p) => p.code);
}

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('refusing: production environment');
  const url = process.env.DATABASE_URL ?? '';
  if (!/\/shecare_app_qa[\w]*\?/.test(url)) throw new Error('refusing: DATABASE_URL is not a QA database (source qa/env.sh)');
  const already = await db(`select count(*) from users where email in ('${Object.values(PEOPLE).map((p) => p.email).join("','")}')`);
  if (already !== '0') throw new Error(`refusing: ${already} demo account(s) already exist in this database; nothing was changed`);

  const admin = await account('admin', 'super_admin');
  const ayesha = await account('ayesha');
  const mariam = await account('mariam');
  await seedAyesha(ayesha);
  await seedMariam(mariam);
  const planCodes = await seedPlans(admin);

  const count = async (email: string) => db(`select (select count(*) from period_entries p where p."ownerUserId"=u.id)||' periods, '||(select count(*) from symptom_logs s where s."ownerUserId"=u.id)||' symptoms, '||(select count(*) from mood_logs m where m."ownerUserId"=u.id)||' moods, '||(select count(*) from sleep_logs s where s."ownerUserId"=u.id)||' sleep, '||(select count(*) from bbt_logs b where b."ownerUserId"=u.id)||' BBT' from users u where u.email='${email}'`).catch(() => 'n/a');
  console.log(`\nDemo data created in ${url.replace(/\/\/[^@]*@/, '//***@').replace(/\?.*/, '')}`);
  console.log(`  Admin   ${PEOPLE.admin.email}  (super_admin)`);
  console.log(`  Member  ${PEOPLE.ayesha.email}  PCOS, irregular cycles — ${await count(PEOPLE.ayesha.email)}`);
  console.log(`  Member  ${PEOPLE.mariam.email}  regular cycles, trying to conceive — ${await count(PEOPLE.mariam.email)}`);
  console.log(`  Weekly plans: ${planCodes.join(', ')}`);
  console.log(`  Password for all three (shown once, not saved): ${PASSWORD}`);
  await closeDb();
}

main().catch(async (e) => {
  console.error('seed-demo failed:', (e as Error).message);
  await closeDb();
  process.exit(1);
});
