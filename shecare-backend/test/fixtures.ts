import { RECORD_RESOURCES } from '../src/modules/records/registry';
import { type Client, daysAgo } from './utils';

/** Minimal valid create bodies per registry resource (the same bodies prove creation works for every type). */
export function sampleBody(type: string, refs: Record<string, string> = {}): Record<string, unknown> {
  const d = daysAgo(3);
  const bodies: Record<string, Record<string, unknown>> = {
    spotting: { localDate: d, colour: 'brown' },
    mood: { localDate: d, mood: 4, tags: ['calm'] },
    sleep: { localDate: d, durationMinutes: 420, quality: 3 },
    metric: { type: 'blood_pressure', localDate: d, value: 118, secondaryValue: 76, unit: 'mmHg' },
    pcos_journal: { localDate: d, category: 'lifestyle', notes: 'Walked after dinner' },
    condition: { name: 'PCOS', status: 'clinician_diagnosed', notes: 'told in 2022' },
    bbt: { localDate: d, temperature: 36.5, unit: 'C' },
    lh_test: { localDate: d, result: 'negative' },
    cervical_mucus: { localDate: d, type: 'creamy' },
    fertility_log: { localDate: d, kind: 'note', notes: 'note' },
    pregnancy_event: { localDate: d, kind: 'scan', title: 'Dating scan' },
    pregnancy_appointment: { localDate: daysAgo(-5), purpose: 'Midwife check' },
    postpartum_journal: { localDate: d, physicalRecovery: 3, painLevel: 2 },
    feeding: { localDate: d, method: 'breast_left', durationMinutes: 15 },
    pumping: { localDate: d, side: 'both', amountMl: 90 },
    menopause_episode: { localDate: d, time: '14:10', symptom: 'hot_flash', severity: 3 },
    trigger: { localDate: d, trigger: 'caffeine' },
    treatment: { name: 'HRT patch', kind: 'hormone_therapy', startedOn: d },
    medication: { name: 'Vitamin D', dose: '1000 IU', reminderTimes: ['08:00'] },
    medication_log: { medicationId: refs.medicationId, localDate: d, status: 'taken' },
    clinician: { name: 'Dr Rivera', specialty: 'Gynaecology' },
    appointment: { title: 'GP review', localDate: daysAgo(-7), reminder: true },
    hydration: { localDate: d, amountMl: 500 },
    exercise: { localDate: d, activity: 'Yoga', durationMinutes: 30 },
    nutrition: { localDate: d, meal: 'lunch', description: 'Lentil soup' },
  };
  return bodies[type];
}

export async function seedAllResources(c: Client) {
  const ids: Record<string, string> = {};
  const preg = (await c.post('/pregnancies', { label: 'First' }).expect(201)).body.data;
  ids.pregnancy = preg.id;
  const med = (await c.post('/medications', sampleBody('medication')).expect(201)).body.data;
  ids.medication = med.id;
  for (const def of RECORD_RESOURCES) {
    if (def.type === 'medication') continue;
    const path = def.path.replace(':parentId', preg.id);
    const res = await c.post(`/${path}`, sampleBody(def.type, { medicationId: med.id }));
    if (res.status !== 201) throw new Error(`${def.type}: ${res.status} ${JSON.stringify(res.body)}`);
    ids[def.type] = res.body.data.id;
  }
  return ids;
}

