import { nameTokens, rankPatients } from '@/features/patients/patientMatcher';

const patients = [
  { id: '1', fullName: 'Kamala Devi (Demo)' },
  { id: '2', fullName: 'Sunita Bai (Demo)' },
  { id: '3', fullName: 'Sample Patient Radha (Fictional)' },
];

describe('patient matcher (fictional names)', () => {
  it('ignores demo labels and short words', () => {
    expect(nameTokens('Sample Patient Radha (Fictional)')).toEqual(['radha']);
  });
  it('ranks the patient whose name was heard first', () => {
    expect(rankPatients(patients, 'Kamala', 'ఈరోజు Kamala గారిని చూశాను')[0].patient.id).toBe('1');
  });
  it('tolerates spelling variants (Kamla vs Kamala)', () => {
    expect(rankPatients(patients, 'Kamla', '')[0].patient.id).toBe('1');
  });
  it('uses the transcript when no name was extracted', () => {
    expect(rankPatients(patients, null, 'visited Radha today, BP 120/80')[0].patient.id).toBe('3');
  });
  it('gives score 0 to everyone when nothing matches (worker must choose)', () => {
    expect(rankPatients(patients, null, 'BP 120/80').every((r) => r.score === 0)).toBe(true);
  });
});
