import React from 'react';
import { Redirect, Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useApp } from '@/core/AppContext';
import { palette } from '@/theme/theme';

const icon = (name: React.ComponentProps<typeof MaterialCommunityIcons>['name']) =>
  ({ color }: { color: unknown }) => <MaterialCommunityIcons name={name} size={30} color={String(color)} />;

export default function TabsLayout() {
  const { t } = useTranslation();
  const { worker } = useApp();
  if (!worker) return <Redirect href="/login" />;
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: palette.primary },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '800', fontSize: 20 },
        tabBarActiveTintColor: palette.primary,
        tabBarInactiveTintColor: palette.textMuted,
        tabBarStyle: { height: 76, paddingTop: 6, paddingBottom: 10, borderTopColor: palette.border },
        tabBarLabelStyle: { fontSize: 13, fontWeight: '700' },
        sceneStyle: { backgroundColor: palette.background },
      }}
    >
      <Tabs.Screen name="index" options={{ title: t('nav.home'), headerTitle: t('common.appName'), tabBarIcon: icon('home-variant') }} />
      <Tabs.Screen name="patients" options={{ title: t('nav.patients'), tabBarIcon: icon('account-group') }} />
      <Tabs.Screen name="visits" options={{ title: t('nav.visits'), tabBarIcon: icon('clipboard-text-outline') }} />
      <Tabs.Screen name="followups" options={{ title: t('nav.followUps'), tabBarIcon: icon('calendar-clock') }} />
      <Tabs.Screen name="profile" options={{ title: t('nav.profile'), tabBarIcon: icon('account-circle') }} />
    </Tabs>
  );
}
