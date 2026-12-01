import React, { useState } from 'react';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useApp, useLoader, useSession } from '@/core/AppContext';
import { Choice, EmptyState, Notice, Screen } from '@/components/ui';
import { AlertCard } from '@/components/AlertCard';

export default function Alerts() {
  const { t } = useTranslation();
  const { services, worker } = useSession();
  const { refresh } = useApp();
  const [tab, setTab] = useState<'open' | 'ack'>('open');
  const { data } = useLoader(() => services.alerts.list(worker.id, { acknowledged: tab === 'ack' }), [tab]);
  return (
    <Screen>
      <Notice text={t('alerts.professional')} icon="doctor" />
      <Choice value={tab} onChange={setTab} options={[{ value: 'open', label: t('alerts.open') }, { value: 'ack', label: t('alerts.acknowledgedList') }]} />
      {data && data.length === 0 ? <EmptyState icon="shield-check-outline" text={t('alerts.empty')} /> : null}
      {data?.map((a) => (
        <AlertCard key={a.id} severity={a.severity} instructionKey={a.messageKey} ruleId={a.ruleId} ruleVersion={a.ruleVersion}
          unverifiedTriggers={a.unverifiedTriggers} patientName={a.patientName} acknowledged={a.acknowledged} acknowledgedAt={a.acknowledgedAt}
          onPress={() => router.push(`/patient/${a.patientId}`)}
          onAcknowledge={async () => { await services.alerts.acknowledge(a.id, worker.id); refresh(); }} />
      ))}
    </Screen>
  );
}
