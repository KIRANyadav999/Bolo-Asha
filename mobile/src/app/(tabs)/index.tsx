import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useLoader, useSession } from '@/core/AppContext';
import { getDashboardStats } from '@/features/alerts/alertService';
import { ActionTile, Notice, Screen, SectionTitle, StatCard } from '@/components/ui';
import { AlertCard } from '@/components/AlertCard';
import { ConnectivityBar } from '@/components/ConnectivityBar';
import { RecordHero } from '@/components/RecordHero';
import { SessionBanner } from '@/components/SessionBanner';
import { palette, space } from '@/theme/theme';

export default function Dashboard() {
  const { t } = useTranslation();
  const { services, worker } = useSession();
  const { data: stats } = useLoader(() => getDashboardStats(services.db, worker.id), [worker.id]);
  const { data: urgent } = useLoader(() => services.alerts.list(worker.id, { acknowledged: false }), [worker.id]);
  const top = (urgent ?? []).filter((a) => a.severity === 'URGENT' || a.severity === 'HIGH').slice(0, 2);

  return (
    <Screen>
      <Text variant="titleMedium" style={{ marginBottom: space.sm }}>{t('dashboard.greeting', { name: worker.name })}</Text>
      <ConnectivityBar pending={stats?.pendingSync ?? 0} />
      <SessionBanner />

      {/* Main element: record a visit by voice */}
      <RecordHero />

      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <StatCard value={stats?.completedToday ?? '–'} label={t('dashboard.completedToday')} icon="check-circle-outline" color={palette.success} onPress={() => router.push('/(tabs)/visits')} />
        <StatCard value={stats?.drafts ?? '–'} label={t('dashboard.pendingVisits')} icon="progress-clock" color={palette.accent} onPress={() => router.push('/(tabs)/visits')} />
      </View>
      <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
        <StatCard value={stats?.followUpsDue7d ?? '–'} label={t('dashboard.upcomingFollowUps')} icon="calendar-clock" color={palette.info} onPress={() => router.push('/(tabs)/followups')} />
        <StatCard value={stats?.urgentAlerts ?? '–'} label={t('dashboard.urgentAlerts')} icon="alert-octagon" color={palette.danger}
          bg={(stats?.urgentAlerts ?? 0) > 0 ? palette.dangerSoft : palette.surface} onPress={() => router.push('/alerts')} />
      </View>

      <SectionTitle>{t('home.orUse')}</SectionTitle>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <ActionTile label={t('dashboard.registerPatient')} icon="account-plus" tone="accent" onPress={() => router.push('/patient/new')} />
        <ActionTile label={t('visit.manual')} icon="form-select" onPress={() => router.push('/visit/new')} />
      </View>

      <SectionTitle>{t('dashboard.urgentAlerts')}</SectionTitle>
      {top.length === 0 ? <Notice text={t('dashboard.noUrgent')} tone="success" /> : null}
      {top.map((a) => (
        <AlertCard key={a.id} severity={a.severity} instructionKey={a.messageKey} ruleId={a.ruleId} ruleVersion={a.ruleVersion}
          unverifiedTriggers={a.unverifiedTriggers} patientName={a.patientName} onPress={() => router.push(`/patient/${a.patientId}`)} />
      ))}
      <Text style={{ textAlign: 'center', color: palette.textMuted, marginTop: space.md }}>{t('common.fictionalData')}</Text>
    </Screen>
  );
}
