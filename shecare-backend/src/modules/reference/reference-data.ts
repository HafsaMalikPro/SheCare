import type { PrismaClient } from '@prisma/client';

/**
 * Reference data only (§12.4 seed rule): consent versions, the symptom catalog and content categories.
 * No users and no health records. Idempotent; run by `pnpm db:seed`, the test setup and deployment.
 */
export const CONSENT_VERSIONS = [
  {
    purpose: 'essential',
    version: 1,
    title: 'Essential processing',
    description: 'Storing the records you add so the service works: your account, your health entries, reports you request and the security of your account. Needed to use SheCare. To stop it, delete your account.',
  },
  {
    purpose: 'product_analytics',
    version: 1,
    title: 'Product analytics',
    description: 'Counting how features are used (for example "a report was created") to improve SheCare. Never includes your health entries and never used for advertising.',
  },
  {
    purpose: 'research',
    version: 1,
    title: 'Research',
    description: 'Allowing de-identified, aggregated data to be used in approved women’s health research. Off unless you switch it on. You can withdraw at any time for future studies.',
  },
  {
    purpose: 'ai_processing',
    version: 1,
    title: 'Education assistant',
    description: 'Letting the optional education assistant process your questions and, only if you choose per question, a minimised summary of your own records. Not used to train AI models.',
  },
  {
    purpose: 'marketing_email',
    version: 1,
    title: 'News and product emails',
    description: 'Occasional emails about new features. Never contains health details. Unsubscribe any time.',
  },
] as const;

/** Common symptoms for one-tap logging (FR-SYM-01). Neutral, descriptive names; no diagnostic labels. */
export const SYMPTOMS: [code: string, name: string, category: string][] = [
  ['cramps', 'Cramps', 'pain'],
  ['headache', 'Headache', 'pain'],
  ['migraine', 'Migraine', 'pain'],
  ['back_pain', 'Lower back pain', 'pain'],
  ['pelvic_pain', 'Pelvic pain', 'pain'],
  ['joint_pain', 'Joint pain', 'pain'],
  ['muscle_aches', 'Muscle aches', 'pain'],
  ['breast_tenderness', 'Breast tenderness', 'breast'],
  ['bloating', 'Bloating', 'digestive'],
  ['nausea', 'Nausea', 'digestive'],
  ['constipation', 'Constipation', 'digestive'],
  ['diarrhoea', 'Diarrhoea', 'digestive'],
  ['appetite_increase', 'Increased appetite', 'digestive'],
  ['appetite_decrease', 'Reduced appetite', 'digestive'],
  ['cravings', 'Food cravings', 'digestive'],
  ['acne', 'Acne or breakouts', 'skin_hair'],
  ['oily_skin', 'Oily skin', 'skin_hair'],
  ['dry_skin', 'Dry skin', 'skin_hair'],
  ['hair_thinning', 'Hair thinning', 'skin_hair'],
  ['excess_hair', 'Unwanted hair growth', 'skin_hair'],
  ['fatigue', 'Fatigue', 'energy'],
  ['low_energy', 'Low energy', 'energy'],
  ['dizziness', 'Dizziness', 'energy'],
  ['anxiety', 'Anxiety', 'emotional'],
  ['irritability', 'Irritability', 'emotional'],
  ['low_mood', 'Low mood', 'emotional'],
  ['mood_swings', 'Mood swings', 'emotional'],
  ['tearfulness', 'Tearfulness', 'emotional'],
  ['insomnia', 'Trouble sleeping', 'sleep'],
  ['night_waking', 'Waking in the night', 'sleep'],
  ['hot_flash', 'Hot flush', 'vasomotor'],
  ['night_sweats', 'Night sweats', 'vasomotor'],
  ['chills', 'Chills', 'vasomotor'],
  ['palpitations', 'Heart palpitations', 'vasomotor'],
  ['vaginal_dryness', 'Vaginal dryness', 'urogenital'],
  ['discharge_change', 'Change in discharge', 'urogenital'],
  ['urinary_urgency', 'Urinary urgency', 'urogenital'],
  ['low_libido', 'Lower libido', 'urogenital'],
  ['high_libido', 'Higher libido', 'urogenital'],
  ['brain_fog', 'Brain fog', 'cognitive'],
  ['poor_concentration', 'Poor concentration', 'cognitive'],
  ['forgetfulness', 'Forgetfulness', 'cognitive'],
  ['swelling', 'Swelling', 'other'],
  ['ovulation_pain', 'Mid-cycle pain', 'pain'],
];

export const CONTENT_CATEGORIES = [
  { slug: 'periods-and-cycles', name: 'Periods and cycles', sortOrder: 1 },
  { slug: 'pcos-and-irregular-cycles', name: 'PCOS and irregular cycles', sortOrder: 2 },
  { slug: 'fertility', name: 'Fertility', sortOrder: 3 },
  { slug: 'pregnancy', name: 'Pregnancy', sortOrder: 4 },
  { slug: 'postpartum', name: 'Postpartum', sortOrder: 5 },
  { slug: 'perimenopause-and-menopause', name: 'Perimenopause and menopause', sortOrder: 6 },
  { slug: 'wellbeing', name: 'Sleep, mood and wellbeing', sortOrder: 7 },
  { slug: 'appointments', name: 'Preparing for appointments', sortOrder: 8 },
  { slug: 'help', name: 'Help centre', description: 'How to use SheCare', sortOrder: 9 },
  { slug: 'safety', name: 'When to seek care', description: 'Urgent-symptom pathways approved by clinical reviewers for each market', sortOrder: 10 },
];

export async function ensureReferenceData(prisma: PrismaClient) {
  for (const v of CONSENT_VERSIONS) {
    await prisma.consentVersion.upsert({ where: { purpose_version: { purpose: v.purpose, version: v.version } }, create: { ...v }, update: { title: v.title, description: v.description } });
  }
  for (const [i, [code, name, category]] of SYMPTOMS.entries()) {
    await prisma.symptomDefinition.upsert({ where: { code }, create: { code, name, category, sortOrder: i }, update: { name, category, sortOrder: i } });
  }
  for (const c of CONTENT_CATEGORIES) {
    await prisma.articleCategory.upsert({ where: { slug: c.slug }, create: c, update: { name: c.name, sortOrder: c.sortOrder, description: c.description ?? null } });
  }
}
