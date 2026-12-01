import React from 'react';
import { Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useApp } from '@/core/AppContext';
import { LANGUAGES } from '@/core/i18n/languages';
import { Icon, Notice, Pill, Screen } from '@/components/ui';
import { palette, radius, space } from '@/theme/theme';

/** Language picker: native-script names, UI completeness and voice capability shown separately. */
export default function LanguageScreen() {
  const { t } = useTranslation();
  const { setLanguage, language, worker } = useApp();
  const { from } = useLocalSearchParams<{ from?: string }>();

  const choose = async (code: string) => {
    await setLanguage(code);
    if (from === 'settings' && router.canGoBack()) router.back();
    else router.replace(worker ? '/(tabs)' : '/login');
  };

  return (
    <Screen>
      <Text variant="bodyLarge" style={{ color: palette.textMuted, marginBottom: space.md }}>{t('language.subtitle')}</Text>
      <Notice text={t('language.offlineVoiceNote')} icon="microphone-off" />
      <View style={{ gap: space.sm }}>
        {LANGUAGES.map((l) => {
          const selected = l.code === language;
          const voice = l.cloudSpeech === 'supported' ? t('language.voiceSupported') : l.cloudSpeech === 'unverified' ? t('language.voiceUnverified') : t('language.voiceUnsupported');
          return (
            <Pressable key={l.code} onPress={() => choose(l.code)} accessibilityRole="radio" accessibilityState={{ selected }}
              accessibilityLabel={`${l.nativeName}, ${l.englishName}`}
              style={({ pressed }) => ({
                flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, borderRadius: radius.md,
                borderWidth: 2, borderColor: selected ? palette.primary : palette.border,
                backgroundColor: selected ? '#E3F3EF' : palette.surface, opacity: pressed ? 0.85 : 1, minHeight: 76,
              })}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 24, fontWeight: '700', writingDirection: l.rtl ? 'rtl' : 'ltr' }}>{l.nativeName}</Text>
                <Text style={{ color: palette.textMuted, fontSize: 15 }}>{l.englishName}{l.rtl ? ' · RTL' : ''}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginTop: space.xs }}>
                  <Pill icon="format-text" label={l.uiTranslation === 'complete' ? t('language.complete') : t('language.partial')}
                    color={l.uiTranslation === 'complete' ? palette.success : palette.info} bg={l.uiTranslation === 'complete' ? palette.successSoft : palette.infoSoft} />
                  <Pill icon="microphone" label={`${t('language.cloudVoice')}: ${voice}`}
                    color={l.cloudSpeech === 'supported' ? palette.success : palette.textMuted} bg={l.cloudSpeech === 'supported' ? palette.successSoft : palette.surfaceAlt} />
                </View>
                {l.fontWarning ? <Text style={{ color: palette.textMuted, fontSize: 13, marginTop: 2 }}>{t('language.fontWarning')}</Text> : null}
              </View>
              {selected ? <Icon name="check-circle" color={palette.primary} size={32} /> : null}
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}
