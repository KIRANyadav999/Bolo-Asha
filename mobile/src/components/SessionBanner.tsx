import React from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useApp } from '@/core/AppContext';
import { BigButton, Notice } from './ui';
import { space } from '@/theme/theme';

/** Shown when the server rejected the sign-in token. Recordings stay saved; signing in again processes them. */
export function SessionBanner() {
  const { t } = useTranslation();
  const { sessionExpired, logout } = useApp();
  if (!sessionExpired) return null;
  return (
    <View style={{ gap: space.sm, marginBottom: space.md }}>
      <Notice tone="warning" icon="account-key" text={t('record.sessionExpired')} />
      <BigButton icon="login" label={t('sync.signInAgain')} onPress={logout} />
    </View>
  );
}
