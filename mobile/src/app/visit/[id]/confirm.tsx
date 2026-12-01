import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { Text } from 'react-native-paper';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import * as Speech from 'expo-speech';
import { useApp, useLoader, useSession } from '@/core/AppContext';
import { BigButton, Card, CheckRow, Field, Icon, Loading, Notice, Pill, Screen, SectionTitle, styles as ui } from '@/components/ui';
import { AlertCard } from '@/components/AlertCard';
import { extractVisit } from '@/features/extraction/extractionService';
import { extractionCache } from '@/features/extraction/extractionCache';
import { clinicalSafetyEngine } from '@/features/safety/ClinicalSafetyEngine';
import { symptomsForCategory } from '@/features/safety/dangerSigns';
import { resolveInstruction } from '@/features/safety/protocols/instructions';
import { DuplicateVisitError } from '@/features/visits/visitService';
import { ValidationError } from '@/features/patients/patientService';
import {
  applyExtraction, countUnconfirmed, draftSymptoms, draftVitals, editValue, emptyDraft, toggleConfirm, toggleSymptom,
  type ConfirmationDraft, type ValueDraft,
} from '@/features/visits/confirmationModel';
import type { VitalType } from '@/domain/types';
import { getLanguage } from '@/core/i18n/languages';
import { isValidISODate } from '@/core/utils/dates';
import { palette, radius, space } from '@/theme/theme';

const STATUS_COLOR: Record<string, [string, string]> = {
  mentioned: [palette.success, palette.successSoft],
  not_mentioned: [palette.textMuted, palette.surfaceAlt],
  unclear: [palette.high, palette.highSoft],
  not_supported: [palette.info, palette.infoSoft],
};

/** One editable value with provenance: status, confidence, evidence and a ✓ confirm toggle. */
function ValueRow({ label, d, onEdit, onToggle, error, keyboard = 'decimal-pad' }: {
  label: string; d: ValueDraft; onEdit: (v: string) => void; onToggle: () => void; error?: string | null; keyboard?: 'decimal-pad' | 'default';
}) {
  const { t } = useTranslation();
  const needs = d.text.trim() !== '' && !d.confirmed;
  const sc = STATUS_COLOR[d.status];
  return (
    <View style={[ui.card, { padding: space.md }, needs && { borderColor: palette.high, borderWidth: 2 }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={{ fontSize: 16, fontWeight: '700' }}>{label}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
            {sc ? <Pill label={t(`confirm.status.${d.status}`)} color={sc[0]} bg={sc[1]} /> : null}
            {d.confidence !== null && d.status === 'mentioned' ? <Pill label={t('confirm.confidence', { value: Math.round(d.confidence * 100) })} /> : null}
          </View>
        </View>
        <TextInput
          accessibilityLabel={label}
          value={d.text}
          onChangeText={onEdit}
          keyboardType={keyboard}
          style={[ui.input, { width: 112, textAlign: 'center', fontSize: 22, fontWeight: '800' }, error ? { borderColor: palette.danger } : null]}
        />
        <Pressable onPress={onToggle} disabled={d.text.trim() === ''} accessibilityRole="checkbox" accessibilityState={{ checked: d.confirmed }}
          accessibilityLabel={`${t('common.confirm')} ${label}`}
          style={{ width: 56, height: 56, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center',
            backgroundColor: d.confirmed ? palette.success : palette.surfaceAlt, opacity: d.text.trim() === '' ? 0.4 : 1 }}>
          <Icon name="check-bold" color={d.confirmed ? '#fff' : palette.textMuted} size={30} />
        </Pressable>
      </View>
      {d.evidence ? <Text style={{ color: palette.textMuted, marginTop: 6, fontStyle: 'italic' }}>{t('confirm.evidence', { text: d.evidence })}</Text> : null}
      {needs ? <Text style={{ color: palette.high, fontWeight: '700', marginTop: 4 }}>{t('confirm.tapToConfirm')}</Text> : null}
      {error ? <Text style={{ color: palette.danger, fontWeight: '700' }}>{t(error)}</Text> : null}
    </View>
  );
}

export default function ConfirmVisit() {
  const { id, mock } = useLocalSearchParams<{ id: string; mock?: string }>();
  const { t, i18n } = useTranslation();
  const { services, worker } = useSession();
  const { refresh, language, syncNow, online } = useApp();

  const { data } = useLoader(async () => {
    const visit = await services.visits.get(id);
    const patient = visit ? await services.patients.get(visit.patientId) : null;
    const audio = await services.audio.latestForVisit(id);
    const details = visit?.status === 'COMPLETED' ? await services.visits.details(id) : null;
    return { visit, patient, audio, details };
  }, [id]);

  const [draft, setDraft] = useState<ConfirmationDraft | null>(null);
  const [transcript, setTranscript] = useState('');
  const [transcriptConfirmed, setTranscriptConfirmed] = useState(false);
  const [notes, setNotes] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extractionInfo, setExtractionInfo] = useState<{ provider: string; notices: string[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Initialise once data is loaded
  useEffect(() => {
    if (!data?.visit || !data.patient || draft) return;
    const d = emptyDraft(data.patient.category);
    if (data.details) {
      for (const v of data.details.vitals) d.vitals[v.type] = { text: String(v.value), source: v.source, confirmed: v.confirmed, confidence: v.confidence, status: 'manual', evidence: null };
      for (const s of data.details.symptoms) d.symptoms[s.code] = { code: s.code, label: null, source: s.source, confirmed: s.confirmed, confidence: s.confidence, evidence: s.evidence };
    }
    // Coming from the home-screen voice flow: apply the extraction already done there (no second API call).
    const cached = extractionCache.take(data.visit.id);
    if (cached) {
      setDraft(applyExtraction(d, cached, data.patient.category));
      setExtractionInfo({ provider: cached.provider, notices: cached.notices });
      if (cached.record.referralObservations.length) setNotes(cached.record.referralObservations.map((o) => `• ${o.text}`).join('\n'));
    } else setDraft(d);
    const text = data.visit.editedTranscript ?? data.visit.originalTranscript ?? data.audio?.transcript ?? '';
    setTranscript(text);
    setTranscriptConfirmed(data.visit.transcriptConfirmed);
    if (data.visit.notes) setNotes(data.visit.notes);
  }, [data, draft]);

  const category = data?.patient?.category ?? 'GENERAL';
  const { vitals, errors: vitalErrors } = useMemo(() => (draft ? draftVitals(draft) : { vitals: [], errors: {} }), [draft]);
  const symptoms = useMemo(() => (draft ? draftSymptoms(draft) : []), [draft]);
  const safety = useMemo(() => clinicalSafetyEngine.evaluate({ category, vitals, symptoms }), [category, vitals, symptoms]);

  if (!data || !draft) return <Loading />;
  const { visit, patient } = data;
  if (!visit || !patient) return <Screen><Notice tone="danger" text={t('errors.notFound')} /></Screen>;

  const speechLang = data.audio?.detectedLanguage ?? data.audio?.languageCode ?? visit.transcriptLanguage ?? getLanguage(language).sarvamCode;
  const unconfirmed = countUnconfirmed(draft);

  const runExtraction = async () => {
    if (!transcript.trim()) return;
    setExtracting(true);
    try {
      await services.visits.setTranscript(id, transcript, speechLang === 'unknown' ? null : speechLang);
      const r = await extractVisit({ transcript, languageCode: speechLang, today: visit.visitDate, category });
      setDraft((d) => applyExtraction(d!, r, category));
      setExtractionInfo({ provider: r.provider, notices: r.notices });
      if (r.record.referralObservations.length) {
        setNotes((n) => [n, ...r.record.referralObservations.map((o) => `• ${o.text}`)].filter(Boolean).join('\n'));
      }
    } catch {
      setError(t('errors.generic'));
    } finally {
      setExtracting(false);
    }
  };

  const setVital = (type: VitalType, next: ValueDraft) => setDraft((d) => ({ ...d!, vitals: { ...d!.vitals, [type]: next } }));

  const readBack = () => {
    const parts: string[] = [];
    for (const v of vitals) parts.push(`${t(`vitals.${v.type}`)}: ${v.value}`);
    for (const s of symptoms) parts.push(t(`symptoms.${s.code}`, { defaultValue: s.code }));
    if (draft.followUp.text) parts.push(`${t('confirm.followUp')}: ${draft.followUp.text}`);
    Speech.stop();
    Speech.speak(parts.join('. ') || t('common.notRecorded'), { language: getLanguage(i18n.language).sarvamCode, rate: 0.9 });
  };

  const save = async () => {
    setError(null);
    if (Object.keys(vitalErrors).length) return setError(t('errors.numberRequired'));
    const fu = draft.followUp.text.trim();
    if (fu && !isValidISODate(fu)) return setError(t('errors.invalidDate'));
    setSaving(true);
    try {
      await services.visits.complete({
        visitId: visit.id,
        patientId: patient.id,
        visitDate: visit.visitDate,
        visitType: visit.visitType,
        originalTranscript: visit.originalTranscript ?? (transcript || null),
        editedTranscript: transcript || null,
        transcriptLanguage: speechLang === 'unknown' ? null : speechLang,
        transcriptConfirmed: transcriptConfirmed && !!transcript,
        notes,
        vitals,
        symptoms,
        nextFollowUpDate: fu || null,
        followUpReason: null,
      }, worker.id);
      refresh();
      router.replace(`/visit/${visit.id}?saved=1`);
      if (online) syncNow();
    } catch (e) {
      if (e instanceof DuplicateVisitError) setError(t('confirm.duplicate'));
      else if (e instanceof ValidationError) setError(Object.values(e.fieldErrors).map((m) => t(m, { defaultValue: m })).join('\n'));
      else setError(t('errors.saveFailed'));
    } finally {
      setSaving(false);
    }
  };

  const allSymptomDefs = symptomsForCategory(category);
  const extraSymptomCodes = Object.keys(draft.symptoms).filter((c) => !allSymptomDefs.some((d) => d.code === c));

  return (
    <Screen footer={
      <View style={{ gap: space.sm }}>
        {unconfirmed > 0 ? <Text style={{ color: palette.high, fontWeight: '700', textAlign: 'center' }}>{t('confirm.unconfirmedCount', { count: unconfirmed })}</Text> : null}
        <BigButton label={t('confirm.saveVisit')} icon="content-save-check" loading={saving} onPress={save} />
      </View>
    }>
      <Card>
        <Text style={{ fontWeight: '800', fontSize: 18 }}>{patient.fullName}</Text>
        <Text style={{ color: palette.textMuted }}>{t(`visit.types.${visit.visitType}`)} · {visit.visitDate}</Text>
      </Card>
      {mock ? <Notice tone="danger" icon="test-tube" text={t('record.mockBanner')} /> : null}

      {/* 1. Transcript */}
      <SectionTitle right={visit.status === 'DRAFT' ? <BigButton variant="ghost" icon="microphone" label={t('visit.voice')} onPress={() => router.replace(`/visit/${id}/record`)} /> : undefined}>
        {t('confirm.transcript')}
      </SectionTitle>
      {visit.originalTranscript && visit.originalTranscript !== transcript ? (
        <Card style={{ backgroundColor: palette.surfaceAlt }}>
          <Text style={{ fontWeight: '700', color: palette.textMuted }}>{t('confirm.original')}</Text>
          <Text style={{ fontSize: 16 }}>{visit.originalTranscript}</Text>
        </Card>
      ) : null}
      <Field label={t('confirm.editHint')} value={transcript} onChangeText={(v) => { setTranscript(v); setTranscriptConfirmed(false); }} multiline />
      {transcript.trim() ? (
        <>
          <CheckRow label={t('confirm.confirmTranscript')} checked={transcriptConfirmed} onToggle={() => setTranscriptConfirmed(!transcriptConfirmed)} />
          <BigButton icon="form-select" label={extracting ? t('confirm.extracting') : t('confirm.extract')} loading={extracting} onPress={runExtraction} />
        </>
      ) : null}
      {extractionInfo ? (
        <View style={{ marginTop: space.md }}>
          <Notice tone={extractionInfo.provider === 'local_rules' ? 'warning' : 'info'} icon={extractionInfo.provider === 'local_rules' ? 'cellphone-cog' : 'cloud-check'}
            text={`${t('confirm.extractedBy', { provider: extractionInfo.provider === 'local_rules' ? t('confirm.providerLocal') : t('confirm.providerCloud') })}. ${extractionInfo.provider === 'local_rules' ? t('confirm.localWarning') : t('extraction.cloudNotice')}`} />
          {extractionInfo.notices.filter((n) => /^(extraction\.(negatedSymptom|coughDurationUnknown|evidenceNotVerbatim|numberNotHeard|serverWarning)|confirm\.cloudUnavailable)/.test(n)).map((n, i) => {
            const [key, a, b] = n.split('|');
            const FIELD_LABEL: Record<string, string> = {
              bpSystolic: t('vitals.BP_SYSTOLIC'), bpDiastolic: t('vitals.BP_DIASTOLIC'), weightKg: t('vitals.WEIGHT_KG'),
              temperatureC: t('vitals.TEMPERATURE_C'), hemoglobin: t('vitals.HEMOGLOBIN_G_DL'), gestationalWeeks: t('vitals.GESTATION_WEEKS'),
              pregnancyMonth: t('confirm.pregnancyMonth'), nextFollowUpDate: t('confirm.followUp'), visitDate: t('visit.date'),
              patientName: t('confirm.name'),
            };
            const field = FIELD_LABEL[a] ?? a;
            return <Notice key={i} tone="warning" text={t(key, { keyword: b, field, message: b })} />;
          })}
        </View>
      ) : null}
      {draft.patientNameHeard?.status === 'mentioned' && draft.patientNameHeard.value &&
        !patient.fullName.toLowerCase().includes(String(draft.patientNameHeard.value).toLowerCase().split(' ')[0]) ? (
          <Notice tone="warning" text={`${t('confirm.name')}: “${draft.patientNameHeard.value}”. ${t('confirm.nameMismatch')}`} />
        ) : null}
      {draft.pregnancyMonth?.status === 'mentioned' ? (
        <Notice text={`${t('confirm.pregnancyMonth')}: ${draft.pregnancyMonth.value} — ${t('confirm.evidence', { text: draft.pregnancyMonth.evidence ?? '' })}`} />
      ) : null}

      {/* 2. Readings */}
      <SectionTitle>{t('confirm.readings')}</SectionTitle>
      {(Object.keys(draft.vitals) as VitalType[]).map((type) => (
        <ValueRow key={type} label={t(`vitals.${type}`)} d={draft.vitals[type]!} error={vitalErrors[type]}
          onEdit={(v) => setVital(type, editValue(draft.vitals[type]!, v))} onToggle={() => setVital(type, toggleConfirm(draft.vitals[type]!))} />
      ))}

      {/* 3. Symptoms / danger signs */}
      <SectionTitle>{t('confirm.symptoms')}</SectionTitle>
      {[...allSymptomDefs.map((d) => d.code), ...extraSymptomCodes].map((code) => {
        const s = draft.symptoms[code];
        const sub = s && !s.confirmed ? `${t('confirm.status.mentioned')} – ${t('confirm.needsConfirm')}${s.evidence ? ` · “${s.evidence}”` : ''}` : undefined;
        return (
          <View key={code} style={s && !s.confirmed ? { borderLeftWidth: 6, borderLeftColor: palette.high, borderRadius: radius.md } : undefined}>
            <CheckRow label={t(`symptoms.${code}`, { defaultValue: s?.label ?? code })} checked={!!s?.confirmed} sub={sub}
              onToggle={() => setDraft((d) => toggleSymptom(d!, code))} />
          </View>
        );
      })}

      {draft.medications.length ? (
        <>
          <SectionTitle>{t('confirm.medications')}</SectionTitle>
          <Card>{draft.medications.map((m) => <Text key={m} style={{ fontSize: 16 }}>💊 {m}</Text>)}</Card>
        </>
      ) : null}

      {/* 4. Follow-up and notes */}
      <SectionTitle>{t('confirm.followUp')}</SectionTitle>
      <ValueRow label={t('confirm.followUp')} d={draft.followUp} keyboard="default"
        onEdit={(v) => setDraft((d) => ({ ...d!, followUp: editValue(d!.followUp, v) }))} onToggle={() => setDraft((d) => ({ ...d!, followUp: toggleConfirm(d!.followUp) }))} />
      <Field label={`${t('confirm.referralNotes')} (${t('common.optional')})`} value={notes} onChangeText={setNotes} multiline />

      {/* 5. Live deterministic safety check */}
      <SectionTitle>{t('confirm.safetyTitle')}</SectionTitle>
      {safety.alerts.length === 0 ? <Notice tone="success" text={t('confirm.noAlerts')} /> : null}
      {safety.alerts.map((a) => (
        <AlertCard key={a.ruleId} severity={a.severity} instructionKey={a.instructionKey} ruleId={a.ruleId} ruleVersion={a.ruleVersion} unverifiedTriggers={a.unverifiedTriggers} />
      ))}
      {safety.missingMeasurements.map((m) => (
        <Notice key={m.id} tone="warning" icon="ruler" text={`${t('alerts.missing')}: ${resolveInstruction(m.instructionKey, i18n.language).text}`} />
      ))}
      <Notice text={t('alerts.professional')} icon="doctor" />

      <BigButton variant="secondary" icon="volume-high" label={t('confirm.readBack')} onPress={readBack} style={{ marginTop: space.sm }} />
      {error ? <View style={{ marginTop: space.md }}><Notice tone="danger" text={error} /></View> : null}
    </Screen>
  );
}
