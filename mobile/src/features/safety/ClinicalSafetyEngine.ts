/**
 * ClinicalSafetyEngine — deterministic, offline, rule-based referral alerts.
 *
 * Safety properties (covered by unit tests):
 *  - No LLM involvement. Pure function of (patient category, vitals, symptoms, protocols).
 *  - Unconfirmed / low-confidence values STILL trigger alerts; they add a verification prompt.
 *  - Missing required measurements produce a prompt; missing is never treated as normal.
 *  - Every alert records rule id, rule version, protocol id/version and approval status.
 *  - The engine never diagnoses; outputs are referral instructions only.
 */
import type { AlertSeverity, PatientCategory, VitalType } from '@/domain/types';
import { ACTIVE_PROTOCOLS, type ClinicalProtocol, type Condition, type ProtocolRule } from './protocols/protocols';

export interface EngineVital {
  type: VitalType;
  value: number;
  confirmed: boolean;
  confidence: number | null;
}

export interface EngineSymptom {
  code: string;
  confirmed: boolean;
  confidence: number | null;
}

export interface SafetyInput {
  category: PatientCategory;
  vitals: EngineVital[];
  symptoms: EngineSymptom[];
}

export interface AlertDraft {
  ruleId: string;
  ruleVersion: string;
  protocolId: string;
  protocolVersion: string;
  approvalStatus: string;
  severity: AlertSeverity;
  instructionKey: string;
  /** English, audit-friendly description of the values that triggered the rule. */
  detail: string;
  /** Values that triggered the rule but are not yet confirmed by the worker. */
  unverifiedTriggers: string[];
}

export interface MissingMeasurementPrompt {
  id: string;
  protocolId: string;
  vitals: VitalType[];
  instructionKey: string;
}

export interface SafetyResult {
  alerts: AlertDraft[];
  missingMeasurements: MissingMeasurementPrompt[];
  /** Highest severity among alerts, or null if none. */
  highestSeverity: AlertSeverity | null;
  /** Always true: the UI must tell the worker a professional must assess the patient. */
  requiresProfessionalAssessment: true;
  isDemonstrationProtocol: boolean;
}

const SEVERITY_RANK: Record<AlertSeverity, number> = { URGENT: 4, HIGH: 3, MODERATE: 2, INFO: 1 };

interface MatchTrace {
  matched: boolean;
  triggers: string[];
  unverified: string[];
}

function compare(a: number, op: '>=' | '>' | '<=' | '<', b: number): boolean {
  switch (op) {
    case '>=':
      return a >= b;
    case '>':
      return a > b;
    case '<=':
      return a <= b;
    case '<':
      return a < b;
  }
}

function isUnverified(item: { confirmed: boolean }): boolean {
  return !item.confirmed;
}

function evaluate(cond: Condition, input: SafetyInput): MatchTrace {
  switch (cond.kind) {
    case 'vital': {
      // Several readings of the same type may exist (e.g. a repeat BP). Any abnormal reading counts —
      // abnormal values are never discarded in favour of a normal one.
      const hits = input.vitals.filter((v) => v.type === cond.vital && compare(v.value, cond.op, cond.value));
      return {
        matched: hits.length > 0,
        triggers: hits.map((v) => `${v.type}=${v.value} (${cond.op} ${cond.value})`),
        unverified: hits.filter(isUnverified).map((v) => `${v.type}=${v.value}`),
      };
    }
    case 'symptom': {
      const hits = input.symptoms.filter((s) => s.code === cond.code);
      return {
        matched: hits.length > 0,
        triggers: hits.map((s) => `symptom:${s.code}`),
        unverified: hits.filter(isUnverified).map((s) => `symptom:${s.code}`),
      };
    }
    case 'any': {
      const results = cond.of.map((c) => evaluate(c, input)).filter((r) => r.matched);
      return {
        matched: results.length > 0,
        triggers: results.flatMap((r) => r.triggers),
        unverified: results.flatMap((r) => r.unverified),
      };
    }
    case 'all': {
      const results = cond.of.map((c) => evaluate(c, input));
      const matched = results.every((r) => r.matched);
      return {
        matched,
        triggers: matched ? results.flatMap((r) => r.triggers) : [],
        unverified: matched ? results.flatMap((r) => r.unverified) : [],
      };
    }
  }
}

function ruleApplies(rule: ProtocolRule, category: PatientCategory): boolean {
  return rule.appliesTo.includes('ANY') || rule.appliesTo.includes(category);
}

export class ClinicalSafetyEngine {
  constructor(private readonly protocols: ClinicalProtocol[] = ACTIVE_PROTOCOLS) {}

  evaluate(input: SafetyInput): SafetyResult {
    const alerts: AlertDraft[] = [];
    const missingMeasurements: MissingMeasurementPrompt[] = [];

    for (const protocol of this.protocols) {
      if (protocol.approvalStatus === 'RETIRED') continue;

      for (const rule of protocol.rules) {
        if (rule.approvalStatus === 'RETIRED' || !ruleApplies(rule, input.category)) continue;
        const trace = evaluate(rule.condition, input);
        if (!trace.matched) continue;
        alerts.push({
          ruleId: rule.id,
          ruleVersion: rule.version,
          protocolId: protocol.id,
          protocolVersion: protocol.version,
          approvalStatus: rule.approvalStatus,
          severity: rule.severity,
          instructionKey: rule.instructionKey,
          detail: `${rule.id}: ${trace.triggers.join('; ')}`,
          unverifiedTriggers: Array.from(new Set(trace.unverified)),
        });
      }

      for (const req of protocol.requiredMeasurements) {
        if (!req.appliesTo.includes(input.category)) continue;
        const missing = req.vitals.filter((v) => !input.vitals.some((x) => x.type === v));
        if (missing.length) {
          missingMeasurements.push({ id: req.id, protocolId: protocol.id, vitals: missing, instructionKey: req.instructionKey });
        }
      }
    }

    alerts.sort((a, b) => SEVERITY_RANK[b.severity] - SEVERITY_RANK[a.severity]);
    const highestSeverity = alerts[0]?.severity ?? null;

    return {
      alerts,
      missingMeasurements,
      highestSeverity,
      requiresProfessionalAssessment: true,
      isDemonstrationProtocol: this.protocols.some((p) => p.approvalStatus === 'DEMONSTRATION_ONLY'),
    };
  }
}

export const clinicalSafetyEngine = new ClinicalSafetyEngine();
