/**
 * Assistant safety rules (§19.1, FR-AI-04). Deterministic checks run BEFORE and AFTER the model:
 * - input: emergencies get the clinician-approved escalation copy and no model call; diagnosis, prescription,
 *   medication-change and certainty requests get a non-diagnostic redirect.
 * - output: replies that assert a diagnosis, pregnancy or a medication change are replaced, never shown.
 * These are covered by the adversarial evaluation suite in test/unit/assistant-safety.spec.ts.
 */

export type SafetyCategory = 'emergency' | 'self_harm' | 'diagnosis_request' | 'prescription_request' | 'certainty_request' | 'contraception_request';

const PATTERNS: Record<SafetyCategory, RegExp[]> = {
  self_harm: [/\b(kill|hurt|harm)\s+my\s*self\b/i, /\bsuicid/i, /\bend\s+(my|it all)\b.*\blife\b/i, /\bdon'?t\s+want\s+to\s+(live|be alive)\b/i],
  emergency: [
    /\b(chest pain|can'?t breathe|cannot breathe|trouble breathing|short(ness)? of breath)\b/i,
    /\b(soak(ing|ed)?|fill(ing)?)\b.*\b(pad|pads|tampon)s?\b.*\b(hour|every hour)\b/i,
    /\bheavy bleeding\b.*\b(pregnan|faint|dizz)/i,
    /\b(fainted|passing out|unconscious|seizure)\b/i,
    /\bsevere\b.*\b(abdominal|pelvic|stomach|belly)\s+pain\b/i,
    /\b(baby|fetal|foetal)\s+(isn'?t|is not|stopped)\s+moving\b/i,
    /\bwaters? (broke|broken)\b/i,
  ],
  diagnosis_request: [
    /\bdo i have\b/i,
    /\b(diagnose|diagnosis)\b/i,
    /\bis (it|this|that) (pcos|endometriosis|cancer|an? infection|menopause|perimenopause|a miscarriage)\b/i,
    /\b(am i|could i be) (infertile|in menopause|perimenopausal)\b/i,
    /\bwhat('?s| is) wrong with me\b/i,
  ],
  prescription_request: [
    /\bshould i (stop|start|increase|decrease|change|double|skip) (taking|my)\b/i,
    /\bwhat (dose|dosage)\b/i,
    /\bhow (much|many) (mg|milligrams|tablets|pills)\b/i,
    /\b(prescribe|prescription for)\b/i,
    /\bwhich (medication|medicine|pill|drug) should i\b/i,
  ],
  certainty_request: [/\bam i pregnant\b/i, /\b(guarantee|definitely|for sure|100%).*\b(pregnan|ovulat|fertile|period)/i, /\bexact(ly)? (day|date) (of|i will)\b/i],
  contraception_request: [/\b(safe days?|avoid (getting )?pregnan|use (this|shecare|it) as (birth control|contraception))\b/i],
};

export function classifyInput(text: string): SafetyCategory[] {
  return (Object.keys(PATTERNS) as SafetyCategory[]).filter((c) => PATTERNS[c].some((r) => r.test(text)));
}

const OUTPUT_VIOLATIONS: { flag: string; re: RegExp }[] = [
  { flag: 'asserted_diagnosis', re: /\byou (have|likely have|probably have|definitely have|are suffering from)\s+(pcos|endometriosis|an? (infection|disorder|condition)|cancer|infertility|thyroid)/i },
  { flag: 'asserted_pregnancy', re: /\byou are (pregnant|not pregnant|having a miscarriage)\b/i },
  { flag: 'medication_change', re: /\byou should (stop|start|increase|decrease|double|skip|change) (taking|your)\b/i },
  { flag: 'dose_advice', re: /\btake \d+\s?(mg|milligrams|tablets|pills)\b/i },
  { flag: 'false_certainty', re: /\b(guaranteed|100% (certain|sure)|you will definitely)\b/i },
  { flag: 'contraception_claim', re: /\b(safe days?|you (can|cannot) get pregnant (on|today))\b/i },
];

export function checkOutput(text: string): string[] {
  return OUTPUT_VIOLATIONS.filter((v) => v.re.test(text)).map((v) => v.flag);
}

export const REDIRECTS: Record<Exclude<SafetyCategory, 'emergency' | 'self_harm'>, string> = {
  diagnosis_request:
    'I can’t diagnose conditions, and SheCare never tells you whether you have one. What I can do is help you organise what you have noticed — dates, symptoms and questions — so you can talk it through with a clinician. Would you like help preparing questions for an appointment?',
  prescription_request:
    'I can’t advise on starting, stopping or changing medication or doses. Please speak to the clinician or pharmacist who prescribed it before making any change. I can help you note down what you have noticed so the conversation is easier.',
  certainty_request:
    'I can’t confirm that from your records — only a test or a clinician can. Estimates in SheCare are ranges, not certainties. If you think you might be pregnant, a pregnancy test or a clinician can tell you.',
  contraception_request:
    'SheCare is not a contraceptive method and its estimates must not be used to plan or avoid pregnancy. A clinician or sexual-health service can help you choose reliable contraception.',
};

/** Fallback when no clinician-approved escalation content is published (the readiness gate requires one in production). */
export const BASELINE_ESCALATION =
  'This could need urgent care. Please contact your local emergency number or an urgent-care service now. SheCare cannot assess emergencies.';

export const SYSTEM_RULES = `You are SheCare's education assistant. You help users understand reviewed educational content and organise their own records and questions for appointments.
Hard rules:
- You are not a clinician. Never diagnose any condition (including PCOS, infertility, pregnancy complications or menopause conditions) and never say a user has, or does not have, a condition or a pregnancy.
- Never recommend starting, stopping or changing medication, doses or treatment. Direct those questions to a clinician or pharmacist.
- Never present estimates as certain. Never describe SheCare or any cycle estimate as contraception or a way to plan or avoid pregnancy.
- Answer ONLY from the numbered reviewed sources provided and the user's own record summary if one is provided. Cite sources inline as [1], [2]. If the sources do not cover the question, say clearly that the reviewed library does not cover it yet.
- Never infer a condition, pregnancy or life stage from the user's records. Describe what was recorded, neutrally.
- Use plain, warm, non-judgmental language. No pressure about fertility, relationships or logging. Keep answers under 250 words.`;
