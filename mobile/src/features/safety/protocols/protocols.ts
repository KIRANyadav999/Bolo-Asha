/**
 * Versioned, configurable clinical referral protocols.
 *
 * ⚠️ APPROVAL STATUS: every rule below is `DEMONSTRATION_ONLY`.
 * Thresholds and danger signs are transcribed from the public sources cited on each protocol
 * (Government of India MoHFW / NHM ASHA & HBNC training material, WHO ANC & IMNCI guidance,
 * NTEP). They have NOT been reviewed or approved for use in this application by a qualified
 * clinician or a State health authority. Before field use, a clinical reviewer must check every
 * rule, then set `approvalStatus: 'APPROVED'`, `approvedBy` and `approvedOn`, and bump `version`.
 *
 * The engine never diagnoses. Rules only decide whether to show a referral instruction.
 */
import type { AlertSeverity, PatientCategory, VitalType } from '@/domain/types';

export type ApprovalStatus = 'DEMONSTRATION_ONLY' | 'APPROVED' | 'RETIRED';

export type Condition =
  | { kind: 'vital'; vital: VitalType; op: '>=' | '>' | '<=' | '<'; value: number }
  | { kind: 'symptom'; code: string }
  | { kind: 'any'; of: Condition[] }
  | { kind: 'all'; of: Condition[] };

export interface ProtocolRule {
  id: string;
  version: string;
  severity: AlertSeverity;
  /** Patient categories this rule applies to. 'ANY' = all categories. */
  appliesTo: Array<PatientCategory | 'ANY'>;
  condition: Condition;
  /** Key into protocols/instructions.ts */
  instructionKey: string;
  approvalStatus: ApprovalStatus;
}

/** Fields that must be recorded for a category; missing ones raise a prompt (never assumed normal). */
export interface RequiredMeasurement {
  id: string;
  appliesTo: PatientCategory[];
  vitals: VitalType[];
  instructionKey: string;
}

export interface ClinicalProtocol {
  id: string;
  version: string;
  title: string;
  sources: string[];
  approvalStatus: ApprovalStatus;
  approvedBy: string | null;
  approvedOn: string | null;
  rules: ProtocolRule[];
  requiredMeasurements: RequiredMeasurement[];
}

const DEMO: ApprovalStatus = 'DEMONSTRATION_ONLY';

export const ANC_PROTOCOL: ClinicalProtocol = {
  id: 'ANC_DANGER_SIGNS',
  version: '0.1.0-demo',
  title: 'Antenatal danger signs and blood pressure referral',
  sources: [
    'MoHFW (2010) Guidelines for Antenatal Care and Skilled Attendance at Birth by ANMs/LHVs/SNs',
    'NHM ASHA Module 6 & 7 – danger signs during pregnancy',
    'WHO (2016) Recommendations on antenatal care for a positive pregnancy experience',
    'MoHFW Anaemia Mukt Bharat – haemoglobin cut-offs in pregnancy',
  ],
  approvalStatus: DEMO,
  approvedBy: null,
  approvedOn: null,
  rules: [
    {
      id: 'ANC-BP-SEVERE',
      version: '0.1.0',
      severity: 'URGENT',
      appliesTo: ['PREGNANT'],
      condition: {
        kind: 'any',
        of: [
          { kind: 'vital', vital: 'BP_SYSTOLIC', op: '>=', value: 160 },
          { kind: 'vital', vital: 'BP_DIASTOLIC', op: '>=', value: 110 },
        ],
      },
      instructionKey: 'REFER_URGENT_FRU',
      approvalStatus: DEMO,
    },
    {
      id: 'ANC-BP-HIGH-WITH-SYMPTOM',
      version: '0.1.0',
      severity: 'URGENT',
      appliesTo: ['PREGNANT'],
      condition: {
        kind: 'all',
        of: [
          {
            kind: 'any',
            of: [
              { kind: 'vital', vital: 'BP_SYSTOLIC', op: '>=', value: 140 },
              { kind: 'vital', vital: 'BP_DIASTOLIC', op: '>=', value: 90 },
            ],
          },
          {
            kind: 'any',
            of: [
              { kind: 'symptom', code: 'SEVERE_HEADACHE' },
              { kind: 'symptom', code: 'BLURRED_VISION' },
              { kind: 'symptom', code: 'SEVERE_ABDOMINAL_PAIN' },
            ],
          },
        ],
      },
      instructionKey: 'REFER_URGENT_FRU',
      approvalStatus: DEMO,
    },
    {
      id: 'ANC-BP-HIGH',
      version: '0.1.0',
      severity: 'HIGH',
      appliesTo: ['PREGNANT'],
      condition: {
        kind: 'any',
        of: [
          { kind: 'vital', vital: 'BP_SYSTOLIC', op: '>=', value: 140 },
          { kind: 'vital', vital: 'BP_DIASTOLIC', op: '>=', value: 90 },
        ],
      },
      instructionKey: 'REFER_PHC_SAME_DAY',
      approvalStatus: DEMO,
    },
    { id: 'ANC-CONVULSIONS', version: '0.1.0', severity: 'URGENT', appliesTo: ['PREGNANT'], condition: { kind: 'symptom', code: 'CONVULSIONS' }, instructionKey: 'REFER_URGENT_FRU', approvalStatus: DEMO },
    { id: 'ANC-BLEEDING', version: '0.1.0', severity: 'URGENT', appliesTo: ['PREGNANT'], condition: { kind: 'symptom', code: 'VAGINAL_BLEEDING' }, instructionKey: 'REFER_URGENT_FRU', approvalStatus: DEMO },
    { id: 'ANC-SEVERE-ABDOMINAL-PAIN', version: '0.1.0', severity: 'URGENT', appliesTo: ['PREGNANT'], condition: { kind: 'symptom', code: 'SEVERE_ABDOMINAL_PAIN' }, instructionKey: 'REFER_URGENT_FRU', approvalStatus: DEMO },
    { id: 'ANC-LEAKING-FLUID', version: '0.1.0', severity: 'URGENT', appliesTo: ['PREGNANT'], condition: { kind: 'symptom', code: 'LEAKING_FLUID' }, instructionKey: 'REFER_URGENT_FRU', approvalStatus: DEMO },
    { id: 'ANC-REDUCED-FETAL-MOVEMENT', version: '0.1.0', severity: 'HIGH', appliesTo: ['PREGNANT'], condition: { kind: 'symptom', code: 'REDUCED_FETAL_MOVEMENT' }, instructionKey: 'REFER_PHC_SAME_DAY', approvalStatus: DEMO },
    {
      id: 'ANC-FEVER',
      version: '0.1.0',
      severity: 'HIGH',
      appliesTo: ['PREGNANT'],
      condition: { kind: 'any', of: [{ kind: 'symptom', code: 'FEVER' }, { kind: 'vital', vital: 'TEMPERATURE_C', op: '>=', value: 38 }] },
      instructionKey: 'REFER_PHC_SAME_DAY',
      approvalStatus: DEMO,
    },
    { id: 'ANC-BREATHLESSNESS', version: '0.1.0', severity: 'HIGH', appliesTo: ['PREGNANT'], condition: { kind: 'symptom', code: 'BREATHLESSNESS' }, instructionKey: 'REFER_PHC_SAME_DAY', approvalStatus: DEMO },
    { id: 'ANC-SEVERE-ANAEMIA', version: '0.1.0', severity: 'URGENT', appliesTo: ['PREGNANT'], condition: { kind: 'vital', vital: 'HEMOGLOBIN_G_DL', op: '<', value: 7 }, instructionKey: 'REFER_URGENT_FRU', approvalStatus: DEMO },
    { id: 'ANC-ANAEMIA', version: '0.1.0', severity: 'MODERATE', appliesTo: ['PREGNANT'], condition: { kind: 'vital', vital: 'HEMOGLOBIN_G_DL', op: '<', value: 11 }, instructionKey: 'REFER_PHC_ROUTINE', approvalStatus: DEMO },
    { id: 'ANC-SWELLING', version: '0.1.0', severity: 'MODERATE', appliesTo: ['PREGNANT'], condition: { kind: 'symptom', code: 'SWELLING_FACE_HANDS' }, instructionKey: 'CHECK_BP_AND_REFER', approvalStatus: DEMO },
  ],
  requiredMeasurements: [
    { id: 'ANC-REQ-BP', appliesTo: ['PREGNANT'], vitals: ['BP_SYSTOLIC', 'BP_DIASTOLIC'], instructionKey: 'MEASURE_BP' },
  ],
};

export const NEWBORN_PROTOCOL: ClinicalProtocol = {
  id: 'NEWBORN_DANGER_SIGNS',
  version: '0.1.0-demo',
  title: 'Newborn danger signs (home-based newborn care)',
  sources: [
    'MoHFW Home Based Newborn Care (HBNC) operational guidelines and ASHA Module 7',
    'WHO/UNICEF IMNCI chart booklet – young infant up to 2 months',
  ],
  approvalStatus: DEMO,
  approvedBy: null,
  approvedOn: null,
  rules: [
    { id: 'NB-NOT-FEEDING', version: '0.1.0', severity: 'URGENT', appliesTo: ['NEWBORN'], condition: { kind: 'symptom', code: 'NB_NOT_FEEDING' }, instructionKey: 'REFER_NEWBORN_URGENT', approvalStatus: DEMO },
    { id: 'NB-CONVULSIONS', version: '0.1.0', severity: 'URGENT', appliesTo: ['NEWBORN'], condition: { kind: 'symptom', code: 'CONVULSIONS' }, instructionKey: 'REFER_NEWBORN_URGENT', approvalStatus: DEMO },
    {
      id: 'NB-FAST-BREATHING',
      version: '0.1.0',
      severity: 'URGENT',
      appliesTo: ['NEWBORN'],
      condition: { kind: 'any', of: [{ kind: 'symptom', code: 'NB_FAST_BREATHING' }, { kind: 'vital', vital: 'RESP_RATE_BPM', op: '>=', value: 60 }] },
      instructionKey: 'REFER_NEWBORN_URGENT',
      approvalStatus: DEMO,
    },
    { id: 'NB-CHEST-INDRAWING', version: '0.1.0', severity: 'URGENT', appliesTo: ['NEWBORN'], condition: { kind: 'symptom', code: 'NB_CHEST_INDRAWING' }, instructionKey: 'REFER_NEWBORN_URGENT', approvalStatus: DEMO },
    { id: 'NB-LETHARGIC', version: '0.1.0', severity: 'URGENT', appliesTo: ['NEWBORN'], condition: { kind: 'symptom', code: 'NB_LETHARGIC' }, instructionKey: 'REFER_NEWBORN_URGENT', approvalStatus: DEMO },
    { id: 'NB-TEMP-HIGH', version: '0.1.0', severity: 'URGENT', appliesTo: ['NEWBORN'], condition: { kind: 'vital', vital: 'TEMPERATURE_C', op: '>=', value: 37.5 }, instructionKey: 'REFER_NEWBORN_URGENT', approvalStatus: DEMO },
    { id: 'NB-TEMP-LOW', version: '0.1.0', severity: 'URGENT', appliesTo: ['NEWBORN'], condition: { kind: 'vital', vital: 'TEMPERATURE_C', op: '<', value: 35.5 }, instructionKey: 'REFER_NEWBORN_URGENT', approvalStatus: DEMO },
    { id: 'NB-YELLOW-PALMS-SOLES', version: '0.1.0', severity: 'URGENT', appliesTo: ['NEWBORN'], condition: { kind: 'symptom', code: 'NB_YELLOW_PALMS_SOLES' }, instructionKey: 'REFER_NEWBORN_URGENT', approvalStatus: DEMO },
  ],
  requiredMeasurements: [
    { id: 'NB-REQ-TEMP', appliesTo: ['NEWBORN'], vitals: ['TEMPERATURE_C'], instructionKey: 'MEASURE_TEMPERATURE' },
  ],
};

export const TB_PROTOCOL: ClinicalProtocol = {
  id: 'TB_FOLLOWUP_ESCALATION',
  version: '0.1.0-demo',
  title: 'Presumptive TB referral and treatment follow-up escalation',
  sources: [
    'National TB Elimination Programme (NTEP) – presumptive TB definition (cough ≥ 2 weeks, haemoptysis, weight loss, night sweats)',
    'NTEP Technical and Operational Guidelines – treatment adherence follow-up',
  ],
  approvalStatus: DEMO,
  approvedBy: null,
  approvedOn: null,
  rules: [
    {
      id: 'TB-PRESUMPTIVE',
      version: '0.1.0',
      severity: 'HIGH',
      appliesTo: ['ANY'],
      condition: { kind: 'any', of: [{ kind: 'symptom', code: 'COUGH_2_WEEKS' }, { kind: 'symptom', code: 'BLOOD_IN_SPUTUM' }] },
      instructionKey: 'REFER_TB_TEST',
      approvalStatus: DEMO,
    },
    { id: 'TB-MISSED-DOSES', version: '0.1.0', severity: 'HIGH', appliesTo: ['TB'], condition: { kind: 'symptom', code: 'TB_MISSED_DOSES' }, instructionKey: 'ESCALATE_TB_ADHERENCE', approvalStatus: DEMO },
    {
      id: 'TB-WEIGHT-LOSS-ON-TREATMENT',
      version: '0.1.0',
      severity: 'MODERATE',
      appliesTo: ['TB'],
      condition: { kind: 'any', of: [{ kind: 'symptom', code: 'WEIGHT_LOSS' }, { kind: 'symptom', code: 'BLOOD_IN_SPUTUM' }] },
      instructionKey: 'ESCALATE_TB_REVIEW',
      approvalStatus: DEMO,
    },
  ],
  requiredMeasurements: [{ id: 'TB-REQ-WEIGHT', appliesTo: ['TB'], vitals: ['WEIGHT_KG'], instructionKey: 'MEASURE_WEIGHT' }],
};

export const GENERAL_PROTOCOL: ClinicalProtocol = {
  id: 'GENERAL_DANGER_SIGNS',
  version: '0.1.0-demo',
  title: 'General danger signs for any household member',
  sources: ['NHM ASHA Module 6 & 7 – general danger signs requiring referral'],
  approvalStatus: DEMO,
  approvedBy: null,
  approvedOn: null,
  rules: [
    { id: 'GEN-CONVULSIONS', version: '0.1.0', severity: 'URGENT', appliesTo: ['CHILD', 'GENERAL', 'TB'], condition: { kind: 'symptom', code: 'CONVULSIONS' }, instructionKey: 'REFER_URGENT_GENERAL', approvalStatus: DEMO },
    { id: 'GEN-BREATHLESSNESS', version: '0.1.0', severity: 'HIGH', appliesTo: ['CHILD', 'GENERAL', 'TB'], condition: { kind: 'symptom', code: 'BREATHLESSNESS' }, instructionKey: 'REFER_PHC_SAME_DAY', approvalStatus: DEMO },
  ],
  requiredMeasurements: [],
};

export const ACTIVE_PROTOCOLS: ClinicalProtocol[] = [ANC_PROTOCOL, NEWBORN_PROTOCOL, TB_PROTOCOL, GENERAL_PROTOCOL];
