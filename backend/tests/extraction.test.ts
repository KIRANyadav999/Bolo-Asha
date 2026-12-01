import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { ExtractionService } from '../src/modules/extraction/extraction.service';
import { AnthropicLlmProvider, OpenAICompatibleLlmProvider } from '../src/modules/extraction/llm.providers';
import type { LlmProvider } from '../src/modules/extraction/llm.types';
import { IDS, bearer, makeApp } from './helpers';

const TRANSCRIPT = 'Radha ka BP 150/100 hai, weight 58 kg. Sar dard aur dhundhla dikh raha hai.';
const nm = { status: 'not_mentioned', value: null, confidence: 0, evidence: null };
const VALID = {
  patientName: { status: 'mentioned', value: 'Radha', confidence: 0.9, evidence: 'Radha' },
  pregnancyMonth: nm,
  gestationalWeeks: nm,
  bpSystolic: { status: 'mentioned', value: 150, confidence: 0.95, evidence: 'BP 150/100' },
  bpDiastolic: { status: 'mentioned', value: 100, confidence: 0.95, evidence: 'BP 150/100' },
  weightKg: { status: 'mentioned', value: 58, confidence: 0.9, evidence: 'weight 58 kg' },
  temperatureC: nm,
  hemoglobin: nm,
  visitDate: nm,
  nextFollowUpDate: nm,
  symptoms: [
    { code: 'HEADACHE', label: 'Headache', evidence: 'Sar dard', confidence: 0.85 },
    { code: 'BLURRED_VISION', label: 'Blurred vision', evidence: 'dhundhla dikh raha hai', confidence: 0.8 },
  ],
  medications: [],
  referralObservations: [],
};

const stubLlm = (text: string): LlmProvider => ({ name: 'stub', model: 'stub-model', configured: true, complete: vi.fn(async () => text) });
const appWith = (text: string) => makeApp({ extraction: new ExtractionService(stubLlm(text)) });
const post = (app: any, body: object) => request(app).post('/api/v1/extraction/structured').set(bearer(IDS.asha1)).send(body);

describe('POST /extraction/structured', () => {
  it('returns 503 LLM_PROVIDER_NOT_CONFIGURED when no LLM is configured', async () => {
    const res = await post(makeApp(), { transcript: TRANSCRIPT, languageCode: 'hi-IN' });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('LLM_PROVIDER_NOT_CONFIGURED');
  });

  it('validates the request body', async () => {
    const res = await post(appWith(JSON.stringify(VALID)), { transcript: '', languageCode: 'zz' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('returns validated extraction, echoes the transcript and requires confirmation', async () => {
    const res = await post(appWith(JSON.stringify(VALID)), { transcript: TRANSCRIPT, languageCode: 'hi-IN', visitDate: '2026-12-01' });
    expect(res.status).toBe(200);
    expect(res.body.transcript).toBe(TRANSCRIPT);
    expect(res.body.provider).toBe('stub');
    expect(res.body.model).toBe('stub-model');
    expect(res.body.requiresConfirmation).toBe(true);
    expect(res.body.note).toMatch(/confirmed/);
    expect(res.body.extraction.bpSystolic).toEqual(VALID.bpSystolic);
    expect(res.body.extraction.symptoms).toHaveLength(2);
    expect(res.body.warnings).toEqual([]);
  });

  it('accepts JSON wrapped in a markdown fence', async () => {
    const res = await post(appWith('```json\n' + JSON.stringify(VALID) + '\n```'), { transcript: TRANSCRIPT, languageCode: 'hi-IN' });
    expect(res.status).toBe(200);
  });

  it('returns 502 EXTRACTION_INVALID_OUTPUT for non-JSON output', async () => {
    const res = await post(appWith('Sure! BP is 150/100.'), { transcript: TRANSCRIPT, languageCode: 'hi-IN' });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('EXTRACTION_INVALID_OUTPUT');
  });

  it('returns 502 when JSON violates the schema (no repair)', async () => {
    const bad = { ...VALID, bpSystolic: { status: 'mentioned', value: '150', confidence: 2, evidence: 'BP' } };
    const res = await post(appWith(JSON.stringify(bad)), { transcript: TRANSCRIPT, languageCode: 'hi-IN' });
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('EXTRACTION_INVALID_OUTPUT');
    expect(res.body.error.details.length).toBeGreaterThan(0);
  });

  it('rejects "mentioned" values without evidence and extra keys', async () => {
    const bad = { ...VALID, weightKg: { status: 'mentioned', value: 58, confidence: 0.9, evidence: null }, riskLevel: 'HIGH' };
    const res = await post(appWith(JSON.stringify(bad)), { transcript: TRANSCRIPT, languageCode: 'hi-IN' });
    expect(res.status).toBe(502);
  });

  it('flags evidence that is not a verbatim span of the transcript', async () => {
    const out = { ...VALID, hemoglobin: { status: 'mentioned', value: 9, confidence: 0.6, evidence: 'Hb 9' } };
    const res = await post(appWith(JSON.stringify(out)), { transcript: TRANSCRIPT, languageCode: 'hi-IN' });
    expect(res.status).toBe(200);
    expect(res.body.warnings).toEqual([expect.objectContaining({ field: 'hemoglobin', code: 'EVIDENCE_NOT_IN_TRANSCRIPT' })]);
  });
});

describe('LLM providers (HTTP shape)', () => {
  it('Anthropic: POST /v1/messages with x-api-key and anthropic-version', async () => {
    const fetchMock = vi.fn(async (_u: any, _i: any) => new Response(JSON.stringify({ content: [{ type: 'text', text: '{"a":1}' }] }), { status: 200 }));
    const p = new AnthropicLlmProvider({ apiKey: 'k', model: 'm', timeoutMs: 1000 }, fetchMock as any);
    expect(await p.complete({ system: 's', user: 'u' })).toBe('{"a":1}');
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(init.headers['x-api-key']).toBe('k');
    expect(init.headers['anthropic-version']).toBe('2023-06-01');
    expect(JSON.parse(init.body)).toMatchObject({ model: 'm', system: 's', messages: [{ role: 'user', content: 'u' }] });
  });

  it('OpenAI-compatible: POST /chat/completions with bearer auth', async () => {
    const fetchMock = vi.fn(async (_u: any, _i: any) => new Response(JSON.stringify({ choices: [{ message: { content: '{}' } }] }), { status: 200 }));
    const p = new OpenAICompatibleLlmProvider({ apiKey: 'k', model: 'm', baseUrl: 'http://llm.example/v1/', timeoutMs: 1000 }, fetchMock as any);
    expect(await p.complete({ system: 's', user: 'u' })).toBe('{}');
    expect(fetchMock.mock.calls[0][0]).toBe('http://llm.example/v1/chat/completions');
    expect(fetchMock.mock.calls[0][1].headers.authorization).toBe('Bearer k');
  });
});

describe('negation guard + Sarvam provider', () => {
  it('removes a symptom whose own evidence denies it and reports a warning (Telugu)', async () => {
    const transcript = 'BP 150/100. తలనొప్పి ఉంది. జ్వరం లేదు.';
    const out = {
      ...VALID,
      patientName: nm,
      weightKg: nm,
      symptoms: [
        { code: 'HEADACHE', label: 'Headache', evidence: 'తలనొప్పి ఉంది', confidence: 0.9 },
        { code: 'FEVER', label: 'Fever', evidence: 'జ్వరం లేదు', confidence: 0.9 },
      ],
    };
    const res = await post(appWith(JSON.stringify(out)), { transcript, languageCode: 'te-IN' });
    expect(res.status).toBe(200);
    expect(res.body.extraction.symptoms.map((s: any) => s.code)).toEqual(['HEADACHE']);
    expect(res.body.warnings).toContainEqual(expect.objectContaining({ field: 'symptoms.FEVER', code: 'SYMPTOM_NEGATED_IN_EVIDENCE' }));
  });

  it('passes the JSON schema to the provider (structured output)', async () => {
    const llm = stubLlm(JSON.stringify(VALID));
    await post(makeApp({ extraction: new ExtractionService(llm) }), { transcript: TRANSCRIPT, languageCode: 'hi-IN' });
    const req = (llm.complete as any).mock.calls[0][0];
    expect(req.jsonSchema.name).toBe('asha_visit_extraction');
    expect(req.jsonSchema.schema.required).toContain('bpSystolic');
  });

  it('SarvamLlmProvider calls chat.completionsV2 with sarvam-105b, json_schema and reasoning off', async () => {
    const { SarvamLlmProvider } = await import('../src/modules/extraction/sarvam.llm.provider');
    const completionsV2 = vi.fn(async () => ({ choices: [{ message: { content: '{"ok":true}' } }] }));
    const fake = { chat: { completionsV2, completions: vi.fn() } } as any;
    const p = new SarvamLlmProvider({ apiKey: 'test', model: 'sarvam-105b', timeoutMs: 30000 }, fake);
    const text = await p.complete({ system: 's', user: 'u', jsonSchema: { name: 'x', schema: { type: 'object' } } });
    expect(text).toBe('{"ok":true}');
    const [body] = completionsV2.mock.calls[0] as any[];
    expect(body).toMatchObject({ model: 'sarvam-105b', reasoning_effort: null, response_format: { type: 'json_schema' } });
  });
});

describe('number guard + Groq fallback', () => {
  it('downgrades a number that is not written as digits in its evidence (no guessed BP)', async () => {
    const transcript = 'బిపి నూటా యాభాయి బయవంద';
    const out = { ...VALID, patientName: nm, weightKg: nm, symptoms: [],
      bpSystolic: { status: 'mentioned', value: 108, confidence: 0.9, evidence: 'బిపి నూటా యాభాయి బయవంద' },
      bpDiastolic: { status: 'mentioned', value: 70, confidence: 0.9, evidence: 'బిపి నూటా యాభాయి బయవంద' } };
    const res = await post(appWith(JSON.stringify(out)), { transcript, languageCode: 'te-IN' });
    expect(res.status).toBe(200);
    expect(res.body.extraction.bpSystolic).toMatchObject({ status: 'unclear', value: null });
    expect(res.body.warnings.filter((w: any) => w.code === 'NUMBER_NOT_IN_EVIDENCE')).toHaveLength(2);
  });

  it('accepts digits in Telugu/Devanagari script', async () => {
    const { numbersIn } = await import('../src/modules/extraction/extraction.service');
    expect(numbersIn('బీపీ ౧౫౦/౧౦౦ और वजन ५८.५')).toEqual([150, 100, 58.5]);
  });

  it('FallbackLlmProvider uses the backup only when the primary fails server-side', async () => {
    const { FallbackLlmProvider } = await import('../src/modules/extraction/llm.providers');
    const { AppError } = await import('../src/lib/errors');
    const backup = { name: 'groq', model: 'g', configured: true, complete: vi.fn(async () => 'backup') };
    const down = { name: 'sarvam', model: 's', configured: true, complete: vi.fn(async () => { throw new AppError(504, 'LLM_PROVIDER_TIMEOUT', 'x'); }) };
    const p = new FallbackLlmProvider(down, backup);
    expect(await p.complete({ system: '', user: '' })).toBe('backup');
    expect(p.name).toBe('groq');
    const bad = { ...down, complete: vi.fn(async () => { throw new AppError(400, 'BAD', 'x'); }) };
    await expect(new FallbackLlmProvider(bad, backup).complete({ system: '', user: '' })).rejects.toThrow();
  });

  it('Groq provider sends json_schema response_format and bearer auth', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: '{}' } }] }), { status: 200 })) as any;
    const p = new OpenAICompatibleLlmProvider({ name: 'groq', apiKey: 'k', model: 'openai/gpt-oss-120b', baseUrl: 'https://api.groq.com/openai/v1', timeoutMs: 1000, structuredOutput: true, extraBody: { reasoning_effort: 'low' } }, fetchImpl);
    await p.complete({ system: 's', user: 'u', jsonSchema: { name: 'n', schema: { type: 'object' } } });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');
    const body = JSON.parse(init.body);
    expect(body.response_format.type).toBe('json_schema');
    expect(body.reasoning_effort).toBe('low');
  });
});

describe('missed doses exception', () => {
  it('keeps TB_MISSED_DOSES even though its evidence contains a negation', async () => {
    const transcript = 'దగ్గు 3 వారాలుగా ఉంది. మందులు వేసుకోవడం లేదు.';
    const out = { ...VALID, patientName: nm, bpSystolic: nm, bpDiastolic: nm, weightKg: nm,
      symptoms: [{ code: 'TB_MISSED_DOSES', label: 'Missed TB doses', evidence: 'మందులు వేసుకోవడం లేదు', confidence: 0.9 }] };
    const res = await post(appWith(JSON.stringify(out)), { transcript, languageCode: 'te-IN' });
    expect(res.body.extraction.symptoms.map((s: any) => s.code)).toEqual(['TB_MISSED_DOSES']);
  });
});
