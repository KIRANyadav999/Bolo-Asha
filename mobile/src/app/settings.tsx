import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useApp } from '@/core/AppContext';
import { BigButton, Card, Choice, Notice, Screen, SectionTitle } from '@/components/ui';
import { getLanguage, LANGUAGES, TRANSCRIPTION_MODES, type TranscriptionMode } from '@/core/i18n/languages';
import { appConfig } from '@/core/config/appConfig';
import { palette, space } from '@/theme/theme';

export default function Settings() {
  const { t } = useTranslation();
  const { language, speechLanguage, transcriptionMode, setSpeechPrefs, logout } = useApp();
  const l = getLanguage(language);
  const speechOptions = [
    { value: 'unknown', label: t('settings.autoDetect') },
    ...LANGUAGES.filter((x) => x.cloudSpeech !== 'unsupported').map((x) => ({ value: x.sarvamCode, label: x.nativeName })),
  ];
  return (
    <Screen>
      <SectionTitle>{t('settings.language')}</SectionTitle>
      <Card onPress={() => router.push('/language?from=settings')} accessibilityLabel={t('settings.language')}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <Text style={{ fontSize: 22, fontWeight: '800' }}>{l.nativeName}</Text>
            <Text style={{ color: palette.textMuted }}>{l.englishName}</Text>
          </View>
          <Text style={{ color: palette.primary, fontWeight: '800', fontSize: 16 }}>{t('common.edit')} ›</Text>
        </View>
      </Card>

      <SectionTitle>{t('settings.speechLanguage')}</SectionTitle>
      <Choice value={speechLanguage} onChange={(v) => setSpeechPrefs({ speechLanguage: v })} options={speechOptions} />
      <Notice icon="wifi" text={t('language.offlineVoiceNote')} />

      <SectionTitle>{t('settings.transcriptionMode')}</SectionTitle>
      <Choice value={transcriptionMode} onChange={(v: TranscriptionMode) => setSpeechPrefs({ transcriptionMode: v })}
        options={TRANSCRIPTION_MODES.map((m) => ({ value: m, label: t(`settings.modes.${m}`) }))} />

      <SectionTitle>{t('settings.server')}</SectionTitle>
      <Card><Text style={{ fontSize: 16 }}>{appConfig.apiBaseUrl ?? t('settings.serverNotSet')}</Text></Card>

      <SectionTitle>{t('settings.about')}</SectionTitle>
      <Card style={{ gap: space.xs }}>
        <Text style={{ fontSize: 16 }}>Bolo ASHA · {t('settings.version', { version: appConfig.appVersion })}</Text>
        <Text style={{ color: palette.textMuted }}>{t('settings.dataNotice')}</Text>
        <Text style={{ color: palette.textMuted }}>{t('alerts.demoProtocol')}</Text>
        <Text style={{ color: palette.textMuted }}>{t('common.fictionalData')}</Text>
      </Card>
      <BigButton variant="ghost" icon="logout" label={t('settings.logout')} onPress={logout} />
    </Screen>
  );
}
