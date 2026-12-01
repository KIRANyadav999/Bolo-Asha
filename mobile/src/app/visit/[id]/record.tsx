import React, { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import {
  RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus,
  useAudioRecorder, useAudioRecorderState,
} from 'expo-audio';
import { useApp, useSession } from '@/core/AppContext';
import { BigButton, Choice, Icon, Notice, Screen } from '@/components/ui';
import { LANGUAGES } from '@/core/i18n/languages';
import { getSpeechProvider } from '@/features/speech/providers';
import type { AudioItem } from '@/features/speech/audioService';
import type { TranscriptionOutcome } from '@/features/speech/SpeechProvider';
import { appConfig } from '@/core/config/appConfig';
import { palette, space } from '@/theme/theme';

/** Sarvam's synchronous REST endpoint accepts short clips (~30 s). Longer notes: record in parts or type. */
const MAX_RECORDING_MS = 30_000;

type Phase = 'idle' | 'denied' | 'recording' | 'recorded' | 'transcribing';

export default function RecordScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const { services } = useSession();
  const { speechLanguage, transcriptionMode, setSpeechPrefs, refresh } = useApp();
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recState = useAudioRecorderState(recorder, 250);
  const [phase, setPhase] = useState<Phase>('idle');
  const [audio, setAudio] = useState<AudioItem | null>(null);
  const [outcome, setOutcome] = useState<TranscriptionOutcome | null>(null);
  const [lang, setLang] = useState(speechLanguage);
  const player = useAudioPlayer(audio?.fileUri ?? null);
  const playerStatus = useAudioPlayerStatus(player);
  const stopping = useRef(false);

  const langConfig = LANGUAGES.find((l) => l.sarvamCode === lang);

  const start = async () => {
    const perm = await requestRecordingPermissionsAsync();
    if (!perm.granted) {
      setPhase('denied');
      return;
    }
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
    await recorder.prepareToRecordAsync();
    recorder.record();
    stopping.current = false;
    setOutcome(null);
    setPhase('recording');
  };

  const stop = async () => {
    if (stopping.current) return;
    stopping.current = true;
    const duration = recState.durationMillis;
    await recorder.stop();
    await setAudioModeAsync({ allowsRecording: false });
    if (!recorder.uri) return setPhase('idle');
    // Persist original audio locally BEFORE any network attempt.
    const saved = await services.audio.saveRecording(id, recorder.uri, duration, lang, transcriptionMode);
    setAudio(saved);
    setPhase('recorded');
    refresh();
  };

  useEffect(() => {
    if (phase === 'recording' && recState.durationMillis >= MAX_RECORDING_MS) stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recState.durationMillis, phase]);

  const transcribe = async () => {
    if (!audio) return;
    setPhase('transcribing');
    const r = await services.audio.transcribe(audio.id, getSpeechProvider());
    setOutcome(r);
    setPhase('recorded');
    if (r.status === 'success') {
      await services.visits.setTranscript(id, r.transcript, r.detectedLanguage ?? (lang === 'unknown' ? null : lang));
      refresh();
      router.replace(`/visit/${id}/confirm${r.isMock ? '?mock=1' : ''}`);
    }
  };

  const outcomeNotice = () => {
    if (!outcome) return null;
    switch (outcome.status) {
      case 'offline': return <Notice tone="warning" icon="wifi-off" text={t('record.queuedOffline')} />;
      case 'not_configured': return <Notice tone="warning" icon="server-off" text={t('record.notConfigured')} />;
      case 'unauthorized': return <Notice tone="warning" icon="account-key" text={t('record.sessionExpired')} />;
      case 'retryable_error': case 'permanent_error': case 'unavailable': return <Notice tone="danger" text={t('record.failed')} />;
      default: return null;
    }
  };

  const seconds = Math.floor(recState.durationMillis / 1000);
  const langOptions = [
    { value: 'unknown', label: t('settings.autoDetect') },
    ...LANGUAGES.filter((l) => ['te', 'hi', 'en'].includes(l.code)).map((l) => ({ value: l.sarvamCode, label: l.nativeName })),
    ...(lang !== 'unknown' && !['te-IN', 'hi-IN', 'en-IN'].includes(lang) && langConfig ? [{ value: lang, label: langConfig.nativeName }] : []),
  ];

  return (
    <Screen footer={<BigButton variant="secondary" icon="keyboard" label={t('record.typeInstead')} onPress={() => router.replace(`/visit/${id}/confirm`)} />}>
      {appConfig.enableMockSpeech ? <Notice tone="danger" icon="test-tube" text={t('record.mockBanner')} /> : null}
      <Choice label={t('record.language')} value={lang} options={langOptions}
        onChange={(v) => { setLang(v); setSpeechPrefs({ speechLanguage: v }); }} />
      {langConfig && langConfig.cloudSpeech !== 'supported' ? <Notice tone="warning" text={t('record.unsupportedLanguage')} /> : null}

      <View style={{ alignItems: 'center', marginVertical: space.xl, gap: space.md }}>
        <Pressable
          onPress={phase === 'recording' ? stop : start}
          disabled={phase === 'transcribing'}
          accessibilityRole="button"
          accessibilityLabel={phase === 'recording' ? t('record.recording') : t('record.tapToStart')}
          style={({ pressed }) => ({
            width: 168, height: 168, borderRadius: 84, alignItems: 'center', justifyContent: 'center',
            backgroundColor: phase === 'recording' ? palette.danger : palette.primary, opacity: pressed ? 0.85 : 1,
            borderWidth: 8, borderColor: phase === 'recording' ? palette.dangerSoft : '#CDEDE8',
          })}>
          <Icon name={phase === 'recording' ? 'stop' : 'microphone'} size={80} color="#fff" />
        </Pressable>
        <Text style={{ fontSize: 34, fontWeight: '800', fontVariant: ['tabular-nums'] }}>
          {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')} / 00:30
        </Text>
        <Text variant="titleSmall" style={{ textAlign: 'center' }}>{phase === 'recording' ? t('record.recording') : t('record.tapToStart')}</Text>
      </View>

      {phase === 'denied' ? (
        <View style={{ gap: space.sm }}>
          <Notice tone="danger" icon="microphone-off" text={t('record.permissionDenied')} />
          <BigButton variant="secondary" icon="cog" label={t('record.allow')} onPress={() => Linking.openSettings()} />
        </View>
      ) : null}

      {audio && phase !== 'recording' ? (
        <View style={{ gap: space.sm }}>
          <Notice tone="success" icon="content-save-check" text={t('record.savedLocally')} />
          <BigButton variant="secondary" icon={playerStatus.playing ? 'pause' : 'play'} label={playerStatus.playing ? t('record.pause') : t('record.play')}
            onPress={() => { if (playerStatus.playing) player.pause(); else { player.seekTo(0); player.play(); } }} />
          <BigButton icon="text-recognition" label={phase === 'transcribing' ? t('record.transcribing') : t('record.send')} loading={phase === 'transcribing'} onPress={transcribe} />
          {outcomeNotice()}
        </View>
      ) : (
        phase === 'idle' ? <Notice text={t('record.permissionNeeded')} icon="microphone" /> : null
      )}
    </Screen>
  );
}
