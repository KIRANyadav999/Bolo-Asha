import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useApp } from '@/core/AppContext';
import { Icon } from './ui';
import { palette, radius, space } from '@/theme/theme';

/** Always-visible online/offline + pending sync indicator. Tapping opens the sync screen. */
export function ConnectivityBar({ pending }: { pending: number }) {
  const { t } = useTranslation();
  const { online, syncing } = useApp();
  const bg = online ? palette.successSoft : '#ECECEC';
  const fg = online ? palette.success : palette.offline;
  return (
    <Pressable onPress={() => router.push('/sync')} accessibilityRole="button" accessibilityLabel={`${online ? t('dashboard.online') : t('dashboard.offline')}. ${t('dashboard.pendingSync', { count: pending })}`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, backgroundColor: bg, borderRadius: radius.md, padding: space.md, marginBottom: space.md }}>
      <Icon name={online ? 'wifi' : 'wifi-off'} color={fg} size={24} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: fg, fontWeight: '800', fontSize: 16 }}>{online ? t('dashboard.online') : t('dashboard.offline')}</Text>
        <Text style={{ color: palette.textMuted, fontSize: 14 }}>
          {syncing ? t('sync.syncing') : pending > 0 ? t('dashboard.pendingSync', { count: pending }) : t('dashboard.allSynced')}
        </Text>
      </View>
      <Icon name={pending > 0 ? 'cloud-upload-outline' : 'cloud-check-outline'} color={fg} size={26} />
    </Pressable>
  );
}
