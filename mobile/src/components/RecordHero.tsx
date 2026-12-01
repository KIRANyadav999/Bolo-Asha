/**
 * The main element of the home screen: one large microphone button.
 * Tap → record → tap again (or 30 s) → the voice note is saved on the phone immediately and the
 * worker is taken to the processing screen (speech-to-text, form filling, patient selection).
 */
import React, { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useApp, useSession } from '@/core/AppContext';
import { formatClock, MAX_RECORDING_MS, useVoiceRecorder } from '@/features/speech/useVoiceRecorder';
import { palette, radius, space } from '@/theme/theme';
import { BigButton, Icon, Notice } from './ui';

export function RecordHero() {
  const { t } = useTranslation();
  const { services } = useSession();
  const { speechLanguage, transcriptionMode, refresh } = useApp();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rec = useVoiceRecorder(async ({ uri, durationMs }) => {
    setSaving(true);
    try {
      // Saved to SQLite + app storage BEFORE any network call.
      const audio = await services.audio.saveRecording(null, uri, durationMs, speechLanguage, transcriptionMode);
      refresh();
      router.push(`/voice/${audio.id}`);
    } catch {
      setError(t('errors.saveFailed'));
    } finally {
      setSaving(false);
    }
  });

  const recording = rec.phase === 'recording';
  const progress = Math.min(1, rec.durationMs / MAX_RECORDING_MS);

  return (
    <View style={{ alignItems: 'center', backgroundColor: palette.surface, borderRadius: radius.lg, padding: space.xl, borderWidth: 1, borderColor: palette.border, marginBottom: space.md }}>
      <Text variant="titleMedium" style={{ textAlign: 'center', marginBottom: space.md }}>
        {recording ? t('home.listening') : t('home.speakTitle')}
      </Text>
      <Pressable
        onPress={rec.toggle}
        disabled={saving || rec.phase === 'stopping'}
        accessibilityRole="button"
        accessibilityLabel={recording ? t('record.recording') : t('home.tapToRecord')}
        style={({ pressed }) => ({
          width: 176, height: 176, borderRadius: 88, alignItems: 'center', justifyContent: 'center',
          backgroundColor: recording ? palette.danger : palette.primary,
          borderWidth: 10, borderColor: recording ? palette.dangerSoft : '#CDEDE8',
          transform: [{ scale: pressed ? 0.96 : 1 }],
        })}>
        <Icon name={recording ? 'stop' : 'microphone'} size={84} color="#fff" />
      </Pressable>
      <Text style={{ fontSize: 30, fontWeight: '800', marginTop: space.md, fontVariant: ['tabular-nums'], color: recording ? palette.danger : palette.text }}>
        {formatClock(rec.durationMs)} <Text style={{ fontSize: 18, color: palette.textMuted }}>/ 00:30</Text>
      </Text>
      {recording ? (
        <View style={{ width: '100%', height: 8, borderRadius: 4, backgroundColor: palette.surfaceAlt, marginTop: space.sm }}>
          <View style={{ width: `${progress * 100}%`, height: 8, borderRadius: 4, backgroundColor: palette.danger }} />
        </View>
      ) : null}
      <Text style={{ textAlign: 'center', color: palette.textMuted, fontSize: 16, marginTop: space.sm }}>
        {saving ? t('record.savedLocally') : recording ? t('record.recording') : t('home.hint')}
      </Text>
      {rec.phase === 'denied' ? (
        <View style={{ width: '100%', gap: space.sm, marginTop: space.md }}>
          <Notice tone="danger" icon="microphone-off" text={t('record.permissionDenied')} />
          <BigButton variant="secondary" icon="cog" label={t('record.allow')} onPress={() => Linking.openSettings()} />
        </View>
      ) : null}
      {rec.phase === 'error' || error ? <View style={{ width: '100%', marginTop: space.md }}><Notice tone="danger" text={error ?? t('home.micError')} /></View> : null}
    </View>
  );
}
