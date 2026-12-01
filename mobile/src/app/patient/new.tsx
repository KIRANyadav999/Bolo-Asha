import React from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useSession } from '@/core/AppContext';
import { PatientForm } from '@/features/patients/PatientForm';

export default function NewPatient() {
  const { services, worker, refresh } = useSession();
  // From the voice flow: name heard in the recording, and where to return with the new patient.
  const { name, returnTo } = useLocalSearchParams<{ name?: string; returnTo?: string }>();
  return (
    <PatientForm
      initialName={name}
      onSubmit={async (p, preg) => {
        const created = await services.patients.register(worker.id, p, preg);
        refresh();
        if (returnTo && returnTo.startsWith('/voice/')) router.replace(`${returnTo}?patientId=${created.id}`);
        else router.replace(`/patient/${created.id}`);
      }}
    />
  );
}
