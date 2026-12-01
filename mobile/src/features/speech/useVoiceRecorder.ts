/**
 * Shared recording logic (expo-audio): permission, start/stop, live timer and the 30 s cap of
 * Sarvam's synchronous speech-to-text endpoint. UI components only render state.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  RecordingPresets, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder, useAudioRecorderState,
} from 'expo-audio';

export const MAX_RECORDING_MS = 30_000;

export type RecorderPhase = 'idle' | 'recording' | 'stopping' | 'denied' | 'error';

export interface FinishedRecording {
  uri: string;
  durationMs: number;
}

export function useVoiceRecorder(onFinished: (r: FinishedRecording) => void | Promise<void>) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const state = useAudioRecorderState(recorder, 250);
  const [phase, setPhase] = useState<RecorderPhase>('idle');
  const busy = useRef(false);
  const finishedRef = useRef(onFinished);
  finishedRef.current = onFinished;

  const start = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setPhase('denied');
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setPhase('recording');
    } catch {
      setPhase('error');
    } finally {
      busy.current = false;
    }
  }, [recorder]);

  const stop = useCallback(async () => {
    if (busy.current || phase !== 'recording') return;
    busy.current = true;
    setPhase('stopping');
    const durationMs = state.durationMillis;
    try {
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
      const uri = recorder.uri;
      setPhase('idle');
      if (uri) await finishedRef.current({ uri, durationMs });
    } catch {
      setPhase('error');
    } finally {
      busy.current = false;
    }
  }, [recorder, phase, state.durationMillis]);

  // Auto-stop at the provider limit so nothing recorded is lost.
  useEffect(() => {
    if (phase === 'recording' && state.durationMillis >= MAX_RECORDING_MS) stop();
  }, [phase, state.durationMillis, stop]);

  return { phase, durationMs: state.durationMillis, start, stop, toggle: phase === 'recording' ? stop : start };
}

export function formatClock(ms: number) {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
