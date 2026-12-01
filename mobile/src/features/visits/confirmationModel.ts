/**
 * Pure state model for the "Check and confirm" screen (no React). Converts an extraction result
 * into editable drafts with provenance, and drafts into a validated VisitSaveInput.
 *
 * Provenance rules:
 *  - Value suggested by extraction → source VOICE_CLOUD / VOICE_LOCAL, confirmed = false
 *  - Worker taps ✓ → confirmed = true (source unchanged)
 *  - Worker types/edits a value → source MANUAL, confirmed = true
 */
import type { FieldSource, PatientCategory, VitalType } from '@/domain/types';
import type { VisitSaveInput } from '@/domain/schemas';
import type { ExtractedField, ExtractionResult, FieldStatus } from '@/features/extraction/types';

export interface ValueDraft {
  text: string;
  source: FieldSource;
  confirmed: boolean;
  confidence: number | null;
  status: FieldStatus | 'manual';
  evidence: string | null;
}

export interface SymptomDraft {
  code: string;
  label: string | null;
  source: FieldSource;
  confirmed: boolean;
  confidence: number | null;
  evidence: string | null;
}

export interface ConfirmationDraft {
  vitals: Partial<Record<VitalType, ValueDraft>>;
  symptoms: Record<string, SymptomDraft>;
  followUp: ValueDraft;
  pregnancyMonth: ExtractedField<number> | null;
  patientNameHeard: ExtractedField<string> | null;
  medications: string[];
  referralObservations: string[];
}

export const VITALS_BY_CATEGORY: Record<PatientCategory, VitalType[]> = {
  PREGNANT: ['BP_SYSTOLIC', 'BP_DIASTOLIC', 'WEIGHT_KG', 'HEMOGLOBIN_G_DL', 'TEMPERATURE_C', 'GESTATION_WEEKS'],
  NEWBORN: ['TEMPERATURE_C', 'WEIGHT_KG', 'RESP_RATE_BPM'],
  CHILD: ['WEIGHT_KG', 'TEMPERATURE_C', 'MUAC_CM'],
  TB: ['WEIGHT_KG', 'TEMPERATURE_C'],
  GENERAL: ['BP_SYSTOLIC', 'BP_DIASTOLIC', 'WEIGHT_KG', 'TEMPERATURE_C'],
};

const EXTRACTED_TO_VITAL: Array<[keyof ExtractionResult['record'], VitalType]> = [
  ['bpSystolic', 'BP_SYSTOLIC'],
  ['bpDiastolic', 'BP_DIASTOLIC'],
  ['weightKg', 'WEIGHT_KG'],
  ['temperatureC', 'TEMPERATURE_C'],
  ['hemoglobin', 'HEMOGLOBIN_G_DL'],
  ['gestationalWeeks', 'GESTATION_WEEKS'],
];

export const emptyValue = (): ValueDraft => ({ text: '', source: 'MANUAL', confirmed: false, confidence: null, status: 'manual', evidence: null });

export function emptyDraft(category: PatientCategory): ConfirmationDraft {
  const vitals: ConfirmationDraft['vitals'] = {};
  for (const v of VITALS_BY_CATEGORY[category]) vitals[v] = emptyValue();
  return { vitals, symptoms: {}, followUp: emptyValue(), pregnancyMonth: null, patientNameHeard: null, medications: [], referralObservations: [] };
}

function fromField(f: ExtractedField<number | string>, source: FieldSource): ValueDraft {
  return {
    text: f.status === 'mentioned' && f.value !== null ? String(f.value) : '',
    source,
    confirmed: false,
    confidence: f.confidence,
    status: f.status,
    evidence: f.evidence,
  };
}

/** Merges an extraction into the draft. Values the worker already typed are never overwritten. */
export function applyExtraction(draft: ConfirmationDraft, result: ExtractionResult, category: PatientCategory): ConfirmationDraft {
  const source: FieldSource = result.provider === 'cloud_llm' ? 'VOICE_CLOUD' : 'VOICE_LOCAL';
  const next: ConfirmationDraft = { ...draft, vitals: { ...draft.vitals }, symptoms: { ...draft.symptoms } };
  for (const [key, vital] of EXTRACTED_TO_VITAL) {
    const f = result.record[key] as ExtractedField<number>;
    const existing = next.vitals[vital];
    const workerTyped = existing && existing.source === 'MANUAL' && existing.text !== '';
    if (workerTyped) continue;
    // Show extracted values even for vitals not usually recorded for this category — never drop a heard value.
    if (VITALS_BY_CATEGORY[category].includes(vital) || f.status === 'mentioned') next.vitals[vital] = fromField(f, source);
  }
  for (const s of result.record.symptoms) {
    if (next.symptoms[s.code]) continue;
    next.symptoms[s.code] = { code: s.code, label: s.label, source, confirmed: false, confidence: s.confidence, evidence: s.evidence };
  }
  if (!(next.followUp.source === 'MANUAL' && next.followUp.text)) next.followUp = fromField(result.record.nextFollowUpDate, source);
  next.pregnancyMonth = result.record.pregnancyMonth;
  next.patientNameHeard = result.record.patientName;
  next.medications = result.record.medications.map((m) => m.name);
  next.referralObservations = result.record.referralObservations.map((r) => r.text);
  return next;
}

export function editValue(d: ValueDraft, text: string): ValueDraft {
  return { ...d, text, source: 'MANUAL', confirmed: text.trim() !== '', status: 'manual' };
}

export function toggleConfirm(d: ValueDraft): ValueDraft {
  return { ...d, confirmed: !d.confirmed };
}

export function toggleSymptom(draft: ConfirmationDraft, code: string): ConfirmationDraft {
  const symptoms = { ...draft.symptoms };
  const s = symptoms[code];
  if (!s) symptoms[code] = { code, label: null, source: 'MANUAL', confirmed: true, confidence: null, evidence: null };
  else if (!s.confirmed) symptoms[code] = { ...s, confirmed: true }; // first tap on a suggestion = confirm it
  else delete symptoms[code]; // tap on confirmed = remove
  return { ...draft, symptoms };
}

export function countUnconfirmed(draft: ConfirmationDraft): number {
  const v = Object.values(draft.vitals).filter((x) => x && x.text.trim() !== '' && !x.confirmed).length;
  const s = Object.values(draft.symptoms).filter((x) => !x.confirmed).length;
  const f = draft.followUp.text.trim() !== '' && !draft.followUp.confirmed ? 1 : 0;
  return v + s + f;
}

export function parseNumber(text: string): number | null {
  const n = Number(text.replace(',', '.').trim());
  return text.trim() === '' || Number.isNaN(n) ? null : n;
}

export type VitalErrors = Partial<Record<VitalType, 'errors.numberRequired'>>;

export function draftVitals(draft: ConfirmationDraft): { vitals: VisitSaveInput['vitals']; errors: VitalErrors } {
  const vitals: VisitSaveInput['vitals'] = [];
  const errors: VitalErrors = {};
  for (const [type, d] of Object.entries(draft.vitals) as [VitalType, ValueDraft][]) {
    if (!d || d.text.trim() === '') continue;
    const n = parseNumber(d.text);
    if (n === null) {
      errors[type] = 'errors.numberRequired';
      continue;
    }
    vitals.push({ type, value: n, source: d.source, confirmed: d.confirmed, confidence: d.confidence });
  }
  return { vitals, errors };
}

export function draftSymptoms(draft: ConfirmationDraft): VisitSaveInput['symptoms'] {
  return Object.values(draft.symptoms).map((s) => ({ code: s.code, source: s.source, confirmed: s.confirmed, confidence: s.confidence, evidence: s.evidence }));
}

/**
 * Builds the save input for the automatic voice flow (record → text → filled form → saved).
 * Values from voice stay UNCONFIRMED (confirmed=false) so the saved visit and its alerts show
 * "re-check" prompts; the worker reviews them on the saved-visit page and can edit.
 * Unparseable numbers and invalid dates are left out rather than guessed.
 */
export function buildAutoSaveInput(args: {
  visitId: string;
  patientId: string;
  visitDate: string;
  visitType: VisitSaveInput['visitType'];
  transcript: string;
  language: string | null;
  draft: ConfirmationDraft;
}): VisitSaveInput {
  const { vitals } = draftVitals(args.draft);
  const fu = args.draft.followUp.text.trim();
  const notes = args.draft.referralObservations.map((o) => `• ${o}`).join('\n');
  return {
    visitId: args.visitId,
    patientId: args.patientId,
    visitDate: args.visitDate,
    visitType: args.visitType,
    originalTranscript: args.transcript || null,
    editedTranscript: args.transcript || null,
    transcriptLanguage: args.language,
    transcriptConfirmed: false,
    notes: notes || null,
    vitals,
    symptoms: draftSymptoms(args.draft),
    nextFollowUpDate: /^\d{4}-\d{2}-\d{2}$/.test(fu) ? fu : null,
    followUpReason: null,
  };
}
