/**
 * Seed script with CLEARLY FICTIONAL demo data. No real people or patients.
 * Demo credentials (development only):
 *   ASHA-DEMO-01 / PIN 1234   (ASHA)
 *   ASHA-DEMO-02 / PIN 1234   (ASHA, second worker for ownership demos)
 *   SUP-DEMO-01  / PIN 5678   (SUPERVISOR)
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

export const SEED_IDS = {
  asha1: '00000000-0000-4000-8000-000000000001',
  asha2: '00000000-0000-4000-8000-000000000002',
  supervisor: '00000000-0000-4000-8000-000000000003',
  patients: [
    '10000000-0000-4000-8000-000000000001',
    '10000000-0000-4000-8000-000000000002',
    '10000000-0000-4000-8000-000000000003',
    '10000000-0000-4000-8000-000000000004',
    '10000000-0000-4000-8000-000000000005',
  ],
  pregnancy: '20000000-0000-4000-8000-000000000001',
  visit: '30000000-0000-4000-8000-000000000001',
  vitals: ['40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002'],
  followUp: '50000000-0000-4000-8000-000000000001',
};

const daysFromNow = (n: number) => new Date(Date.now() + n * 86_400_000);

async function main() {
  const ashaHash = await bcrypt.hash('1234', 10);
  const supHash = await bcrypt.hash('5678', 10);

  const workers = [
    { id: SEED_IDS.asha1, workerCode: 'ASHA-DEMO-01', name: 'Demo ASHA One (Fictional)', role: 'ASHA' as const, passwordHash: ashaHash, village: 'Demo Village A', subcentre: 'Demo Subcentre 1', language: 'te-IN' },
    { id: SEED_IDS.asha2, workerCode: 'ASHA-DEMO-02', name: 'Demo ASHA Two (Fictional)', role: 'ASHA' as const, passwordHash: ashaHash, village: 'Demo Village B', subcentre: 'Demo Subcentre 1', language: 'hi-IN' },
    { id: SEED_IDS.supervisor, workerCode: 'SUP-DEMO-01', name: 'Demo Supervisor (Fictional)', role: 'SUPERVISOR' as const, passwordHash: supHash, village: null, subcentre: 'Demo Subcentre 1', language: 'en-IN' },
  ];
  for (const w of workers) {
    await prisma.ashaWorker.upsert({ where: { id: w.id }, update: w, create: w });
  }

  const meta = { createdByWorkerId: SEED_IDS.asha1 };
  const patients = [
    { id: SEED_IDS.patients[0], workerId: SEED_IDS.asha1, fullName: 'Sample Patient Radha (Fictional)', age: 24, sex: 'FEMALE' as const, village: 'Demo Village A', householdId: 'HH-DEMO-001', category: 'PREGNANT' as const, notes: 'Fictional demo record' },
    { id: SEED_IDS.patients[1], workerId: SEED_IDS.asha1, fullName: 'Sample Patient Meena (Fictional)', age: 29, sex: 'FEMALE' as const, village: 'Demo Village A', householdId: 'HH-DEMO-002', category: 'PREGNANT' as const, notes: 'Fictional demo record' },
    { id: SEED_IDS.patients[2], workerId: SEED_IDS.asha1, fullName: 'Sample Baby of Lata (Fictional)', age: 0, sex: 'MALE' as const, village: 'Demo Village A', householdId: 'HH-DEMO-003', category: 'NEWBORN' as const, notes: 'Fictional demo record' },
    { id: SEED_IDS.patients[3], workerId: SEED_IDS.asha1, fullName: 'Sample Patient Ravi (Fictional)', age: 41, sex: 'MALE' as const, village: 'Demo Village A', householdId: 'HH-DEMO-004', category: 'TB' as const, notes: 'Fictional demo record' },
    { id: SEED_IDS.patients[4], workerId: SEED_IDS.asha2, fullName: 'Sample Patient Kavya (Fictional)', age: 3, sex: 'FEMALE' as const, village: 'Demo Village B', householdId: 'HH-DEMO-101', category: 'CHILD' as const, notes: 'Fictional demo record (belongs to ASHA-DEMO-02)' },
  ];
  for (const p of patients) {
    await prisma.patient.upsert({ where: { id: p.id }, update: {}, create: { ...p, ...meta, createdByWorkerId: p.workerId } });
  }

  await prisma.pregnancyRecord.upsert({
    where: { id: SEED_IDS.pregnancy },
    update: {},
    create: { id: SEED_IDS.pregnancy, patientId: SEED_IDS.patients[0], lmpDate: daysFromNow(-180), eddDate: daysFromNow(100), gravida: 2, parity: 1, highRisk: false, ...meta },
  });

  await prisma.visit.upsert({
    where: { id: SEED_IDS.visit },
    update: {},
    create: {
      id: SEED_IDS.visit,
      patientId: SEED_IDS.patients[0],
      workerId: SEED_IDS.asha1,
      visitDate: daysFromNow(-7),
      visitType: 'ANC',
      transcript: 'Demo transcript: BP 118 by 76, weight 58 kilo.',
      transcriptLanguage: 'en-IN',
      transcriptConfirmed: true,
      status: 'COMPLETED',
      ...meta,
    },
  });
  const vitals = [
    { id: SEED_IDS.vitals[0], visitId: SEED_IDS.visit, type: 'BP_SYSTOLIC' as const, value: 118, unit: 'mmHg', source: 'MANUAL' as const, confirmed: true },
    { id: SEED_IDS.vitals[1], visitId: SEED_IDS.visit, type: 'BP_DIASTOLIC' as const, value: 76, unit: 'mmHg', source: 'MANUAL' as const, confirmed: true },
  ];
  for (const v of vitals) await prisma.vital.upsert({ where: { id: v.id }, update: {}, create: { ...v, ...meta } });

  await prisma.followUp.upsert({
    where: { id: SEED_IDS.followUp },
    update: {},
    create: { id: SEED_IDS.followUp, patientId: SEED_IDS.patients[0], visitId: SEED_IDS.visit, dueDate: daysFromNow(21), reason: 'Next ANC check-up (demo)', status: 'PENDING', ...meta },
  });

  // eslint-disable-next-line no-console
  console.log('Seeded fictional demo data: 3 workers, 5 patients, 1 pregnancy, 1 visit, 2 vitals, 1 follow-up.');
}

main()
  .catch((e) => {
    // eslint-disable-next-line no-console
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
