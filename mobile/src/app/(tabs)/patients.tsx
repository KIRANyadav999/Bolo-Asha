import React, { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useLoader, useSession } from '@/core/AppContext';
import { BigButton, EmptyState, Field, Loading, Screen } from '@/components/ui';
import { PatientCard } from '@/components/PatientCard';
import { space } from '@/theme/theme';

export default function Patients() {
  const { t } = useTranslation();
  const { services, worker } = useSession();
  const [q, setQ] = useState('');
  const { data, loading } = useLoader(() => services.patients.list(worker.id, q), [q, worker.id]);
  return (
    <Screen footer={<BigButton label={t('patients.register')} icon="account-plus" onPress={() => router.push('/patient/new')} />}>
      <Field label={t('common.search')} value={q} onChangeText={setQ} placeholder={t('patients.search')} />
      {loading && !data ? <Loading /> : null}
      {data && data.length === 0 ? <EmptyState icon="account-search" text={t('patients.empty')} /> : null}
      <View style={{ gap: space.xs }}>
        {data?.map((p) => (
          <PatientCard key={p.id} name={p.fullName} category={p.category} village={p.village} ageYears={p.ageYears}
            lastVisitDate={p.lastVisitDate} openAlerts={p.openAlerts} onPress={() => router.push(`/patient/${p.id}`)} />
        ))}
      </View>
    </Screen>
  );
}
