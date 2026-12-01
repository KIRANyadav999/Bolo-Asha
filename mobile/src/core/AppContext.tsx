/**
 * App-wide state: database/services readiness, signed-in worker, UI language (persisted),
 * connectivity, and a refresh counter screens use to reload after data changes.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, I18nManager } from 'react-native';
import { router } from 'expo-router';
import { getDb } from '@/core/db/client';
import { createServices, type Services } from '@/core/services';
import { SETTINGS } from '@/core/db/settingsRepository';
import { seedDemoData } from '@/core/db/seed';
import { appConfig } from '@/core/config/appConfig';
import { setAppLanguage } from '@/core/i18n';
import { DEFAULT_LANGUAGE, getLanguage, type TranscriptionMode } from '@/core/i18n/languages';
import { useIsOnline } from '@/core/network/network';
import type { ASHAWorker } from '@/domain/types';
import { runFullSync, type FullSyncResult } from '@/features/sync/syncService';
import { registerBackgroundSync } from '@/features/sync/backgroundSync';
import { apiRequest, onUnauthorized } from '@/core/api/apiClient';
import { isBackendConfigured } from '@/core/config/appConfig';
import { tokenStorage } from '@/core/security/secureStorage';
import { isOnline } from '@/core/network/network';

interface AppContextValue {
  ready: boolean;
  initError: string | null;
  services: Services | null;
  worker: ASHAWorker | null;
  language: string;
  languageChosen: boolean;
  speechLanguage: string; // Sarvam code or 'unknown'
  transcriptionMode: TranscriptionMode;
  online: boolean;
  refreshKey: number;
  syncing: boolean;
  lastSync: FullSyncResult | null;
  setLanguage(code: string): Promise<void>;
  setSpeechPrefs(p: { speechLanguage?: string; transcriptionMode?: TranscriptionMode }): Promise<void>;
  setWorker(w: ASHAWorker | null): void;
  /** Navigates to sign-in, then clears the session (safe to call from any screen). */
  logout(): Promise<void>;
  /** Last signed-in worker; lets screens that are unmounting after logout render without crashing. */
  lastWorker: ASHAWorker | null;
  /** Server rejected our token: recordings stay saved, but speech-to-text and sync need a new sign-in. */
  sessionExpired: boolean;
  /** Call after a successful sign-in: clears the expired flag and processes queued voice notes. */
  onSignedIn(w: ASHAWorker, online: boolean): void;
  refresh(): void;
  syncNow(): Promise<FullSyncResult | null>;
}

const Ctx = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [services, setServices] = useState<Services | null>(null);
  const [initError, setInitError] = useState<string | null>(null);
  const [worker, setWorker] = useState<ASHAWorker | null>(null);
  const [language, setLang] = useState(DEFAULT_LANGUAGE);
  const [languageChosen, setLanguageChosen] = useState(false);
  const [speechLanguage, setSpeechLanguage] = useState('unknown');
  const [transcriptionMode, setTranscriptionMode] = useState<TranscriptionMode>('codemix');
  const [refreshKey, setRefreshKey] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<FullSyncResult | null>(null);
  const online = useIsOnline();
  const lastWorker = useRef<ASHAWorker | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  if (worker) lastWorker.current = worker;
  const wasOnline = useRef(online);

  useEffect(() => {
    (async () => {
      try {
        const db = await getDb();
        const s = createServices(db);
        if (appConfig.seedDemoData) await seedDemoData(s);
        const lang = await s.settings.get(SETTINGS.language);
        if (lang) {
          setLang(lang);
          setLanguageChosen(true);
          await setAppLanguage(lang);
        }
        setSpeechLanguage((await s.settings.get(SETTINGS.speechLanguage)) ?? 'unknown');
        setTranscriptionMode(((await s.settings.get(SETTINGS.transcriptionMode)) as TranscriptionMode) ?? 'codemix');
        const current = await s.auth.currentWorker();
        setWorker(current);
        setServices(s);
        // Detect a stale session up front (e.g. server secret rotated) instead of failing at record time.
        if (current && isBackendConfigured() && (await isOnline())) {
          if (!(await tokenStorage.get())) setSessionExpired(true);
          else apiRequest('/workers/me').catch(() => undefined); // a 401 here fires onUnauthorized
        }
        registerBackgroundSync();
      } catch (e) {
        setInitError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, []);

  useEffect(() => onUnauthorized(() => setSessionExpired(true)), []);

  const syncNow = useCallback(async () => {
    if (!services) return null;
    setSyncing(true);
    try {
      const r = await runFullSync(services.db);
      setLastSync(r);
      return r;
    } finally {
      setSyncing(false);
      setRefreshKey((k) => k + 1);
    }
  }, [services]);

  // Sync when connectivity returns and when the app comes to the foreground.
  useEffect(() => {
    if (online && !wasOnline.current && services && worker) syncNow();
    wasOnline.current = online;
  }, [online, services, worker, syncNow]);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active' && services && worker) syncNow();
    });
    return () => sub.remove();
  }, [services, worker, syncNow]);

  const value = useMemo<AppContextValue>(
    () => ({
      ready: !!services,
      initError,
      services,
      worker,
      language,
      languageChosen,
      speechLanguage,
      transcriptionMode,
      online,
      refreshKey,
      syncing,
      lastSync,
      async setLanguage(code) {
        const l = getLanguage(code);
        await setAppLanguage(l.code);
        // Screen content mirrors immediately (see Screen). Native navigation chrome (header, tabs)
        // mirrors after the next app start — a React Native limitation of I18nManager.
        if (process.env.EXPO_OS !== 'web' && I18nManager.isRTL !== l.rtl) {
          I18nManager.allowRTL(l.rtl);
          I18nManager.forceRTL(l.rtl);
        }
        setLang(l.code);
        setLanguageChosen(true);
        await services?.settings.set(SETTINGS.language, l.code);
        // Speaking language stays on auto-detect: workers often speak a different language (or mix
        // languages) than the app text they read. They can fix it in Settings or on the record screen.
      },
      async setSpeechPrefs(p) {
        if (p.speechLanguage) {
          setSpeechLanguage(p.speechLanguage);
          await services?.settings.set(SETTINGS.speechLanguage, p.speechLanguage);
        }
        if (p.transcriptionMode) {
          setTranscriptionMode(p.transcriptionMode);
          await services?.settings.set(SETTINGS.transcriptionMode, p.transcriptionMode);
        }
      },
      setWorker,
      async logout() {
        router.replace('/login');
        await services?.auth.logout();
        setWorker(null);
      },
      lastWorker: lastWorker.current,
      sessionExpired,
      onSignedIn(w, wasOnline) {
        setWorker(w);
        if (wasOnline) {
          setSessionExpired(false);
          syncNow(); // pushes records and converts queued voice notes
        }
      },
      refresh: () => setRefreshKey((k) => k + 1),
      syncNow,
    }),
    [services, initError, worker, language, languageChosen, speechLanguage, transcriptionMode, online, refreshKey, syncing, lastSync, syncNow, sessionExpired],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
}

/** Services + worker for screens that are only reachable after sign-in. */
export function useSession() {
  const app = useApp();
  const worker = app.worker ?? app.lastWorker;
  if (!app.services || !worker) throw new Error('Not signed in');
  return { ...app, services: app.services, worker };
}

/** Re-runs an async loader whenever refreshKey or deps change. */
export function useLoader<T>(load: () => Promise<T>, deps: unknown[] = []): { data: T | null; loading: boolean; reload: () => void; error: string | null } {
  const { refreshKey } = useApp();
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setLoading(true);
    load()
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e) => alive && setError(e instanceof Error ? e.message : String(e)))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, tick, ...deps]);
  return { data, loading, error, reload: () => setTick((t) => t + 1) };
}
