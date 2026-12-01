import React, { useState } from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useApp } from '@/core/AppContext';
import { BigButton, Field, Icon, Notice, Screen } from '@/components/ui';
import { appConfig } from '@/core/config/appConfig';
import { palette, space } from '@/theme/theme';

export default function Login() {
  const { t } = useTranslation();
  const { services, onSignedIn, online } = useApp();
  const [code, setCode] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!services) return;
    setBusy(true);
    setError(null);
    const r = await services.auth.login(code, pin);
    setBusy(false);
    if (!r.ok) {
      setError(r.error === 'locked' ? t('login.locked', { seconds: r.retryAfterSec }) : r.error === 'validation' ? t(r.message ?? 'errors.generic') : t('login.invalid'));
      return;
    }
    onSignedIn(r.worker, r.mode === 'online');
    router.replace('/(tabs)');
  };

  return (
    <Screen footer={<BigButton label={t('login.signIn')} icon="login" loading={busy} onPress={submit} />}>
      <View style={{ alignItems: 'center', marginVertical: space.xl }}>
        <Icon name="card-account-details-outline" size={64} color={palette.primary} />
      </View>
      <Field label={t('login.workerCode')} value={code} onChangeText={setCode} autoCapitalize="characters" placeholder="ASHA-…" />
      <Field label={t('login.pin')} value={pin} onChangeText={(v) => setPin(v.replace(/\D/g, ''))} keyboardType="number-pad" secure maxLength={6} />
      {error ? <Notice text={error} tone="danger" /> : null}
      <Notice text={t('login.demoHint')} icon="flask-outline" />
      {!appConfig.apiBaseUrl || !online ? <Text style={{ color: palette.textMuted, textAlign: 'center' }}>{t('login.offlineSignIn')}</Text> : null}
    </Screen>
  );
}
