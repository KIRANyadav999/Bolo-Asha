/**
 * LocalRuleExtractionProvider — deterministic, offline, regex/keyword extraction.
 *
 * Purpose: let the worker get suggestions on budget phones without internet or a local LLM.
 * It is intentionally conservative and much weaker than the cloud LLM:
 *  - Supports numbers for BP, weight, temperature, haemoglobin, pregnancy month/weeks,
 *    a small symptom vocabulary (English, Hindi, Telugu), a few medications and
 *    relative follow-up dates.
 *  - Does NOT extract patient names or free-text referral observations (marked not_supported).
 *  - Every value it returns must be confirmed by the worker.
 */
import { DANGER_SIGNS } from '@/features/safety/dangerSigns';
import { addDays } from '@/core/utils/dates';
import {
  emptyField,
  type ExtractedField,
  type ExtractedVisit,
  type ExtractionProvider,
  type ExtractionResult,
} from './types';

const DEVANAGARI_DIGITS = '०१२३४५६७८९';
const TELUGU_DIGITS = '౦౧౨౩౪౫౬౭౮౯';

/** Convert Devanagari / Telugu digits to ASCII so one set of regexes works for all three scripts. */
/** Days of cough stated in a sentence ("3 weeks", "15 दिन", "3 వారాలుగా"), or null if not stated. */
export function coughDurationDays(text: string): number | null {
  const s = normaliseDigits(text);
  const weeks = s.match(/(\d+)\s*(weeks?|हफ्त|सप्ताह|వారా)/i);
  const days = s.match(/(\d+)\s*(days?|दिन|రోజు)/i);
  return weeks ? Number(weeks[1]) * 7 : days ? Number(days[1]) : null;
}

export function normaliseDigits(text: string): string {
  return text.replace(/[०-९౦-౯]/g, (ch) => {
    const d = DEVANAGARI_DIGITS.indexOf(ch);
    return String(d >= 0 ? d : TELUGU_DIGITS.indexOf(ch));
  });
}

const NUM = '(\\d{1,3}(?:\\.\\d{1,2})?)';
const LOCAL_CONFIDENCE = 0.6; // fixed heuristic confidence: always requires worker confirmation

function mentioned<T>(value: T, evidence: string, confidence = LOCAL_CONFIDENCE): ExtractedField<T> {
  return { status: 'mentioned', value, confidence, evidence: evidence.trim() };
}
function unclear<T>(evidence: string): ExtractedField<T> {
  return { status: 'unclear', value: null, confidence: null, evidence: evidence.trim() };
}
const notSupported = <T>(): ExtractedField<T> => ({ status: 'not_supported', value: null, confidence: null, evidence: null });

function sentences(text: string): string[] {
  return text.split(/[.!?।\n]+/).map((s) => s.trim()).filter(Boolean);
}

/** Negation cues: English precedes the keyword; Hindi/Telugu usually follow it. */
const NEG_BEFORE = /\b(no|not|denies|without|nil)\s+(\w+\s+){0,2}$/i;
const NEG_AFTER = /^\s*(\S+\s+){0,2}(नहीं|नही|nahi|nahin|లేదు|లేవు|ledu|levu)/i;

function isNegated(sentence: string, index: number, keyword: string): boolean {
  const before = sentence.slice(Math.max(0, index - 30), index);
  const after = sentence.slice(index + keyword.length, index + keyword.length + 30);
  return NEG_BEFORE.test(before) || NEG_AFTER.test(after);
}

function extractBP(text: string): { sys: ExtractedField<number>; dia: ExtractedField<number> } {
  const re = new RegExp(`(\\d{2,3})\\s*(?:/|by|over|बाई|बटा|పై|బై)\\s*(\\d{2,3})`, 'i');
  const m = text.match(re);
  if (m) {
    const sys = Number(m[1]);
    const dia = Number(m[2]);
    if (sys > dia) return { sys: mentioned(sys, m[0]), dia: mentioned(dia, m[0]) };
    return { sys: unclear(m[0]), dia: unclear(m[0]) };
  }
  if (/\b(bp|blood pressure)\b|बीपी|रक्तचाप|బీపీ|రక్తపోటు/i.test(text)) {
    // BP was talked about but no readable pair: unclear, never "normal".
    const ev = text.match(/.{0,20}(bp|blood pressure|बीपी|रक्तचाप|బీపీ|రక్తపోటు).{0,20}/i)?.[0] ?? '';
    return { sys: unclear(ev), dia: unclear(ev) };
  }
  return { sys: emptyField(), dia: emptyField() };
}

function firstNumberField(text: string, re: RegExp, transform?: (n: number) => number | null): ExtractedField<number> {
  const m = text.match(re);
  if (!m) return emptyField();
  const raw = Number(m[1]);
  const value = transform ? transform(raw) : raw;
  return value === null || Number.isNaN(value) ? unclear(m[0]) : mentioned(value, m[0]);
}

function extractTemperatureC(text: string): ExtractedField<number> {
  const re = new RegExp(`${NUM}\\s*(?:°\\s*)?(f\\b|c\\b|degree|degrees|डिग्री|డిగ్రీ|fahrenheit|celsius)`, 'i');
  return firstNumberField(text, re, (n) => {
    if (n >= 90 && n <= 110) return Math.round(((n - 32) * 5) / 9 * 10) / 10; // Fahrenheit
    if (n >= 30 && n <= 45) return n;
    return null;
  });
}

function extractSymptoms(text: string, notices: string[]): ExtractedVisit['symptoms'] {
  const lower = text.toLowerCase();
  const found = new Map<string, ExtractedVisit['symptoms'][number]>();
  for (const sentence of sentences(lower)) {
    for (const sign of DANGER_SIGNS) {
      const keywords = [...sign.keywords.en, ...sign.keywords.hi, ...sign.keywords.te];
      for (const kw of keywords) {
        const k = kw.toLowerCase();
        const idx = sentence.indexOf(k);
        if (idx < 0) continue;
        if (isNegated(sentence, idx, k)) {
          notices.push(`extraction.negatedSymptom|${sign.code}|${kw}`);
          continue;
        }
        if (!found.has(sign.code)) {
          found.set(sign.code, { code: sign.code, label: null, confidence: LOCAL_CONFIDENCE, evidence: sentence });
        }
      }
    }
  }
  // Cough duration → COUGH_2_WEEKS when duration ≥ 14 days is stated in the same sentence.
  const cough = found.get('COUGH');
  if (cough?.evidence) {
    const durationDays = coughDurationDays(cough.evidence);
    if (durationDays !== null && durationDays >= 14) {
      found.set('COUGH_2_WEEKS', { code: 'COUGH_2_WEEKS', label: null, confidence: LOCAL_CONFIDENCE, evidence: cough.evidence });
    } else if (durationDays === null) {
      notices.push('extraction.coughDurationUnknown');
    }
  }
  return Array.from(found.values());
}

const MEDICATION_KEYWORDS: Array<[string, string[]]> = [
  ['IFA (iron folic acid)', ['ifa', 'iron', 'folic', 'आयरन', 'आइरन', 'ఐరన్']],
  ['Calcium', ['calcium', 'कैल्शियम', 'కాల్షియం']],
  ['TB medicines', ['tb medicine', 'tb tablets', 'टीबी की दवा', 'టీబీ మందులు']],
  ['Paracetamol', ['paracetamol', 'पैरासिटामोल', 'పారాసిటమాల్']],
];

function extractMedications(text: string): ExtractedVisit['medications'] {
  const lower = text.toLowerCase();
  return MEDICATION_KEYWORDS.filter(([, kws]) => kws.some((k) => new RegExp(`(^|[^a-z])${k}`, 'i').test(lower))).map(
    ([name, kws]) => ({ name, evidence: kws.find((k) => lower.includes(k)) ?? null }),
  );
}

function extractFollowUp(text: string, today: string): ExtractedField<string> {
  const m =
    text.match(/(?:after|in)\s+(\d{1,2})\s*days?/i) ??
    text.match(/(\d{1,2})\s*दिन\s*(?:बाद|के बाद)/) ??
    text.match(/(\d{1,2})\s*రోజు?ల?\s*(?:తర్వాత|తరువాత)/);
  if (m) return mentioned(addDays(today, Number(m[1])), m[0], 0.5);
  const w = text.match(/(?:after|in)\s+(\d{1,2})\s*weeks?/i) ?? text.match(/(\d{1,2})\s*(?:हफ्ते|सप्ताह)\s*बाद/) ?? text.match(/(\d{1,2})\s*వారాల\s*(?:తర్వాత|తరువాత)/);
  if (w) return mentioned(addDays(today, Number(w[1]) * 7), w[0], 0.5);
  if (/next week|अगले हफ्ते|వచ్చే వారం/i.test(text)) return mentioned(addDays(today, 7), 'next week', 0.4);
  if (/follow[- ]?up|फॉलो|ఫాలో/i.test(text)) return unclear('follow-up mentioned without a date');
  return emptyField();
}

export function extractLocally(transcript: string, today: string): { record: ExtractedVisit; notices: string[] } {
  const notices: string[] = ['extraction.localLimited'];
  const text = normaliseDigits(transcript);
  const { sys, dia } = extractBP(text);

  const pregnant = /pregnan|गर्भ|प्रेग्नें|గర్భ/i.test(text);
  const record: ExtractedVisit = {
    patientName: notSupported(),
    pregnancyMonth: firstNumberField(text, new RegExp(`(\\d{1,2})\\s*(?:st|nd|rd|th)?\\s*(?:month|महीन|मास|నెల)`, 'i'), (n) => (n >= 1 && n <= 10 ? n : null)),
    gestationalWeeks: pregnant
      ? firstNumberField(text, /(\d{1,2})\s*(?:weeks?|हफ्त|सप्ताह|వారా)/i, (n) => (n >= 1 && n <= 45 ? n : null))
      : emptyField(),
    bpSystolic: sys,
    bpDiastolic: dia,
    weightKg: firstNumberField(text, new RegExp(`${NUM}\\s*(?:kg|kgs|kilo|किलो|కిలో|కేజీ)`, 'i')),
    temperatureC: extractTemperatureC(text),
    hemoglobin: firstNumberField(text, new RegExp(`(?:hb|haemoglobin|hemoglobin|हीमोग्लोबिन|एचबी|హిమోగ్లోబిన్)\\D{0,12}${NUM}`, 'i')),
    symptoms: extractSymptoms(text, notices),
    medications: extractMedications(text),
    visitDate: /\btoday\b|आज|ఈరోజు|ఈ రోజు/i.test(text) ? mentioned(today, 'today', 0.7) : emptyField(),
    nextFollowUpDate: extractFollowUp(text, today),
    referralObservations: [],
  };
  notices.push('extraction.referralNotSupportedLocally');
  return { record, notices };
}

export class LocalRuleExtractionProvider implements ExtractionProvider {
  readonly id = 'local_rules' as const;
  async isAvailable() {
    return true;
  }
  async extract(input: { transcript: string; languageCode: string; today: string }): Promise<ExtractionResult> {
    const { record, notices } = extractLocally(input.transcript, input.today);
    return {
      provider: this.id,
      model: 'bolo-asha-rules-v0.1',
      originalTranscript: input.transcript,
      languageCode: input.languageCode,
      record,
      notices,
    };
  }
}
