import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useApp, useLoader, useSession } from '@/core/AppContext';
import { BigButton, Card, EmptyState, Icon, Pill, Screen, SectionTitle } from '@/components/ui';
import { formatDisplayDate, todayISO } from '@/core/utils/dates';
import { palette, space } from '@/theme/theme';
import type { FollowUpListItem } from '@/features/alerts/alertRepository';

export default function FollowUps() {
  const { t, i18n } = useTranslation();
  const { services, worker } = useSession();
  const { refresh } = useApp();
  const { data } = useLoader(() => services.followUps.listPending(worker.id), [worker.id]);
  const today = todayISO();
  const groups = [
    { key: 'overdue', title: t('followups.overdue'), color: palette.danger, items: (data ?? []).filter((f) => f.dueDate < today) },
    { key: 'today', title: t('followups.dueToday'), color: palette.accent, items: (data ?? []).filter((f) => f.dueDate === today) },
    { key: 'upcoming', title: t('followups.upcoming'), color: palette.info, items: (data ?? []).filter((f) => f.dueDate > today) },
  ];
  const markDone = async (f: FollowUpListItem) => {
    await services.followUps.markDone(f.id, worker.id);
    refresh();
  };
  if (data && data.length === 0) return <Screen><EmptyState icon="calendar-check" text={t('followups.empty')} /></Screen>;
  return (
    <Screen>
      {groups.filter((g) => g.items.length).map((g) => (
        <View key={g.key}>
          <SectionTitle right={<Pill label={String(g.items.length)} color={g.color} />}>{g.title}</SectionTitle>
          {g.items.map((f) => (
            <Card key={f.id} onPress={() => router.push(`/patient/${f.patientId}`)} accessibilityLabel={`${f.patientName}, ${f.dueDate}`}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <Icon name="calendar-account" color={g.color} size={30} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 18, fontWeight: '800' }}>{f.patientName}</Text>
                  <Text style={{ color: palette.textMuted }}>{formatDisplayDate(f.dueDate, i18n.language)} · {f.village}</Text>
                  <Text style={{ color: palette.textMuted }}>{f.reason.includes('.') ? t(f.reason) : f.reason}</Text>
                </View>
              </View>
              <BigButton style={{ marginTop: space.md }} variant="secondary" icon="check" label={t('followups.markDone')} onPress={() => markDone(f)} />
            </Card>
          ))}
        </View>
      ))}
    </Screen>
  );
}
