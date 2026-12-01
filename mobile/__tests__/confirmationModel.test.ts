import { applyExtraction, countUnconfirmed, draftSymptoms, draftVitals, editValue, emptyDraft, toggleConfirm, toggleSymptom } from '@/features/visits/confirmationModel';
import { extractLocally } from '@/features/extraction/LocalRuleExtractionProvider';
import type { ExtractionResult } from '@/features/extraction/types';
import { ClinicalSafetyEngine } from '@/features/safety/ClinicalSafetyEngine';

const result = (text: string, provider: ExtractionResult['provider'] = 'local_rules'): ExtractionResult => ({
  provider, model: null, originalTranscript: text, languageCode: 'en-IN', notices: [], record: extractLocally(text, '2026-12-01').record,
});

describe('confirmation model (fictional transcript)', () => {
  const text = 'BP 150/100. Weight 58 kg. She has headache. Follow up after 7 days.';

  it('fills drafts from extraction as unconfirmed voice values with provenance', () => {
    const d = applyExtraction(emptyDraft('PREGNANT'), result(text), 'PREGNANT');
    expect(d.vitals.BP_SYSTOLIC).toMatchObject({ text: '150', source: 'VOICE_LOCAL', confirmed: false, status: 'mentioned' });
    expect(d.vitals.HEMOGLOBIN_G_DL).toMatchObject({ text: '', status: 'not_mentioned' });
    expect(d.symptoms.SEVERE_HEADACHE.confirmed).toBe(false);
    expect(d.followUp.text).toBe('2026-12-08');
    expect(countUnconfirmed(d)).toBe(5); // sys, dia, weight, headache, follow-up
  });

  it('cloud results are tagged VOICE_CLOUD', () => {
    const d = applyExtraction(emptyDraft('PREGNANT'), result(text, 'cloud_llm'), 'PREGNANT');
    expect(d.vitals.WEIGHT_KG?.source).toBe('VOICE_CLOUD');
  });

  it('never overwrites a value the worker typed', () => {
    let d = emptyDraft('PREGNANT');
    d = { ...d, vitals: { ...d.vitals, BP_SYSTOLIC: editValue(d.vitals.BP_SYSTOLIC!, '142') } };
    d = applyExtraction(d, result(text), 'PREGNANT');
    expect(d.vitals.BP_SYSTOLIC).toMatchObject({ text: '142', source: 'MANUAL', confirmed: true });
  });

  it('keeps heard values even for vitals not listed for the category', () => {
    const d = applyExtraction(emptyDraft('TB'), result('BP 130/85, weight 50 kg'), 'TB');
    expect(d.vitals.BP_SYSTOLIC?.text).toBe('130');
  });

  it('confirming and symptom toggling', () => {
    let d = applyExtraction(emptyDraft('PREGNANT'), result(text), 'PREGNANT');
    d = { ...d, vitals: { ...d.vitals, BP_SYSTOLIC: toggleConfirm(d.vitals.BP_SYSTOLIC!) } };
    expect(d.vitals.BP_SYSTOLIC?.confirmed).toBe(true);
    d = toggleSymptom(d, 'SEVERE_HEADACHE'); // confirm suggestion
    expect(d.symptoms.SEVERE_HEADACHE.confirmed).toBe(true);
    d = toggleSymptom(d, 'SEVERE_HEADACHE'); // remove
    expect(d.symptoms.SEVERE_HEADACHE).toBeUndefined();
    d = toggleSymptom(d, 'FEVER'); // manual tick
    expect(d.symptoms.FEVER).toMatchObject({ source: 'MANUAL', confirmed: true });
  });

  it('reports non-numeric entries instead of silently dropping them', () => {
    let d = emptyDraft('GENERAL');
    d = { ...d, vitals: { ...d.vitals, WEIGHT_KG: editValue(d.vitals.WEIGHT_KG!, 'abc') } };
    expect(draftVitals(d).errors.WEIGHT_KG).toBe('errors.numberRequired');
  });

  it('end-to-end: unconfirmed voice BP still produces the referral alert, flagged for verification', () => {
    const d = applyExtraction(emptyDraft('PREGNANT'), result(text), 'PREGNANT');
    const r = new ClinicalSafetyEngine().evaluate({ category: 'PREGNANT', vitals: draftVitals(d).vitals, symptoms: draftSymptoms(d) });
    const a = r.alerts.find((x) => x.ruleId === 'ANC-BP-HIGH-WITH-SYMPTOM')!;
    expect(a.severity).toBe('URGENT');
    expect(a.unverifiedTriggers.length).toBeGreaterThan(0);
  });
});

import { buildAutoSaveInput } from '@/features/visits/confirmationModel';
import { VisitSaveSchema } from '@/domain/schemas';
describe('auto-save input from voice', () => {
  it('produces a valid, unconfirmed visit record from the extraction', () => {
    const d = applyExtraction(emptyDraft('PREGNANT'), result('BP 150/100. Weight 58 kg. She has headache. Follow up after 7 days.'), 'PREGNANT');
    const input = buildAutoSaveInput({ visitId: '7d4f1f5e-1a2b-4c3d-8e9f-0a1b2c3d4e5f', patientId: '7d4f1f5e-1a2b-4c3d-8e9f-0a1b2c3d4e60', visitDate: '2026-12-01', visitType: 'ANC', transcript: 'x', language: 'en-IN', draft: d });
    expect(VisitSaveSchema.safeParse(input).success).toBe(true);
    expect(input.vitals.map((v) => [v.type, v.value, v.confirmed])).toEqual([['BP_SYSTOLIC', 150, false], ['BP_DIASTOLIC', 100, false], ['WEIGHT_KG', 58, false]]);
    expect(input.symptoms[0]).toMatchObject({ code: 'SEVERE_HEADACHE', confirmed: false, source: 'VOICE_LOCAL' });
    expect(input.nextFollowUpDate).toBe('2026-12-08');
  });
});
