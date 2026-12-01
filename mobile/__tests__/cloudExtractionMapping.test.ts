import { mapBackendExtraction } from '@/features/extraction/CloudLlmExtractionProvider';

const nm = { status: 'not_mentioned', value: null, confidence: 0, evidence: null };
const backend = {
  patientName: { status: 'mentioned', value: 'Radha (fictional)', confidence: 0.9, evidence: 'Radha' },
  pregnancyMonth: { status: 'mentioned', value: 7, confidence: 0.8, evidence: 'saatva mahina' },
  gestationalWeeks: nm, bpSystolic: { status: 'mentioned', value: 150, confidence: 0.9, evidence: '150/100' },
  bpDiastolic: { status: 'mentioned', value: 100, confidence: 0.9, evidence: '150/100' }, weightKg: nm,
  temperatureC: nm, hemoglobin: { status: 'unclear', value: null, confidence: 0.3, evidence: 'Hb kam hai' },
  visitDate: nm, nextFollowUpDate: nm,
  symptoms: [{ code: 'HEADACHE', label: 'Headache', evidence: 'sar dard', confidence: 0.85 }, { code: 'VOMITING', label: 'Vomiting', evidence: 'ulti', confidence: 0.7 }],
  medications: [{ name: 'IFA', dose: '1 tablet', evidence: 'IFA', confidence: 0.8 }],
  referralObservations: [{ observation: 'Asked to visit PHC', evidence: 'PHC jana', confidence: 0.7 }],
};

describe('cloud extraction response mapping (backend contract → app schema)', () => {
  it('maps fields, symptom codes, medications and observations', () => {
    const r = mapBackendExtraction(backend);
    expect(r.bpSystolic.value).toBe(150);
    expect(r.hemoglobin).toMatchObject({ status: 'unclear', value: null });
    expect(r.symptoms.map((s) => s.code)).toEqual(['SEVERE_HEADACHE', 'VOMITING']);
    expect(r.medications[0].name).toBe('IFA 1 tablet');
    expect(r.referralObservations[0].text).toBe('Asked to visit PHC');
  });

  it('forces not_mentioned fields to null even if the server sent a value', () => {
    const r = mapBackendExtraction({ ...backend, weightKg: { status: 'not_mentioned', value: 60, confidence: 0, evidence: null } });
    expect(r.weightKg.value).toBeNull();
  });

  it('rejects malformed responses instead of guessing', () => {
    expect(() => mapBackendExtraction({ ...backend, bpSystolic: { status: 'mentioned', value: 'high', confidence: 2, evidence: null } })).toThrow();
  });
});

import { warningToNotice } from '@/features/extraction/CloudLlmExtractionProvider';
describe('server warnings → notices', () => {
  it('maps a negated symptom to the same translatable notice as the local extractor', () => {
    expect(warningToNotice({ field: 'symptoms.FEVER', code: 'SYMPTOM_NEGATED_IN_EVIDENCE', message: '"జ్వరం లేదు" sounds like the symptom is absent' }))
      .toBe('extraction.negatedSymptom|FEVER|జ్వరం లేదు');
  });
});

describe('deterministic cough duration upgrade', () => {
  it('adds COUGH_2_WEEKS when the model returns plain COUGH with "3 weeks" in Telugu', () => {
    const r = mapBackendExtraction({ ...backend, symptoms: [{ code: 'COUGH', label: 'Cough', evidence: 'దగ్గు 3 వారాలుగా ఉంది', confidence: 0.9 }] });
    expect(r.symptoms.map((s) => s.code)).toEqual(['COUGH', 'COUGH_2_WEEKS']);
  });
  it('does not upgrade a short cough', () => {
    const r = mapBackendExtraction({ ...backend, symptoms: [{ code: 'COUGH', label: 'Cough', evidence: 'cough for 4 days', confidence: 0.9 }] });
    expect(r.symptoms.map((s) => s.code)).toEqual(['COUGH']);
  });
});
