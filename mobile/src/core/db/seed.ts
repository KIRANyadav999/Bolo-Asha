/**
 * FICTIONAL demo data for development and the hackathon demo. No real people or patients.
 * Demo login: ASHA-DEMO-01 / PIN 1234 (same id as the backend seed, so sync works end-to-end).
 * Disable with EXPO_PUBLIC_SEED_DEMO_DATA=false.
 *
 * When a backend is configured, only the demo worker is created locally (for offline sign-in);
 * patients come from the server via sync pull. Seeding random-UUID patients on every fresh install
 * would otherwise push duplicate copies of the same fictional people to the server.
 */
import { isBackendConfigured } from '@/core/config/appConfig';
import type { Services } from '@/core/services';
import { SETTINGS } from './settingsRepository';
import { addDays, todayISO } from '@/core/utils/dates';
import { newId } from '@/core/security/crypto';

export const DEMO_WORKER = {
  id: '00000000-0000-4000-8000-000000000001',
  workerCode: 'ASHA-DEMO-01',
  name: 'Demo ASHA One (Fictional)',
  pin: '1234',
};

export async function seedDemoData(s: Services): Promise<boolean> {
  if (await s.settings.get(SETTINGS.seeded)) return false;
  await s.auth.upsertWorker(
    { id: DEMO_WORKER.id, workerCode: DEMO_WORKER.workerCode, name: DEMO_WORKER.name, phone: null, village: 'Demo Village A', role: 'ASHA' },
    DEMO_WORKER.pin,
  );
  if (isBackendConfigured()) {
    await s.settings.set(SETTINGS.seeded, new Date().toISOString());
    return true;
  }
  const w = DEMO_WORKER.id;
  const today = todayISO();

  const kamala = await s.patients.register(
    w,
    { fullName: 'Kamala Devi (Demo)', ageYears: 24, dateOfBirth: null, sex: 'FEMALE', phone: '', village: 'Demo Village A', householdId: 'HH-DEMO-014', category: 'PREGNANT', notes: 'Fictional record' },
    { lmpDate: addDays(today, -200), eddDate: addDays(today, 80), gravida: 2, parity: 1, highRisk: false },
  );
  const sunita = await s.patients.register(
    w,
    { fullName: 'Sunita Bai (Demo)', ageYears: 29, dateOfBirth: null, sex: 'FEMALE', phone: '', village: 'Demo Village A', householdId: 'HH-DEMO-021', category: 'PREGNANT', notes: null },
    { lmpDate: addDays(today, -120), eddDate: addDays(today, 160), gravida: 1, parity: 0, highRisk: false },
  );
  const baby = await s.patients.register(w, {
    fullName: 'Baby of Lalita (Demo)', ageYears: 0, dateOfBirth: addDays(today, -9), sex: 'MALE', phone: '', village: 'Demo Village B',
    householdId: 'HH-DEMO-007', category: 'NEWBORN', notes: null,
  });
  const ravi = await s.patients.register(w, {
    fullName: 'Ravi Kumar (Demo)', ageYears: 46, dateOfBirth: null, sex: 'MALE', phone: '', village: 'Demo Village B',
    householdId: 'HH-DEMO-031', category: 'TB', notes: 'On TB treatment (fictional)',
  });
  await s.patients.register(w, {
    fullName: 'Meena Kumari (Demo)', ageYears: 34, dateOfBirth: null, sex: 'FEMALE', phone: '', village: 'Demo Village A',
    householdId: 'HH-DEMO-002', category: 'GENERAL', notes: null,
  });

  // A routine ANC visit last week (normal BP) with a follow-up.
  await s.visits.complete({
    visitId: newId(), patientId: sunita.id, visitDate: addDays(today, -6), visitType: 'ANC',
    originalTranscript: 'Sunita ji 4th month. BP 118/76. Weight 52 kg. Taking IFA daily. No complaints.',
    editedTranscript: 'Sunita ji 4th month. BP 118/76. Weight 52 kg. Taking IFA daily. No complaints.',
    transcriptLanguage: 'en-IN', transcriptConfirmed: true, notes: null,
    vitals: [
      { type: 'BP_SYSTOLIC', value: 118, source: 'MANUAL', confirmed: true, confidence: null },
      { type: 'BP_DIASTOLIC', value: 76, source: 'MANUAL', confirmed: true, confidence: null },
      { type: 'WEIGHT_KG', value: 52, source: 'MANUAL', confirmed: true, confidence: null },
    ],
    symptoms: [], nextFollowUpDate: addDays(today, 2), followUpReason: null,
  }, w);

  // A newborn visit with a danger sign → the safety engine creates a real URGENT alert.
  await s.visits.complete({
    visitId: newId(), patientId: baby.id, visitDate: addDays(today, -1), visitType: 'NEWBORN',
    originalTranscript: null, editedTranscript: null, transcriptLanguage: null, transcriptConfirmed: false, notes: 'Mother says baby is not feeding well since morning (fictional).',
    vitals: [{ type: 'TEMPERATURE_C', value: 37.9, source: 'MANUAL', confirmed: true, confidence: null }],
    symptoms: [{ code: 'NB_NOT_FEEDING', source: 'MANUAL', confirmed: true, confidence: null, evidence: null }],
    nextFollowUpDate: today, followUpReason: null,
  }, w);

  // TB follow-up visit with missed doses → HIGH escalation alert.
  await s.visits.complete({
    visitId: newId(), patientId: ravi.id, visitDate: addDays(today, -3), visitType: 'TB_FOLLOWUP',
    originalTranscript: null, editedTranscript: null, transcriptLanguage: null, transcriptConfirmed: false, notes: null,
    vitals: [{ type: 'WEIGHT_KG', value: 51, source: 'MANUAL', confirmed: true, confidence: null }],
    symptoms: [{ code: 'TB_MISSED_DOSES', source: 'MANUAL', confirmed: true, confidence: null, evidence: null }],
    nextFollowUpDate: addDays(today, 4), followUpReason: null,
  }, w);

  void kamala; // Kamala has no visit yet: use her to demo a live voice visit.
  await s.settings.set(SETTINGS.seeded, new Date().toISOString());
  return true;
}
