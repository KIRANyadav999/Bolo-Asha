import { ClinicalSafetyEngine, type SafetyInput } from '@/features/safety/ClinicalSafetyEngine';
import { ACTIVE_PROTOCOLS, type Condition } from '@/features/safety/protocols/protocols';
import { INSTRUCTIONS, resolveInstruction } from '@/features/safety/protocols/instructions';
import type { PatientCategory } from '@/domain/types';

const engine = new ClinicalSafetyEngine();
const v = (type: any, value: number, confirmed = true) => ({ type, value, confirmed, confidence: confirmed ? 1 : 0.4 });
const s = (code: string, confirmed = true) => ({ code, confirmed, confidence: confirmed ? 1 : 0.4 });

/** Build the minimal input that satisfies a condition, exactly at the threshold boundary. */
function satisfy(cond: Condition, acc: Pick<SafetyInput, 'vitals' | 'symptoms'>) {
  switch (cond.kind) {
    case 'vital': {
      const delta = cond.op === '>' ? 0.1 : cond.op === '<' ? -0.1 : 0;
      acc.vitals.push(v(cond.vital, +(cond.value + delta).toFixed(1)));
      break;
    }
    case 'symptom':
      acc.symptoms.push(s(cond.code));
      break;
    case 'any':
      satisfy(cond.of[0], acc);
      break;
    case 'all':
      cond.of.forEach((c) => satisfy(c, acc));
      break;
  }
  return acc;
}

/** Build an input that sits just on the non-triggering side of every vital threshold. */
function justMiss(cond: Condition, acc: Pick<SafetyInput, 'vitals' | 'symptoms'>) {
  if (cond.kind === 'vital') {
    const delta = cond.op === '>=' || cond.op === '>' ? -0.1 : 0.1;
    const edge = cond.op === '>' ? cond.value : cond.op === '<' ? cond.value : cond.value;
    acc.vitals.push(v(cond.vital, +(edge + (cond.op === '>' || cond.op === '<' ? 0 : delta)).toFixed(1)));
  } else if (cond.kind === 'any' || cond.kind === 'all') {
    cond.of.forEach((c) => justMiss(c, acc));
  }
  return acc;
}

const categoryFor = (appliesTo: Array<PatientCategory | 'ANY'>): PatientCategory =>
  appliesTo.includes('ANY') ? 'GENERAL' : (appliesTo[0] as PatientCategory);

describe('ClinicalSafetyEngine – every configured rule', () => {
  for (const protocol of ACTIVE_PROTOCOLS) {
    for (const rule of protocol.rules) {
      describe(`${protocol.id} / ${rule.id}`, () => {
        const category = categoryFor(rule.appliesTo);

        it('triggers at its threshold / when its danger sign is present', () => {
          const input = { category, ...satisfy(rule.condition, { vitals: [], symptoms: [] }) };
          const result = engine.evaluate(input);
          const alert = result.alerts.find((a) => a.ruleId === rule.id);
          expect(alert).toBeDefined();
          expect(alert!.severity).toBe(rule.severity);
          expect(alert!.ruleVersion).toBe(rule.version);
          expect(alert!.protocolId).toBe(protocol.id);
          expect(alert!.approvalStatus).toBe('DEMONSTRATION_ONLY');
        });

        it('does not trigger on an empty visit', () => {
          const result = engine.evaluate({ category, vitals: [], symptoms: [] });
          expect(result.alerts.find((a) => a.ruleId === rule.id)).toBeUndefined();
        });

        it('does not trigger just below a vital threshold (vital-only rules)', () => {
          const onlyVitals = JSON.stringify(rule.condition).includes('"symptom"') === false;
          if (!onlyVitals) return;
          const input = { category, ...justMiss(rule.condition, { vitals: [], symptoms: [] }) };
          expect(engine.evaluate(input).alerts.find((a) => a.ruleId === rule.id)).toBeUndefined();
        });

        it('does not apply to unrelated patient categories', () => {
          if (rule.appliesTo.includes('ANY')) return;
          const other = (['PREGNANT', 'NEWBORN', 'CHILD', 'TB', 'GENERAL'] as PatientCategory[]).find(
            (c) => !rule.appliesTo.includes(c),
          )!;
          const input = { category: other, ...satisfy(rule.condition, { vitals: [], symptoms: [] }) };
          expect(engine.evaluate(input).alerts.find((a) => a.ruleId === rule.id)).toBeUndefined();
        });

        it('has an English instruction and is resolvable in every language', () => {
          expect(INSTRUCTIONS[rule.instructionKey]?.en?.text).toBeTruthy();
          const r = resolveInstruction(rule.instructionKey, 'as');
          expect(r.isFallback).toBe(true);
          expect(r.text).toBe(INSTRUCTIONS[rule.instructionKey].en.text);
        });
      });
    }
  }
});

describe('ClinicalSafetyEngine – specific clinical scenarios (fictional)', () => {
  it('BP 150/100 in pregnancy → HIGH same-day referral', () => {
    const r = engine.evaluate({ category: 'PREGNANT', vitals: [v('BP_SYSTOLIC', 150), v('BP_DIASTOLIC', 100)], symptoms: [] });
    expect(r.alerts.map((a) => a.ruleId)).toContain('ANC-BP-HIGH');
    expect(r.alerts.map((a) => a.ruleId)).not.toContain('ANC-BP-SEVERE');
    expect(r.highestSeverity).toBe('HIGH');
  });

  it('BP 150/100 + headache → URGENT', () => {
    const r = engine.evaluate({ category: 'PREGNANT', vitals: [v('BP_SYSTOLIC', 150), v('BP_DIASTOLIC', 100)], symptoms: [s('SEVERE_HEADACHE')] });
    expect(r.highestSeverity).toBe('URGENT');
    expect(r.alerts[0].ruleId).toBe('ANC-BP-HIGH-WITH-SYMPTOM');
  });

  it('diastolic alone can trigger severe BP (110)', () => {
    const r = engine.evaluate({ category: 'PREGNANT', vitals: [v('BP_SYSTOLIC', 130), v('BP_DIASTOLIC', 110)], symptoms: [] });
    expect(r.alerts.map((a) => a.ruleId)).toContain('ANC-BP-SEVERE');
  });

  it('normal BP 118/76 in pregnancy → no BP alert, no missing-BP prompt', () => {
    const r = engine.evaluate({ category: 'PREGNANT', vitals: [v('BP_SYSTOLIC', 118), v('BP_DIASTOLIC', 76)], symptoms: [] });
    expect(r.alerts).toHaveLength(0);
    expect(r.missingMeasurements).toHaveLength(0);
  });
});

describe('ClinicalSafetyEngine – safety properties', () => {
  it('never treats missing BP as normal in pregnancy', () => {
    const r = engine.evaluate({ category: 'PREGNANT', vitals: [], symptoms: [] });
    expect(r.missingMeasurements.map((m) => m.id)).toContain('ANC-REQ-BP');
  });

  it('flags missing diastolic even when systolic is present', () => {
    const r = engine.evaluate({ category: 'PREGNANT', vitals: [v('BP_SYSTOLIC', 120)], symptoms: [] });
    expect(r.missingMeasurements[0].vitals).toEqual(['BP_DIASTOLIC']);
  });

  it('flags missing newborn temperature', () => {
    const r = engine.evaluate({ category: 'NEWBORN', vitals: [], symptoms: [] });
    expect(r.missingMeasurements.map((m) => m.id)).toContain('NB-REQ-TEMP');
  });

  it('does NOT suppress alerts for unconfirmed / low-confidence values, but marks them for verification', () => {
    const r = engine.evaluate({ category: 'PREGNANT', vitals: [v('BP_SYSTOLIC', 170, false), v('BP_DIASTOLIC', 95, false)], symptoms: [] });
    const severe = r.alerts.find((a) => a.ruleId === 'ANC-BP-SEVERE')!;
    expect(severe).toBeDefined();
    expect(severe.unverifiedTriggers).toContain('BP_SYSTOLIC=170');
  });

  it('never discards an abnormal reading when a normal repeat reading exists', () => {
    const r = engine.evaluate({
      category: 'PREGNANT',
      vitals: [v('BP_SYSTOLIC', 118), v('BP_SYSTOLIC', 164), v('BP_DIASTOLIC', 80)],
      symptoms: [],
    });
    expect(r.alerts.map((a) => a.ruleId)).toContain('ANC-BP-SEVERE');
  });

  it('orders alerts by severity and always requires professional assessment', () => {
    const r = engine.evaluate({ category: 'PREGNANT', vitals: [v('HEMOGLOBIN_G_DL', 9), v('BP_SYSTOLIC', 120), v('BP_DIASTOLIC', 80)], symptoms: [s('VAGINAL_BLEEDING')] });
    expect(r.alerts[0].severity).toBe('URGENT');
    expect(r.alerts[r.alerts.length - 1].severity).toBe('MODERATE');
    expect(r.requiresProfessionalAssessment).toBe(true);
    expect(r.isDemonstrationProtocol).toBe(true);
  });

  it('records which rule generated each alert', () => {
    const r = engine.evaluate({ category: 'NEWBORN', vitals: [v('TEMPERATURE_C', 35.0)], symptoms: [] });
    expect(r.alerts).toHaveLength(1);
    expect(r.alerts[0]).toMatchObject({ ruleId: 'NB-TEMP-LOW', protocolId: 'NEWBORN_DANGER_SIGNS' });
    expect(r.alerts[0].detail).toContain('TEMPERATURE_C=35');
  });

  it('retired rules are skipped', () => {
    const retired = ACTIVE_PROTOCOLS.map((p) => ({ ...p, rules: p.rules.map((r) => ({ ...r, approvalStatus: 'RETIRED' as const })) }));
    const r = new ClinicalSafetyEngine(retired).evaluate({ category: 'PREGNANT', vitals: [], symptoms: [s('CONVULSIONS')] });
    expect(r.alerts).toHaveLength(0);
  });

  it('Hindi and Telugu instructions exist for every key and are flagged as unreviewed drafts', () => {
    for (const [key, langs] of Object.entries(INSTRUCTIONS)) {
      for (const lang of ['hi', 'te']) {
        const r = resolveInstruction(key, lang);
        expect(r.isFallback).toBe(false);
        expect(langs[lang].reviewStatus).toBe('draft_unreviewed');
      }
    }
  });
});

import { instructionKeyForRule } from '@/features/sync/sqliteGateway';
describe('pulled alerts map to instructions via rule id', () => {
  it('uses the rule config, not message text', () => {
    expect(instructionKeyForRule('NB-NOT-FEEDING', 'URGENT', 'garbage')).toBe('REFER_NEWBORN_URGENT');
  });
  it('unknown URGENT rules fall back to an urgent instruction, never a routine one', () => {
    expect(instructionKeyForRule('UNKNOWN', 'URGENT', 'free text')).toBe('REFER_URGENT_GENERAL');
  });
});
