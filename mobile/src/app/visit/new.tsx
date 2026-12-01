import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from 'react-native-paper';
import { router, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useLoader, useSession } from '@/core/AppContext';
import { Choice, Field, Icon, Loading, Screen, SectionTitle } from '@/components/ui';
import { PatientCard } from '@/components/PatientCard';
import { DEFAULT_VISIT_TYPE } from '@/features/visits/visitService';
import type { VisitType } from '@/domain/types';
import { isValidISODate, todayISO } from '@/core/utils/dates';
import { palette, radius, space } from '@/theme/theme';

/** Step 1 of recording a visit: choose patient, visit type and method (speak or type). */
export default function NewVisit() {
  const { t } = useTranslation();
  const { services, worker } = useSession();
  const params = useLocalSearchParams<{ patientId?: string }>();
  const [patientId, setPatientId] = useState<string | null>(params.patientId ?? null);
  const [q, setQ] = useState('');
  const [visitType, setVisitType] = useState<VisitType | null>(null);
  const [date, setDate] = useState(todayISO());
  const [busy, setBusy] = useState(false);
  const { data: patients } = useLoader(() => services.patients.list(worker.id, q), [q]);
  const patient = patients?.find((p) => p.id === patientId) ?? null;
  const type = visitType ?? (patient ? DEFAULT_VISIT_TYPE[patient.category] : 'GENERAL');

  const start = async (method: 'voice' | 'manual') => {
    if (!patient || busy || !isValidISODate(date)) return;
    setBusy(true);
    try {
      const v = await services.visits.startDraft(patient.id, worker.id, type, date);
      router.replace(method === 'voice' ? `/visit/${v.id}/record` : `/visit/${v.id}/confirm`);
    } finally {
      setBusy(false);
    }
  };

  if (!patients) return <Loading />;

  if (!patient) {
    return (
      <Screen>
        <SectionTitle>{t('visit.selectPatient')}</SectionTitle>
        <Field label={t('common.search')} value={q} onChangeText={setQ} placeholder={t('patients.search')} />
        {patients.map((p) => (
          <PatientCard key={p.id} name={p.fullName} category={p.category} village={p.village} ageYears={p.ageYears} onPress={() => setPatientId(p.id)} />
        ))}
      </Screen>
    );
  }

  const types: VisitType[] = ['ANC', 'PNC', 'NEWBORN', 'TB_FOLLOWUP', 'GENERAL'];
  return (
    <Screen>
      <PatientCard name={patient.fullName} category={patient.category} village={patient.village} ageYears={patient.ageYears}
        onPress={() => (params.patientId ? undefined : setPatientId(null))} />
      <Choice label={t('visit.visitType')} value={type} onChange={setVisitType} options={types.map((v) => ({ value: v, label: t(`visit.types.${v}`) }))} />
      <Field label={t('visit.date')} value={date} onChangeText={setDate} error={isValidISODate(date) ? null : t('errors.invalidDate')} />
      <SectionTitle>{t('visit.chooseMethod')}</SectionTitle>
      <View style={{ gap: space.md }}>
        {[
          { m: 'voice' as const, icon: 'microphone' as const, title: t('visit.voice'), hint: t('visit.voiceHint'), bg: palette.primary, fg: '#fff' },
          { m: 'manual' as const, icon: 'form-select' as const, title: t('visit.manual'), hint: t('visit.manualHint'), bg: palette.surface, fg: palette.primary },
        ].map((o) => (
          <Pressable key={o.m} onPress={() => start(o.m)} accessibilityRole="button" accessibilityLabel={o.title} accessibilityHint={o.hint} disabled={busy}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.xl, borderRadius: radius.lg,
              backgroundColor: o.bg, borderWidth: 2, borderColor: palette.primary, opacity: pressed || busy ? 0.8 : 1 })}>
            <Icon name={o.icon} size={44} color={o.fg} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: o.fg, fontSize: 22, fontWeight: '800' }}>{o.title}</Text>
              <Text style={{ color: o.fg, fontSize: 15, opacity: 0.9 }}>{o.hint}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </Screen>
  );
}
