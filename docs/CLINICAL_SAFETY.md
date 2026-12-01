# Clinical safety and referral workflow

> **Bolo ASHA never diagnoses.** It shows referral instructions when configured danger signs or
> readings are recorded, and always reminds the worker that a qualified healthcare professional must
> assess the patient.

## Status: DEMONSTRATION-ONLY protocols

Every rule below is marked `DEMONSTRATION_ONLY` in
[`mobile/src/features/safety/protocols/protocols.ts`](../mobile/src/features/safety/protocols/protocols.ts).
Thresholds and danger signs are transcribed from the public sources listed per protocol. They have
**not** been reviewed or approved for this app by a clinician or a State health authority. The app
labels every alert "Demonstration protocol – not yet clinically approved".

Before field use a clinical reviewer must check each rule, then set `approvalStatus: 'APPROVED'`,
`approvedBy`, `approvedOn` and bump the version. Retired rules (`RETIRED`) are skipped by the engine.

## How the engine works

`ClinicalSafetyEngine` ([source](../mobile/src/features/safety/ClinicalSafetyEngine.ts)) is a pure,
deterministic function of *(patient category, vitals, symptoms, protocols)*. It runs on the phone,
offline, at two points: live on the confirmation screen, and again when the visit is saved (the
alerts are stored with the visit and synced).

| Safety requirement | How it is met |
|---|---|
| Never rely on an LLM for urgency | The engine has no AI dependency. The LLM only suggests field values. |
| Never treat missing values as normal | `requiredMeasurements` produce a "missing measurement" prompt (e.g. no BP in pregnancy). Unclear voice values stay empty and are flagged "Unclear – please check". |
| Never suppress an alert for low confidence | Unconfirmed / low-confidence values are evaluated like confirmed ones. The alert lists them under "Not yet confirmed – re-check". |
| Never silently discard abnormal readings | All readings of a type are evaluated; one abnormal repeat reading triggers the rule even if another is normal. Implausible values (e.g. BP 900) are rejected with a visible error, never dropped silently. |
| Record which rule fired | Each alert stores `ruleId`, `ruleVersion`, `protocolId`, severity and an audit `detail` string with the triggering values. |
| Severity + acknowledgement | `URGENT / HIGH / MODERATE / INFO`; the worker taps "I have read this" (audited, synced). |
| Instructions in the selected language | [`instructions.ts`](../mobile/src/features/safety/protocols/instructions.ts). English = paraphrase of the source. Hindi & Telugu = **draft translations, shown with the English text and a "not clinically reviewed" label**. Other languages fall back to English with a "translation pending clinical review" label — never machine translation. |
| Pulled alerts | The instruction for an alert received from the server is looked up from its `ruleId` in the versioned config, never parsed from free text. Unknown URGENT rules fall back to an urgent instruction. |

Unit tests: [`mobile/__tests__/safetyEngine.test.ts`](../mobile/__tests__/safetyEngine.test.ts) —
for **every** rule: triggers at threshold, does not trigger on an empty visit, does not trigger just
below threshold (vital rules), does not apply to other categories, has resolvable instructions. Plus
scenario and safety-property tests (145 tests).

## Rules

### ANC_DANGER_SIGNS (0.1.0-demo) — Antenatal danger signs and blood pressure referral

Sources: MoHFW (2010) Guidelines for Antenatal Care and Skilled Attendance at Birth by ANMs/LHVs/SNs; NHM ASHA Module 6 & 7 – danger signs during pregnancy; WHO (2016) Recommendations on antenatal care for a positive pregnancy experience; MoHFW Anaemia Mukt Bharat – haemoglobin cut-offs in pregnancy

| Rule | Applies to | Condition | Severity | Instruction |
|---|---|---|---|---|
| ANC-BP-SEVERE | PREGNANT | (BP_SYSTOLIC >= 160 OR BP_DIASTOLIC >= 110) | URGENT | REFER_URGENT_FRU |
| ANC-BP-HIGH-WITH-SYMPTOM | PREGNANT | ((BP_SYSTOLIC >= 140 OR BP_DIASTOLIC >= 90) AND (SEVERE_HEADACHE OR BLURRED_VISION OR SEVERE_ABDOMINAL_PAIN)) | URGENT | REFER_URGENT_FRU |
| ANC-BP-HIGH | PREGNANT | (BP_SYSTOLIC >= 140 OR BP_DIASTOLIC >= 90) | HIGH | REFER_PHC_SAME_DAY |
| ANC-CONVULSIONS | PREGNANT | CONVULSIONS | URGENT | REFER_URGENT_FRU |
| ANC-BLEEDING | PREGNANT | VAGINAL_BLEEDING | URGENT | REFER_URGENT_FRU |
| ANC-SEVERE-ABDOMINAL-PAIN | PREGNANT | SEVERE_ABDOMINAL_PAIN | URGENT | REFER_URGENT_FRU |
| ANC-LEAKING-FLUID | PREGNANT | LEAKING_FLUID | URGENT | REFER_URGENT_FRU |
| ANC-REDUCED-FETAL-MOVEMENT | PREGNANT | REDUCED_FETAL_MOVEMENT | HIGH | REFER_PHC_SAME_DAY |
| ANC-FEVER | PREGNANT | (FEVER OR TEMPERATURE_C >= 38) | HIGH | REFER_PHC_SAME_DAY |
| ANC-BREATHLESSNESS | PREGNANT | BREATHLESSNESS | HIGH | REFER_PHC_SAME_DAY |
| ANC-SEVERE-ANAEMIA | PREGNANT | HEMOGLOBIN_G_DL < 7 | URGENT | REFER_URGENT_FRU |
| ANC-ANAEMIA | PREGNANT | HEMOGLOBIN_G_DL < 11 | MODERATE | REFER_PHC_ROUTINE |
| ANC-SWELLING | PREGNANT | SWELLING_FACE_HANDS | MODERATE | CHECK_BP_AND_REFER |
| ANC-REQ-BP (missing check) | PREGNANT | BP_SYSTOLIC + BP_DIASTOLIC not recorded | prompt | MEASURE_BP |

### NEWBORN_DANGER_SIGNS (0.1.0-demo) — Newborn danger signs (home-based newborn care)

Sources: MoHFW Home Based Newborn Care (HBNC) operational guidelines and ASHA Module 7; WHO/UNICEF IMNCI chart booklet – young infant up to 2 months

| Rule | Applies to | Condition | Severity | Instruction |
|---|---|---|---|---|
| NB-NOT-FEEDING | NEWBORN | NB_NOT_FEEDING | URGENT | REFER_NEWBORN_URGENT |
| NB-CONVULSIONS | NEWBORN | CONVULSIONS | URGENT | REFER_NEWBORN_URGENT |
| NB-FAST-BREATHING | NEWBORN | (NB_FAST_BREATHING OR RESP_RATE_BPM >= 60) | URGENT | REFER_NEWBORN_URGENT |
| NB-CHEST-INDRAWING | NEWBORN | NB_CHEST_INDRAWING | URGENT | REFER_NEWBORN_URGENT |
| NB-LETHARGIC | NEWBORN | NB_LETHARGIC | URGENT | REFER_NEWBORN_URGENT |
| NB-TEMP-HIGH | NEWBORN | TEMPERATURE_C >= 37.5 | URGENT | REFER_NEWBORN_URGENT |
| NB-TEMP-LOW | NEWBORN | TEMPERATURE_C < 35.5 | URGENT | REFER_NEWBORN_URGENT |
| NB-YELLOW-PALMS-SOLES | NEWBORN | NB_YELLOW_PALMS_SOLES | URGENT | REFER_NEWBORN_URGENT |
| NB-REQ-TEMP (missing check) | NEWBORN | TEMPERATURE_C not recorded | prompt | MEASURE_TEMPERATURE |

### TB_FOLLOWUP_ESCALATION (0.1.0-demo) — Presumptive TB referral and treatment follow-up escalation

Sources: National TB Elimination Programme (NTEP) – presumptive TB definition (cough ≥ 2 weeks, haemoptysis, weight loss, night sweats); NTEP Technical and Operational Guidelines – treatment adherence follow-up

| Rule | Applies to | Condition | Severity | Instruction |
|---|---|---|---|---|
| TB-PRESUMPTIVE | ANY | (COUGH_2_WEEKS OR BLOOD_IN_SPUTUM) | HIGH | REFER_TB_TEST |
| TB-MISSED-DOSES | TB | TB_MISSED_DOSES | HIGH | ESCALATE_TB_ADHERENCE |
| TB-WEIGHT-LOSS-ON-TREATMENT | TB | (WEIGHT_LOSS OR BLOOD_IN_SPUTUM) | MODERATE | ESCALATE_TB_REVIEW |
| TB-REQ-WEIGHT (missing check) | TB | WEIGHT_KG not recorded | prompt | MEASURE_WEIGHT |

### GENERAL_DANGER_SIGNS (0.1.0-demo) — General danger signs for any household member

Sources: NHM ASHA Module 6 & 7 – general danger signs requiring referral

| Rule | Applies to | Condition | Severity | Instruction |
|---|---|---|---|---|
| GEN-CONVULSIONS | CHILD, GENERAL, TB | CONVULSIONS | URGENT | REFER_URGENT_GENERAL |
| GEN-BREATHLESSNESS | CHILD, GENERAL, TB | BREATHLESSNESS | HIGH | REFER_PHC_SAME_DAY |
