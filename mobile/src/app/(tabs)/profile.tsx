import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useSession } from '@/core/AppContext';
import { BigButton, Card, Icon, Screen } from '@/components/ui';
import { palette, space } from '@/theme/theme';

export default function Profile() {
  const { t } = useTranslation();
  const { worker, logout } = useSession();
  const rows: [string, string | null][] = [
    [t('profile.workerCode'), worker.workerCode],
    [t('profile.village'), worker.village],
    [t('profile.role'), worker.role],
  ];
  return (
    <Screen>
      <View style={{ alignItems: 'center', gap: space.sm, marginVertical: space.lg }}>
        <Icon name="account-circle" size={84} color={palette.primary} />
        <Text variant="titleLarge">{worker.name}</Text>
      </View>
      <Card>
        {rows.map(([k, v]) => (
          <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: space.sm }}>
            <Text style={{ color: palette.textMuted, fontSize: 16 }}>{k}</Text>
            <Text style={{ fontWeight: '700', fontSize: 16 }}>{v ?? '—'}</Text>
          </View>
        ))}
      </Card>
      <View style={{ gap: space.sm }}>
        <BigButton variant="secondary" icon="alert-decagram" label={t('profile.alerts')} onPress={() => router.push('/alerts')} />
        <BigButton variant="secondary" icon="cloud-sync" label={t('profile.syncStatus')} onPress={() => router.push('/sync')} />
        <BigButton variant="secondary" icon="cog" label={t('profile.settings')} onPress={() => router.push('/settings')} />
        <BigButton variant="ghost" icon="logout" label={t('settings.logout')} onPress={logout} />
      </View>
    </Screen>
  );
}
