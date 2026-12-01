import React from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useLoader, useSession } from '@/core/AppContext';
import { PatientForm } from '@/features/patients/PatientForm';
import { Loading } from '@/components/ui';

export default function EditPatient() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { services, worker, refresh } = useSession();
  const { data } = useLoader(async () => ({ p: await services.patients.get(id), preg: await services.patients.getActivePregnancy(id) }), [id]);
  if (!data) return <Loading />;
  return (
    <PatientForm
      initial={data.p}
      pregnancy={data.preg}
      onSubmit={async (p, preg) => {
        await services.patients.update(id, worker.id, p, preg);
        refresh();
        router.back();
      }}
    />
  );
}
