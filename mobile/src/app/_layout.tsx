import '@/core/i18n';
import '@/features/sync/backgroundSync'; // defines the background task at module scope
import React from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { PaperProvider } from 'react-native-paper';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { I18nextProvider, useTranslation } from 'react-i18next';
import i18n from '@/core/i18n';
import { AppProvider, useApp } from '@/core/AppContext';
import { theme, palette } from '@/theme/theme';
import { EmptyState, Loading } from '@/components/ui';
import { PhoneFrame } from '@/components/PhoneFrame';

function RootStack() {
  const { ready, initError, worker } = useApp();
  const { t } = useTranslation();
  if (initError) return <EmptyState icon="database-alert" text={`${t('errors.generic')}\n${initError}`} />;
  if (!ready) return <Loading />;
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: palette.primary },
        headerTintColor: '#fff',
        headerTitleStyle: { fontWeight: '800', fontSize: 20 },
        contentStyle: { backgroundColor: palette.background },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="welcome" options={{ headerShown: false }} />
      <Stack.Screen name="language" options={{ title: t('language.title') }} />
      <Stack.Screen name="login" options={{ title: t('login.title') }} />
      {/* Everything below requires a signed-in worker; otherwise expo-router redirects to the anchor. */}
      <Stack.Protected guard={!!worker} redirectTo="/login">
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="patient/new" options={{ title: t('patientForm.titleNew') }} />
      <Stack.Screen name="patient/[id]/index" options={{ title: '' }} />
      <Stack.Screen name="patient/[id]/edit" options={{ title: t('patientForm.titleEdit') }} />
      <Stack.Screen name="visit/new" options={{ title: t('visit.title') }} />
      <Stack.Screen name="voice/[id]" options={{ title: t('voice.title') }} />
      <Stack.Screen name="visit/[id]/record" options={{ title: t('record.title') }} />
      <Stack.Screen name="visit/[id]/confirm" options={{ title: t('confirm.title') }} />
      <Stack.Screen name="visit/[id]/index" options={{ title: t('visit.detail') }} />
      <Stack.Screen name="alerts" options={{ title: t('alerts.title') }} />
      <Stack.Screen name="sync" options={{ title: t('sync.title') }} />
      <Stack.Screen name="settings" options={{ title: t('settings.title') }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <PhoneFrame>
    <SafeAreaProvider>
      <I18nextProvider i18n={i18n}>
        <PaperProvider theme={theme}>
          <AppProvider>
            <StatusBar style="light" />
            <RootStack />
          </AppProvider>
        </PaperProvider>
      </I18nextProvider>
    </SafeAreaProvider>
    </PhoneFrame>
  );
}
