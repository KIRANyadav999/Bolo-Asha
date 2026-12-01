import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useApp, useLoader, useSession } from '@/core/AppContext';
import { BigButton, Card, Loading, Notice, Pill, Screen, SectionTitle } from '@/components/ui';
import { AlertCard } from '@/components/AlertCard';
import { VITAL_UNITS } from '@/features/visits/visitService';
import { formatDisplayDate } from '@/core/utils/dates';
import { palette, space } from '@/theme/theme';

const SOURCE_LABEL: Record<string, string> = { MANUAL: '✍️', VOICE_CLOUD: '🎙️☁️', VOICE_LOCAL: '🎙️📱', IMPORTED: '⬇️' };

export default function VisitDetail() {
  const { id, saved } = useLocalSearchParams<{ id: string; saved?: string }>();
  const { t, i18n } = useTranslation();
  const { services, worker } = useSession();
  const { refresh } = useApp();
  const { data } = useLoader(async () => {
    const visit = await services.visits.get(id);
    const patient = visit ? await services.patients.get(visit.patientId) : null;
    const details = await services.visits.details(id);
    const alerts = visit ? (await services.alerts.list(worker.id, { patientId: visit.patientId })).filter((a) => a.visitId === id) : [];
    const audio = await services.audio.latestForVisit(id);
    return { visit, patient, details, alerts, audio };
  }, [id]);
  if (!data) return <Loading />;
  const { visit, patient, details, alerts, audio } = data;
  if (!visit || !patient) return <Screen><Notice tone="danger" text={t('errors.notFound')} /></Screen>;

  return (
    <Screen footer={
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <BigButton style={{ flex: 1 }} variant="secondary" icon="pencil" label={t('common.edit')} onPress={() => router.push(`/visit/${id}/confirm`)} />
        <BigButton style={{ flex: 1 }} icon="check" label={t('visit.done')} onPress={() => (router.canGoBack() && !saved ? router.back() : router.replace('/(tabs)'))} />
      </View>
    }>
      {saved ? (
        <View style={{ gap: space.xs }}>
          <Notice tone="success" icon="check-decagram" text={t('visit.savedSuccess')} />
          <Notice icon="eye-check-outline" text={t('visit.reviewHint')} />
        </View>
      ) : visit.status === 'COMPLETED' ? <Notice tone="success" text={t('confirm.saved')} /> : null}
      <Card onPress={() => router.push(`/patient/${patient.id}`)}>
        <Text style={{ fontWeight: '800', fontSize: 19 }}>{patient.fullName}</Text>
        <Text style={{ color: palette.textMuted, fontSize: 16 }}>{t(`visit.types.${visit.visitType}`)} · {formatDisplayDate(visit.visitDate, i18n.language)}</Text>
        <View style={{ flexDirection: 'row', gap: space.xs, marginTop: space.sm }}>
          <Pill label={t(`visit.status.${visit.status}`)} />
          <Pill label={t(`sync.states.${visit.syncState}`)} color={visit.syncState === 'SYNCED' ? palette.success : palette.textMuted} />
          {audio ? <Pill icon="microphone" label={t(`sync.states.${audio.state}`)} /> : null}
        </View>
      </Card>

      {alerts.length ? <SectionTitle>{t('alerts.title')}</SectionTitle> : null}
      {alerts.map((a) => (
        <AlertCard key={a.id} severity={a.severity} instructionKey={a.messageKey} ruleId={a.ruleId} ruleVersion={a.ruleVersion}
          unverifiedTriggers={a.unverifiedTriggers} acknowledged={a.acknowledged} acknowledgedAt={a.acknowledgedAt}
          onAcknowledge={async () => { await services.alerts.acknowledge(a.id, worker.id); refresh(); }} />
      ))}

      <SectionTitle>{t('confirm.readings')}</SectionTitle>
      <Card>
        {details.vitals.length === 0 ? <Text style={{ color: palette.textMuted }}>{t('common.notRecorded')}</Text> : null}
        {details.vitals.map((v) => (
          <View key={v.id} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
            <Text style={{ fontSize: 16, flex: 1 }}>{t(`vitals.${v.type}`)}</Text>
            <Text style={{ fontSize: 18, fontWeight: '800' }}>{v.value} {VITAL_UNITS[v.type]} {SOURCE_LABEL[v.source]} {v.confirmed ? '✓' : '?'}</Text>
          </View>
        ))}
      </Card>

      <SectionTitle>{t('confirm.symptoms')}</SectionTitle>
      <Card>
        {details.symptoms.length === 0 ? <Text style={{ color: palette.textMuted }}>{t('common.notRecorded')}</Text> : null}
        {details.symptoms.map((s) => (
          <Text key={s.id} style={{ fontSize: 16, paddingVertical: 4 }}>• {t(`symptoms.${s.code}`, { defaultValue: s.code })} {SOURCE_LABEL[s.source]} {s.confirmed ? '✓' : '?'}</Text>
        ))}
      </Card>

      {visit.originalTranscript ? (
        <>
          <SectionTitle>{t('confirm.transcript')}</SectionTitle>
          <Card>
            <Text style={{ fontWeight: '700', color: palette.textMuted }}>{t('confirm.original')}</Text>
            <Text style={{ fontSize: 16 }}>{visit.originalTranscript}</Text>
            {visit.editedTranscript && visit.editedTranscript !== visit.originalTranscript ? (
              <>
                <Text style={{ fontWeight: '700', color: palette.textMuted, marginTop: space.sm }}>{t('common.edit')}</Text>
                <Text style={{ fontSize: 16 }}>{visit.editedTranscript}</Text>
              </>
            ) : null}
            {visit.transcriptConfirmed ? <Text style={{ color: palette.success, fontWeight: '700', marginTop: 4 }}>✓ {t('confirm.confirmTranscript')}</Text> : null}
          </Card>
        </>
      ) : null}
      {visit.notes ? <Card><Text style={{ fontSize: 16 }}>{visit.notes}</Text></Card> : null}
      <Text style={{ color: palette.textMuted, fontSize: 13 }}>✍️ = {t('visit.manual')} · 🎙️ = {t('visit.voice')} · ✓ = {t('confirm.confirmed')} · ? = {t('confirm.needsConfirm')}</Text>
    </Screen>
  );
}
