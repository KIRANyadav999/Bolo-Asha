/**
 * Voice visit processing (after recording from the home screen):
 *  1. voice note already saved on the phone
 *  2. speech → text (Sarvam via backend; queued if offline / not configured)
 *  3. details filled from the text (Sarvam LLM, or offline rules)
 *  4. worker picks the patient (best voice match first) → draft visit created → Check & confirm
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Text } from 'react-native-paper';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useApp, useLoader, useSession } from '@/core/AppContext';
import { BigButton, Card, Field, Icon, Loading, Notice, Pill, Screen, SectionTitle } from '@/components/ui';
import { PatientCard } from '@/components/PatientCard';
import { SessionBanner } from '@/components/SessionBanner';
import { getSpeechProvider } from '@/features/speech/providers';
import type { AudioItem } from '@/features/speech/audioService';
import { extractVisit } from '@/features/extraction/extractionService';
import { extractionCache } from '@/features/extraction/extractionCache';
import type { ExtractionResult } from '@/features/extraction/types';
import { rankPatients } from '@/features/patients/patientMatcher';
import { DEFAULT_VISIT_TYPE, DuplicateVisitError } from '@/features/visits/visitService';
import { applyExtraction, buildAutoSaveInput, emptyDraft } from '@/features/visits/confirmationModel';
import { todayISO } from '@/core/utils/dates';
import { palette, space } from '@/theme/theme';

type SttState = 'running' | 'done' | 'offline' | 'not_configured' | 'unauthorized' | 'failed';

function Step({ n, title, state, children }: { n: number; title: string; state: 'done' | 'running' | 'warn' | 'idle'; children?: React.ReactNode }) {
  const color = state === 'done' ? palette.success : state === 'warn' ? palette.high : state === 'running' ? palette.primary : palette.textMuted;
  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
        {state === 'running' ? <ActivityIndicator color={palette.primary} /> : (
          <Icon name={state === 'done' ? 'check-circle' : state === 'warn' ? 'alert-circle' : 'numeric-' + n + '-circle-outline' as any} color={color} size={28} />
        )}
        <Text style={{ fontSize: 18, fontWeight: '800', color: palette.text, flex: 1 }}>{title}</Text>
      </View>
      {children ? <View style={{ marginTop: space.sm }}>{children}</View> : null}
    </Card>
  );
}

export default function VoiceVisit() {
  const { id, patientId: newPatientId } = useLocalSearchParams<{ id: string; patientId?: string }>();
  const { t } = useTranslation();
  const { services, worker } = useSession();
  const { refresh, syncNow, online } = useApp();

  const [audio, setAudio] = useState<AudioItem | null>(null);
  const [stt, setStt] = useState<SttState>('running');
  const [transcript, setTranscript] = useState('');
  const [extracting, setExtracting] = useState(false);
  const [extraction, setExtraction] = useState<ExtractionResult | null>(null);
  const [selected, setSelected] = useState<string | null>(newPatientId ?? null);
  const autoMatched = useRef(!!newPatientId);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const player = useAudioPlayer(audio?.fileUri ?? null);
  const playing = useAudioPlayerStatus(player).playing;
  const { data: patients } = useLoader(() => services.patients.list(worker.id, ''), [worker.id]);

  const run = async () => {
    const a = await services.audio.get(id);
    setAudio(a);
    if (!a) return;
    let text = a.transcript ?? '';
    if (!text) {
      setStt('running');
      const r = await services.audio.transcribe(a.id, getSpeechProvider());
      if (r.status === 'success') text = r.transcript;
      else {
        setStt(r.status === 'offline' ? 'offline' : r.status === 'not_configured' ? 'not_configured' : r.status === 'unauthorized' ? 'unauthorized' : 'failed');
        refresh();
        return;
      }
    }
    setTranscript(text);
    setStt('done');
    setExtracting(true);
    try {
      const lang = a.detectedLanguage ?? (a.languageCode === 'unknown' ? 'en-IN' : a.languageCode);
      setExtraction(await extractVisit({ transcript: text, languageCode: lang, today: todayISO() }));
    } finally {
      setExtracting(false);
      refresh();
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const heardName = extraction?.record.patientName.status === 'mentioned' ? String(extraction.record.patientName.value ?? '') : null;
  const ranked = useMemo(() => {
    const list = (patients ?? []).filter((p) => !q || `${p.fullName} ${p.village}`.toLowerCase().includes(q.toLowerCase()));
    return rankPatients(list, heardName, transcript);
  }, [patients, q, heardName, transcript]);

  // Pre-select the clear best voice match (worker can change it).
  useEffect(() => {
    if (!selected && ranked[0] && ranked[0].score >= 2 && (ranked[1]?.score ?? 0) < ranked[0].score) {
      autoMatched.current = true;
      setSelected(ranked[0].patient.id);
    }
  }, [ranked, selected]);

  const [saveError, setSaveError] = useState<string | null>(null);
  const saving = useRef(false);

  /**
   * Creates the visit for the chosen patient and, when we have text, fills and SAVES it automatically,
   * then opens the saved visit for review. Without text (offline / not signed in) it opens the editable
   * form instead — the voice note stays queued and is converted later.
   */
  const saveFor = async (patientId: string) => {
    const patient = patients?.find((p) => p.id === patientId);
    if (!patient || !audio || saving.current) return;
    saving.current = true;
    setBusy(true);
    setSaveError(null);
    try {
      const lang = audio.detectedLanguage ?? (audio.languageCode === 'unknown' ? null : audio.languageCode);
      const visit = await services.visits.startDraft(patient.id, worker.id, DEFAULT_VISIT_TYPE[patient.category], todayISO());
      await services.audio.attachToVisit(audio.id, visit.id);
      if (!transcript) {
        refresh();
        router.replace(`/visit/${visit.id}/confirm`);
        return;
      }
      await services.visits.setTranscript(visit.id, transcript, lang);
      const draft = extraction ? applyExtraction(emptyDraft(patient.category), extraction, patient.category) : emptyDraft(patient.category);
      try {
        await services.visits.complete(
          buildAutoSaveInput({ visitId: visit.id, patientId: patient.id, visitDate: visit.visitDate, visitType: visit.visitType, transcript, language: lang, draft }),
          worker.id,
        );
        refresh();
        router.replace(`/visit/${visit.id}?saved=1`);
        if (online) syncNow(); // upload right away; stays queued if this fails
      } catch (e) {
        // e.g. this patient already has a visit of this type today: let the worker decide on the form.
        if (extraction) extractionCache.set(visit.id, extraction);
        refresh();
        router.replace(`/visit/${visit.id}/confirm`);
        if (!(e instanceof DuplicateVisitError)) console.warn('Auto-save failed, opened the form instead', e);
      }
    } catch {
      setSaveError(t('errors.saveFailed'));
      saving.current = false;
    } finally {
      setBusy(false);
    }
  };

  // Auto-save as soon as text + form filling are done and the patient was clearly recognised.
  useEffect(() => {
    if (stt === 'done' && !extracting && selected && autoMatched.current) saveFor(selected);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stt, extracting, selected]);

  const choose = (patientId: string) => {
    setSelected(patientId);
    if (stt === 'done' && !extracting) saveFor(patientId);
  };

  if (!audio && stt === 'running') return <Loading />;
  if (!audio) return <Screen><Notice tone="danger" text={t('errors.notFound')} /></Screen>;

  const r = extraction?.record;
  const chips: string[] = [];
  if (r) {
    if (r.bpSystolic.value !== null && r.bpDiastolic.value !== null) chips.push(`${t('vitals.bp')} ${r.bpSystolic.value}/${r.bpDiastolic.value}`);
    if (r.weightKg.value !== null) chips.push(`${t('vitals.WEIGHT_KG')}: ${r.weightKg.value}`);
    if (r.temperatureC.value !== null) chips.push(`${t('vitals.TEMPERATURE_C')}: ${r.temperatureC.value}`);
    if (r.hemoglobin.value !== null) chips.push(`${t('vitals.HEMOGLOBIN_G_DL')}: ${r.hemoglobin.value}`);
    if (r.pregnancyMonth.value !== null) chips.push(`${t('confirm.pregnancyMonth')}: ${r.pregnancyMonth.value}`);
    for (const s of r.symptoms) chips.push(t(`symptoms.${s.code}`, { defaultValue: s.label ?? s.code }));
  }

  return (
    <Screen footer={
      busy ? (
        <BigButton icon="content-save" label={t('voice.saving')} loading onPress={() => undefined} />
      ) : selected && stt === 'done' && !extracting ? (
        <BigButton icon="content-save" label={t('confirm.saveVisit')} onPress={() => saveFor(selected)} />
      ) : stt !== 'done' && stt !== 'running' ? (
        <BigButton icon="clipboard-edit" label={selected ? t('voice.continue') : t('voice.pickPatient')} disabled={!selected} onPress={() => selected && saveFor(selected)} />
      ) : (
        <Text style={{ textAlign: 'center', fontWeight: '700', color: palette.textMuted, fontSize: 16 }}>{t('voice.tapToSave')}</Text>
      )
    }>
      {saveError ? <Notice tone="danger" text={saveError} /> : null}
      <Step n={1} title={t('voice.saved')} state="done">
        <BigButton variant="secondary" icon={playing ? 'pause' : 'play'} label={playing ? t('record.pause') : t('record.play')}
          onPress={() => { if (playing) player.pause(); else { player.seekTo(0); player.play(); } }} />
      </Step>

      <Step n={2} title={t('voice.stt')} state={stt === 'done' ? 'done' : stt === 'running' ? 'running' : 'warn'}>
        {stt === 'running' ? <Text style={{ color: palette.textMuted }}>{t('record.transcribing')}</Text> : null}
        {stt === 'done' ? <Text style={{ fontSize: 17, lineHeight: 25 }}>“{transcript}”</Text> : null}
        {stt === 'offline' ? <Notice tone="warning" icon="wifi-off" text={t('record.queuedOffline')} /> : null}
        {stt === 'not_configured' ? <Notice tone="warning" icon="server-off" text={t('record.notConfigured')} /> : null}
        {stt === 'unauthorized' ? <SessionBanner /> : null}
        {stt === 'failed' ? <Notice tone="danger" text={t('record.failed')} /> : null}
        {stt !== 'done' && stt !== 'running' ? <BigButton variant="ghost" icon="refresh" label={t('voice.retry')} onPress={() => { started.current = true; run(); }} /> : null}
      </Step>

      {stt === 'done' ? (
        <Step n={3} title={t('voice.details')} state={extracting ? 'running' : 'done'}>
          {extracting ? <Text style={{ color: palette.textMuted }}>{t('confirm.extracting')}</Text> : null}
          {!extracting && chips.length === 0 ? <Text style={{ color: palette.textMuted }}>{t('voice.noDetails')}</Text> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
            {chips.map((c) => <Pill key={c} label={c} color={palette.primaryDark} bg="#DDF0EC" />)}
          </View>
          {extraction ? (
            <Text style={{ color: palette.textMuted, marginTop: space.sm, fontSize: 14 }}>
              {t('confirm.extractedBy', { provider: extraction.provider === 'local_rules' ? t('confirm.providerLocal') : t('confirm.providerCloud') })}
            </Text>
          ) : null}
        </Step>
      ) : null}

      <SectionTitle>{t('voice.patient')}</SectionTitle>
      {heardName ? <Notice icon="account-voice" text={t('voice.heardName', { name: heardName })} /> : null}
      <Field label={t('voice.search')} value={q} onChangeText={setQ} placeholder={t('patients.search')} />
      {ranked.slice(0, 6).map(({ patient: p, score }) => (
        <View key={p.id} style={p.id === selected ? { borderWidth: 3, borderColor: palette.primary, borderRadius: 22, marginBottom: space.sm } : undefined}>
          {score >= 2 && p.id === ranked[0].patient.id ? <View style={{ paddingHorizontal: space.md, paddingTop: space.sm }}><Pill icon="account-check" label={t('voice.matched')} color={palette.success} bg={palette.successSoft} /></View> : null}
          <PatientCard name={p.fullName} category={p.category} village={p.village} ageYears={p.ageYears} onPress={() => choose(p.id)} />
        </View>
      ))}
      <BigButton variant="secondary" icon="account-plus" label={t('voice.newPatient')}
        onPress={() => router.push(`/patient/new?name=${encodeURIComponent(heardName ?? '')}&returnTo=${encodeURIComponent(`/voice/${id}`)}`)} />
    </Screen>
  );
}
