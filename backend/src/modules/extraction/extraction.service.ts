import { AppError } from '../../lib/errors';
import { formatZodIssues } from '../../middleware/validate';
import { LlmNotConfiguredError } from './llm.providers';
import type { LlmProvider } from './llm.types';
import { EXTRACTION_SYSTEM_PROMPT, buildExtractionUserPrompt } from './extraction.prompt';
import { EXTRACTION_JSON_SCHEMA, ExtractionOutput, SCALAR_FIELDS, type ExtractionRequest } from './extraction.schema';

export const CONFIRMATION_NOTE =
  'AI-extracted values are suggestions only. Every value must be reviewed and confirmed by the health worker before it is saved. Missing values are never guessed.';

/** Strip a single surrounding ```json fence if present (formatting only, no content repair). */
function unwrapFence(text: string): string {
  const t = text.trim();
  const m = t.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1] : t;
}

/** Negation cues in English, Hindi (Devanagari + romanised) and Telugu (script + romanised). */
export const NEGATION = /(\bno\b|\bnot\b|\bdenies\b|\bwithout\b|नहीं|नही|\bnahi\b|\bnahin\b|లేదు|లేవు|\bledu\b|\blevu\b)/i;

/** Fields that feed the clinical safety engine. */
const GUARDED_NUMBER_FIELDS = ['bpSystolic', 'bpDiastolic', 'weightKg', 'temperatureC', 'hemoglobin', 'gestationalWeeks'] as const;

/** All numbers written with digits in a text (ASCII, Devanagari or Telugu digits). */
export function numbersIn(text: string): number[] {
  const ascii = text.replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 0x0966)).replace(/[౦-౯]/g, (d) => String(d.charCodeAt(0) - 0x0c66));
  return (ascii.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

export class ExtractionService {
  constructor(private readonly llm: LlmProvider) {}

  get configured() {
    return this.llm.configured;
  }

  async extract(req: ExtractionRequest) {
    if (!this.llm.configured) throw new LlmNotConfiguredError();
    const raw = await this.llm.complete({
      system: EXTRACTION_SYSTEM_PROMPT,
      user: buildExtractionUserPrompt(req),
      jsonSchema: { name: 'asha_visit_extraction', schema: EXTRACTION_JSON_SCHEMA },
    });

    let json: unknown;
    try {
      json = JSON.parse(unwrapFence(raw));
    } catch {
      throw new AppError(502, 'EXTRACTION_INVALID_OUTPUT', 'LLM output was not valid JSON; nothing was extracted. Please enter values manually.');
    }
    const parsed = ExtractionOutput.safeParse(json);
    if (!parsed.success) {
      throw new AppError(502, 'EXTRACTION_INVALID_OUTPUT', 'LLM output did not match the extraction schema; nothing was extracted.', formatZodIssues(parsed.error));
    }

    // Flag (never silently fix) evidence that is not a verbatim span of the transcript.
    const warnings: { field: string; code: string; message: string }[] = [];
    const check = (field: string, evidence: string | null) => {
      if (evidence && !req.transcript.includes(evidence)) {
        warnings.push({ field, code: 'EVIDENCE_NOT_IN_TRANSCRIPT', message: 'Evidence is not a verbatim span of the transcript; verify carefully.' });
      }
    };
    // Deterministic number guard: a clinical number is accepted only if those digits appear in the
    // quoted evidence. Prevents a model from "reading" misspelled number words into a wrong value
    // (observed: a backup model turned "నూటా యాభాయి బయవంద" into BP 108/70 instead of 150/100).
    for (const f of GUARDED_NUMBER_FIELDS) {
      const field = parsed.data[f] as { status: string; value: unknown; confidence: number; evidence: string | null };
      if (field.status !== 'mentioned' || typeof field.value !== 'number') continue;
      if (!numbersIn(field.evidence ?? '').includes(field.value)) {
        warnings.push({ field: f, code: 'NUMBER_NOT_IN_EVIDENCE', message: `The number ${field.value} was not said as digits in "${field.evidence ?? ''}". Please measure or enter it.` });
        parsed.data[f] = { ...field, status: 'unclear', value: null, confidence: 0 } as never;
      }
    }
    // Deterministic negation guard: a symptom whose own evidence denies it ("no fever", "ज्वर नहीं",
    // "జ్వరం లేదు") is removed from the list and reported as a warning — never silently dropped.
    parsed.data.symptoms = parsed.data.symptoms.filter((s) => {
      // TB_MISSED_DOSES is itself a negative statement ("not taking medicines"), so it is exempt.
      if (s.code !== 'TB_MISSED_DOSES' && s.evidence && NEGATION.test(s.evidence)) {
        warnings.push({ field: `symptoms.${s.code}`, code: 'SYMPTOM_NEGATED_IN_EVIDENCE', message: `"${s.evidence}" sounds like the symptom is absent, so it was not added. Please check with the patient.` });
        return false;
      }
      return true;
    });
    for (const f of SCALAR_FIELDS) check(f, parsed.data[f].evidence);
    parsed.data.symptoms.forEach((s, i) => check(`symptoms[${i}]`, s.evidence));
    parsed.data.medications.forEach((m, i) => check(`medications[${i}]`, m.evidence));
    parsed.data.referralObservations.forEach((o, i) => check(`referralObservations[${i}]`, o.evidence));

    return {
      transcript: req.transcript,
      languageCode: req.languageCode,
      provider: this.llm.name,
      model: this.llm.model,
      extraction: parsed.data,
      warnings,
      requiresConfirmation: true as const,
      note: CONFIRMATION_NOTE,
    };
  }
}
