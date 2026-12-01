import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { router } from 'expo-router';
import { useApp, useLoader, useSession } from '@/core/AppContext';
import { BigButton, Card, Icon, Notice, Pill, Screen, SectionTitle } from '@/components/ui';
import { SqliteSyncQueueStore } from '@/features/sync/syncQueueRepository';
import { SETTINGS } from '@/core/db/settingsRepository';
import { appConfig } from '@/core/config/appConfig';
import { SYNC_STATES, type SyncState } from '@/domain/types';
import { palette, space } from '@/theme/theme';

const STATE_COLOR: Partial<Record<SyncState, string>> = { FAILED: palette.danger, NEEDS_REVIEW: palette.high, SYNCED: palette.success, PENDING_UPLOAD: palette.info };

export default function SyncStatus() {
  const { t } = useTranslation();
  const { services } = useSession();
  const { online, syncing, syncNow, lastSync, logout } = useApp();
  const { data } = useLoader(async () => {
    const q = new SqliteSyncQueueStore(services.db);
    return {
      counts: await q.counts(),
      items: await q.list(30),
      audio: await services.audio.pendingCount(),
      lastSyncAt: await services.settings.get(SETTINGS.lastSyncAt),
    };
  });

  return (
    <Screen footer={<BigButton icon="cloud-sync" label={syncing ? t('sync.syncing') : t('sync.syncNow')} loading={syncing} disabled={!online || !appConfig.apiBaseUrl} onPress={syncNow} />}>
      <Card style={{ backgroundColor: online ? palette.successSoft : '#ECECEC' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
          <Icon name={online ? 'wifi' : 'wifi-off'} size={36} color={online ? palette.success : palette.offline} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', fontSize: 18 }}>{online ? t('sync.online') : t('sync.offline')}</Text>
            <Text style={{ color: palette.textMuted }}>{data?.lastSyncAt ? t('sync.lastSync', { time: data.lastSyncAt.slice(0, 16).replace('T', ' ') }) : t('sync.never')}</Text>
          </View>
        </View>
      </Card>
      {!appConfig.apiBaseUrl ? <Notice tone="warning" icon="server-off" text={t('sync.notConfigured')} /> : null}
      {lastSync?.reason === 'not_signed_in_online' ? (
        <View style={{ gap: space.sm, marginBottom: space.md }}>
          <Notice tone="warning" icon="account-key" text={t('sync.needsOnlineLogin')} />
          <BigButton variant="secondary" icon="login" label={t('sync.signInAgain')} onPress={logout} />
        </View>
      ) : lastSync && lastSync.status !== 'not_configured' ? (
        <Notice tone={lastSync.status === 'ok' ? 'success' : 'warning'}
          text={`${t('sync.result', { ok: lastSync.applied + lastSync.duplicates, failed: lastSync.failed, conflicts: lastSync.conflicts + lastSync.pullConflicts })}${lastSync.reason === 'offline' ? ` · ${t('sync.offline')}` : ''}`} />
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {data ? SYNC_STATES.filter((s) => data.counts[s] > 0).map((s) => (
          <Pill key={s} label={`${t(`sync.states.${s}`)}: ${data.counts[s]}`} color={STATE_COLOR[s] ?? palette.textMuted} />
        )) : null}
        {data ? <Pill icon="microphone" label={`${t('sync.audio')}: ${data.audio}`} color={palette.info} /> : null}
      </View>

      <SectionTitle>{t('sync.pending')}</SectionTitle>
      {data?.items.length === 0 ? <Notice tone="success" text={t('dashboard.allSynced')} /> : null}
      {data?.items.map((i) => (
        <Card key={i.id}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontWeight: '700', fontSize: 16 }}>{i.entityType} · {i.operation}</Text>
            <Pill label={t(`sync.states.${i.state}`)} color={STATE_COLOR[i.state] ?? palette.textMuted} />
          </View>
          <Text style={{ color: palette.textMuted, fontSize: 13 }}>{i.entityId.slice(0, 8)} · {t('sync.attempts', { count: i.attempts })}</Text>
          {i.state === 'FAILED' ? <Text style={{ color: palette.textMuted, fontSize: 13 }}>{t('sync.nextTry', { time: i.nextAttemptAt.slice(11, 16) })} · {i.lastError}</Text> : null}
          {i.state === 'NEEDS_REVIEW' ? <Text style={{ color: palette.high, fontSize: 13 }}>{t('sync.review')}</Text> : null}
        </Card>
      ))}
      <Notice icon="clock-outline" text={t('sync.background')} />
    </Screen>
  );
}
