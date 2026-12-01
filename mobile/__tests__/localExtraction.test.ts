import { extractLocally, normaliseDigits } from '@/features/extraction/LocalRuleExtractionProvider';
import { ExtractedVisitSchema } from '@/features/extraction/types';

const TODAY = '2026-12-01';
const codes = (t: string) => extractLocally(t, TODAY).record.symptoms.map((s) => s.code);

describe('LocalRuleExtractionProvider (fictional transcripts)', () => {
  it('extracts BP, weight, month and symptoms from English', () => {
    const { record } = extractLocally(
      'Visited Sunita Devi today. She is in her 7th month of pregnancy. BP 150/100, weight 58 kg. She has headache since morning. Follow up after 7 days.',
      TODAY,
    );
    expect(record.bpSystolic).toMatchObject({ status: 'mentioned', value: 150 });
    expect(record.bpDiastolic).toMatchObject({ status: 'mentioned', value: 100 });
    expect(record.weightKg.value).toBe(58);
    expect(record.pregnancyMonth.value).toBe(7);
    expect(record.symptoms.map((s) => s.code)).toContain('SEVERE_HEADACHE');
    expect(record.visitDate.value).toBe(TODAY);
    expect(record.nextFollowUpDate.value).toBe('2026-12-08');
    expect(ExtractedVisitSchema.safeParse(record).success).toBe(true);
  });

  it('extracts from Hindi (Devanagari digits + "बटा")', () => {
    const { record } = extractLocally('आज लक्ष्मी जी से मिली। सातवाँ महीना है। बीपी १४२ बटा ९२ है। सिर दर्द और सूजन है। वजन ६० किलो।', TODAY);
    expect(record.bpSystolic.value).toBe(142);
    expect(record.bpDiastolic.value).toBe(92);
    expect(record.weightKg.value).toBe(60);
    expect(record.symptoms.map((s) => s.code)).toEqual(expect.arrayContaining(['SEVERE_HEADACHE', 'SWELLING_FACE_HANDS']));
  });

  it('extracts from Telugu', () => {
    const { record } = extractLocally('ఈరోజు రమాదేవి గారిని చూశాను. బీపీ 130/85. బరువు 55 కిలో. జ్వరం ఉంది. 5 రోజుల తర్వాత మళ్ళీ చూడాలి.', TODAY);
    expect(record.bpSystolic.value).toBe(130);
    expect(record.weightKg.value).toBe(55);
    expect(record.symptoms.map((s) => s.code)).toContain('FEVER');
    expect(record.nextFollowUpDate.value).toBe('2026-12-06');
  });

  it('does not invent values: unmentioned fields are not_mentioned with null value', () => {
    const { record } = extractLocally('General household visit, everyone is fine.', TODAY);
    expect(record.bpSystolic).toEqual({ status: 'not_mentioned', value: null, confidence: null, evidence: null });
    expect(record.weightKg.status).toBe('not_mentioned');
    expect(record.symptoms).toHaveLength(0);
  });

  it('marks unsupported fields as not_supported (not "not mentioned")', () => {
    const { record, notices } = extractLocally('Patient name is Kamala. BP 120/80.', TODAY);
    expect(record.patientName.status).toBe('not_supported');
    expect(notices).toContain('extraction.localLimited');
  });

  it('BP mentioned without a readable value → unclear, never assumed normal', () => {
    const { record } = extractLocally('BP was checked but I could not note it.', TODAY);
    expect(record.bpSystolic.status).toBe('unclear');
    expect(record.bpSystolic.value).toBeNull();
  });

  it('rejects inverted BP pairs as unclear', () => {
    const { record } = extractLocally('BP 80/120', TODAY);
    expect(record.bpSystolic.status).toBe('unclear');
  });

  it('respects negation in English, Hindi and Telugu', () => {
    expect(codes('No bleeding. No fever.')).toEqual([]);
    expect(codes('बुखार नहीं है')).toEqual([]);
    expect(codes('జ్వరం లేదు')).toEqual([]);
  });

  it('derives COUGH_2_WEEKS only when duration ≥ 14 days is stated', () => {
    expect(codes('He has cough for 3 weeks')).toContain('COUGH_2_WEEKS');
    expect(codes('cough for 5 days')).not.toContain('COUGH_2_WEEKS');
    expect(codes('खांसी 15 दिन से है')).toContain('COUGH_2_WEEKS');
  });

  it('converts Fahrenheit temperatures', () => {
    expect(extractLocally('temperature 101 F', TODAY).record.temperatureC.value).toBeCloseTo(38.3, 1);
  });

  it('extracts haemoglobin and medications', () => {
    const { record } = extractLocally('Hb 8.5. Taking IFA tablets daily.', TODAY);
    expect(record.hemoglobin.value).toBe(8.5);
    expect(record.medications.map((m) => m.name)).toContain('IFA (iron folic acid)');
  });

  it('normalises Telugu and Devanagari digits', () => {
    expect(normaliseDigits('౧౨౦/౮౦ और १२०')).toBe('120/80 और 120');
  });
});
