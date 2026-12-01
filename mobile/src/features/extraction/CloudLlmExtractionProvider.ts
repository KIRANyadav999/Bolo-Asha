/**
 * Cloud LLM extraction via the backend (/api/v1/extraction/structured). The backend owns the
 * LLM credentials and prompt, validates the model's JSON with Zod and never repairs bad output.
 * The app validates the response again before showing it, and every value still needs the
 * worker's confirmation. Urgency is decided only by the on-device ClinicalSafetyEngine.
 */
import { ApiError, apiRequest } from '@/core/api/apiClient';
import { appConfig } from '@/core/config/appConfig';
import { isOnline } from '@/core/network/network';
import { coughDurationDays } from './LocalRuleExtractionProvider';
import { ExtractedVisitSchema, type ExtractedVisit, type ExtractionProvider, type ExtractionResult } from './types';

/** Backend symptom vocabulary → app danger-sign vocabulary (unknown codes are kept as-is). */
const SYMPTOM_CODE_MAP: Record<string, string> = {
  HEADACHE: 'SEVERE_HEADACHE',
  ABDOMINAL_PAIN: 'SEVERE_ABDOMINAL_PAIN',
  COUGH_OVER_2_WEEKS: 'COUGH_2_WEEKS',
  POOR_FEEDING: 'NB_NOT_FEEDING',
  LETHARGY: 'NB_LETHARGIC',
  CHEST_INDRAWING: 'NB_CHEST_INDRAWING',
  FAST_BREATHING: 'NB_FAST_BREATHING',
  YELLOW_PALMS_SOLES: 'NB_YELLOW_PALMS_SOLES',
};

export class ExtractionUnavailableError extends Error {
  constructor(public readonly reason: 'not_configured' | 'offline' | 'error', message?: string) {
    super(message ?? reason);
  }
}

type Field = { status: string; value: unknown; confidence: number | null; evidence: string | null };
const field = (f: Field | undefined) =>
  f ? { status: f.status, value: f.status === 'not_mentioned' ? null : f.value ?? null, confidence: f.confidence ?? null, evidence: f.evidence ?? null }
    : { status: 'not_mentioned', value: null, confidence: null, evidence: null };

export function mapBackendExtraction(e: any): ExtractedVisit {
  const mapped = {
    patientName: field(e.patientName),
    pregnancyMonth: field(e.pregnancyMonth),
    gestationalWeeks: field(e.gestationalWeeks),
    bpSystolic: field(e.bpSystolic),
    bpDiastolic: field(e.bpDiastolic),
    weightKg: field(e.weightKg),
    temperatureC: field(e.temperatureC),
    hemoglobin: field(e.hemoglobin),
    symptoms: (e.symptoms ?? []).map((s: any) => ({
      code: SYMPTOM_CODE_MAP[s.code] ?? s.code,
      label: s.label ?? null,
      confidence: s.confidence ?? null,
      evidence: s.evidence ?? null,
    })),
    medications: (e.medications ?? []).map((m: any) => ({ name: [m.name, m.dose].filter(Boolean).join(' '), evidence: m.evidence ?? null })),
    visitDate: field(e.visitDate),
    nextFollowUpDate: field(e.nextFollowUpDate),
    referralObservations: (e.referralObservations ?? []).map((r: any) => ({ text: r.observation ?? r.text ?? '', evidence: r.evidence ?? null })),
  };
  // Deterministic: a cough with a stated duration of ≥ 14 days is "cough ≥ 2 weeks" (TB referral rule),
  // whatever code the model chose.
  const cough = mapped.symptoms.find((x: any) => x.code === 'COUGH' && x.evidence);
  const days = cough ? coughDurationDays(cough.evidence) : null;
  if (days !== null && days >= 14 && !mapped.symptoms.some((x: any) => x.code === 'COUGH_2_WEEKS')) {
    mapped.symptoms.push({ code: 'COUGH_2_WEEKS', label: null, confidence: cough.confidence, evidence: cough.evidence });
  }
  return ExtractedVisitSchema.parse(mapped);
}

/** Server warnings → translatable notice keys ("key|arg1|arg2"), same format as the local extractor. */
export function warningToNotice(w: { field: string; code: string; message: string }): string {
  if (w.code === 'SYMPTOM_NEGATED_IN_EVIDENCE') {
    const code = w.field.replace('symptoms.', '');
    const evidence = w.message.match(/"([^"]*)"/)?.[1] ?? '';
    return `extraction.negatedSymptom|${SYMPTOM_CODE_MAP[code] ?? code}|${evidence}`;
  }
  if (w.code === 'EVIDENCE_NOT_IN_TRANSCRIPT') return `extraction.evidenceNotVerbatim|${w.field}`;
  if (w.code === 'NUMBER_NOT_IN_EVIDENCE') return `extraction.numberNotHeard|${w.field}`;
  return `extraction.serverWarning|${w.field}|${w.message}`;
}

export class CloudLlmExtractionProvider implements ExtractionProvider {
  readonly id = 'cloud_llm' as const;

  async isAvailable() {
    return appConfig.apiBaseUrl !== null && (await isOnline());
  }

  async extract(input: { transcript: string; languageCode: string; today: string; category?: string }): Promise<ExtractionResult> {
    try {
      const res = await apiRequest<any>('/extraction/structured', {
        method: 'POST',
        body: {
          transcript: input.transcript,
          languageCode: input.languageCode,
          visitDate: input.today,
          patientContext: input.category ? { category: input.category } : undefined,
        },
        timeoutMs: 60_000,
      });
      return {
        provider: this.id,
        model: res.model ?? null,
        originalTranscript: input.transcript, // we keep our own copy, never the server's
        languageCode: input.languageCode,
        record: mapBackendExtraction(res.extraction),
        notices: ['extraction.cloudNotice', ...(res.warnings ?? []).map(warningToNotice)],
      };
    } catch (e) {
      if (e instanceof ApiError) {
        if (e.kind === 'NOT_CONFIGURED' || e.kind === 'PROVIDER_NOT_CONFIGURED') throw new ExtractionUnavailableError('not_configured');
        if (e.kind === 'NETWORK') throw new ExtractionUnavailableError('offline');
      }
      throw new ExtractionUnavailableError('error', e instanceof Error ? e.message : String(e));
    }
  }
}
