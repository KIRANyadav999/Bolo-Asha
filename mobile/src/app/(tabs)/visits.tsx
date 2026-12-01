import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useLoader, useSession } from '@/core/AppContext';
import { BigButton, Card, EmptyState, Icon, Pill, Screen, SectionTitle } from '@/components/ui';
import { formatDisplayDate } from '@/core/utils/dates';
import { palette, space } from '@/theme/theme';
import type { VisitListItem } from '@/features/visits/visitRepository';

export default function Visits() {
  const { t, i18n } = useTranslation();
  const { services, worker } = useSession();
  const { data } = useLoader(() => services.visits.listRecent(worker.id), [worker.id]);
  const { data: notes } = useLoader(() => services.audio.listUnassigned(), []);
  const drafts = (data ?? []).filter((v) => v.status === 'DRAFT');
  const done = (data ?? []).filter((v) => v.status === 'COMPLETED');

  const row = (v: VisitListItem) => (
    <Card key={v.id} onPress={() => router.push(v.status === 'DRAFT' ? `/visit/${v.id}/confirm` : `/visit/${v.id}`)} accessibilityLabel={`${v.patientName} ${t(`visit.types.${v.visitType}`)}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <Icon name={v.status === 'DRAFT' ? 'progress-pencil' : 'clipboard-check-outline'} color={v.status === 'DRAFT' ? palette.accent : palette.primary} size={30} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 18, fontWeight: '800' }}>{v.patientName}</Text>
          <Text style={{ color: palette.textMuted }}>{t(`visit.types.${v.visitType}`)} · {formatDisplayDate(v.visitDate, i18n.language)}</Text>
        </View>
        <Pill label={v.status === 'DRAFT' ? t('visit.continueDraft') : t(`sync.states.${v.syncState}`)}
          color={v.status === 'DRAFT' ? palette.accent : v.syncState === 'SYNCED' ? palette.success : palette.textMuted} />
      </View>
    </Card>
  );

  return (
    <Screen footer={<BigButton label={t('dashboard.recordVisit')} icon="microphone" onPress={() => router.push('/visit/new')} />}>
      {drafts.length || notes?.length ? <SectionTitle>{t('visit.drafts')}</SectionTitle> : null}
      {notes?.map((n) => (
        <Card key={n.id} onPress={() => router.push(`/voice/${n.id}`)} accessibilityLabel={t('voice.title')}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Icon name="microphone-message" color={palette.accent} size={30} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 18, fontWeight: '800' }}>{t('voice.title')}</Text>
              <Text style={{ color: palette.textMuted }} numberOfLines={1}>{n.transcript ?? `${n.createdAt.slice(0, 16).replace('T', ' ')} · ${t(`sync.states.${n.state}`)}`}</Text>
            </View>
            <Pill label={t('voice.pickPatient')} color={palette.accent} />
          </View>
        </Card>
      ))}
      {drafts.map(row)}
      <SectionTitle>{t('visit.recent')}</SectionTitle>
      {done.length === 0 ? <EmptyState icon="clipboard-text-outline" text={t('visit.empty')} /> : done.map(row)}
    </Screen>
  );
}
