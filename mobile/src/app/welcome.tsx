import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { BigButton, Icon, Screen, Notice } from '@/components/ui';
import { palette, space, radius } from '@/theme/theme';

export default function Welcome() {
  const { t } = useTranslation();
  const points = [
    { icon: 'microphone' as const, text: t('welcome.point1') },
    { icon: 'wifi-off' as const, text: t('welcome.point2') },
    { icon: 'alert-decagram' as const, text: t('welcome.point3') },
  ];
  return (
    <Screen edges={['top', 'bottom']} footer={<BigButton label={t('welcome.getStarted')} icon="arrow-right" onPress={() => router.push('/language')} />}>
      <View style={{ alignItems: 'center', marginTop: space.xxl, gap: space.md }}>
        <View style={{ width: 120, height: 120, borderRadius: 60, backgroundColor: palette.primary, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="account-voice" size={68} color="#fff" />
        </View>
        <Text variant="headlineMedium" style={{ color: palette.primaryDark }} accessibilityRole="header">Bolo ASHA</Text>
        <Text variant="titleSmall" style={{ color: palette.accent }}>बोलो आशा · బోలో ఆశా</Text>
        <Text variant="titleMedium" style={{ textAlign: 'center', marginTop: space.md }}>{t('welcome.tagline')}</Text>
        <Text variant="bodyLarge" style={{ textAlign: 'center', color: palette.textMuted }}>{t('welcome.intro')}</Text>
      </View>
      <View style={{ marginTop: space.xl, gap: space.sm }}>
        {points.map((p) => (
          <View key={p.icon} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: palette.surface, padding: space.lg, borderRadius: radius.md }}>
            <Icon name={p.icon} size={30} color={palette.primary} />
            <Text variant="bodyLarge" style={{ flex: 1, fontWeight: '600' }}>{p.text}</Text>
          </View>
        ))}
      </View>
      <View style={{ marginTop: space.lg }}>
        <Notice text={t('common.fictionalData')} icon="flask-outline" />
      </View>
    </Screen>
  );
}
