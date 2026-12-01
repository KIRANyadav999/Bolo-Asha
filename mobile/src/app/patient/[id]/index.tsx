import React from 'react';
import { Alert as RNAlert, Platform, View } from 'react-native';
import { Text } from 'react-native-paper';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useApp, useLoader, useSession } from '@/core/AppContext';
import { BigButton, Card, EmptyState, Icon, Loading, Pill, Screen, SectionTitle } from '@/components/ui';
import { AlertCard } from '@/components/AlertCard';
import { CATEGORY_ICON } from '@/components/PatientCard';
import { formatDisplayDate } from '@/core/utils/dates';
import { palette, space } from '@/theme/theme';

export default function PatientProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t, i18n } = useTranslation();
  const { services, worker } = useSession();
  const { refresh } = useApp();
  const { data } = useLoader(async () => ({
    patient: await services.patients.get(id),
    pregnancy: await services.patients.getActivePregnancy(id),
    visits: await services.visits.listForPatient(id),
    alerts: await services.alerts.list(worker.id, { patientId: id, acknowledged: false }),
    followUps: await services.followUps.listPending(worker.id, id),
  }), [id]);

  if (!data) return <Loading />;
  const { patient, pregnancy, visits, alerts, followUps } = data;
  if (!patient || patient.deletedAt) return <Screen><EmptyState icon="account-question" text={t('errors.notFound')} /></Screen>;

  const remove = () => {
    const go = async () => {
      await services.patients.softDelete(patient.id, worker.id);
      refresh();
      router.back();
    };
    if (Platform.OS === 'web') {
      if (window.confirm(t('patientProfile.deleteConfirm'))) go();
      return;
    }
    RNAlert.alert(t('patientProfile.deletePatient'), t('patientProfile.deleteConfirm'), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('common.confirm'), style: 'destructive', onPress: go },
    ]);
  };

  return (
    <Screen footer={<BigButton label={t('patientProfile.recordVisit')} icon="microphone" onPress={() => router.push(`/visit/new?patientId=${patient.id}`)} />}>
      <Stack.Screen options={{ title: patient.fullName }} />
      <Card>
        <View style={{ flexDirection: 'row', gap: space.md, alignItems: 'center' }}>
          <Icon name={CATEGORY_ICON[patient.category]} size={44} color={palette.primary} />
          <View style={{ flex: 1 }}>
            <Text variant="titleMedium">{patient.fullName}</Text>
            <Text style={{ color: palette.textMuted, fontSize: 16 }}>
              {t(`patients.category.${patient.category}`)}{patient.ageYears !== null ? ` · ${t('common.years', { count: patient.ageYears })}` : ''}
            </Text>
          </View>
          <Pill label={t(`sync.states.${patient.syncState}`)} color={patient.syncState === 'SYNCED' ? palette.success : palette.textMuted} />
        </View>
        <View style={{ marginTop: space.md, gap: 4 }}>
          <Text style={{ fontSize: 16 }}>{t('patientProfile.village')}: <Text style={{ fontWeight: '700' }}>{patient.village}</Text></Text>
          {patient.phone ? <Text style={{ fontSize: 16 }}>{t('patientProfile.phone')}: <Text style={{ fontWeight: '700' }}>{patient.phone}</Text></Text> : null}
          {patient.dateOfBirth ? <Text style={{ fontSize: 16 }}>{t('patientForm.dob').split(' (')[0]}: <Text style={{ fontWeight: '700' }}>{formatDisplayDate(patient.dateOfBirth, i18n.language)}</Text></Text> : null}
        </View>
        <BigButton style={{ marginTop: space.md }} variant="secondary" icon="pencil" label={t('patientProfile.edit')} onPress={() => router.push(`/patient/${patient.id}/edit`)} />
      </Card>

      {pregnancy ? (
        <Card style={{ backgroundColor: palette.accentSoft, borderColor: palette.accent }}>
          <Text variant="titleSmall" style={{ color: palette.accent }}>{t('patientProfile.pregnancy')}</Text>
          <Text style={{ fontSize: 16, marginTop: 4 }}>{t('patientProfile.lmp')}: {formatDisplayDate(pregnancy.lmpDate, i18n.language)} · {t('patientProfile.edd')}: {formatDisplayDate(pregnancy.eddDate, i18n.language)}</Text>
          {pregnancy.gravida ? <Text style={{ fontSize: 16 }}>G{pregnancy.gravida} P{pregnancy.parity ?? 0}</Text> : null}
          {pregnancy.highRisk ? <Pill label={t('patientProfile.highRisk')} color={palette.danger} bg={palette.dangerSoft} icon="alert" /> : null}
        </Card>
      ) : null}

      {alerts.length ? <SectionTitle>{t('patientProfile.alerts')}</SectionTitle> : null}
      {alerts.map((a) => (
        <AlertCard key={a.id} severity={a.severity} instructionKey={a.messageKey} ruleId={a.ruleId} ruleVersion={a.ruleVersion}
          unverifiedTriggers={a.unverifiedTriggers} onAcknowledge={async () => { await services.alerts.acknowledge(a.id, worker.id); refresh(); }} />
      ))}

      {followUps.length ? <SectionTitle>{t('patientProfile.followUps')}</SectionTitle> : null}
      {followUps.map((f) => (
        <Card key={f.id}><Text style={{ fontSize: 17 }}>📅 {formatDisplayDate(f.dueDate, i18n.language)} — {f.reason.includes('.') ? t(f.reason) : f.reason}</Text></Card>
      ))}

      <SectionTitle>{t('patientProfile.visitHistory')}</SectionTitle>
      {visits.length === 0 ? <EmptyState icon="clipboard-text-outline" text={t('patientProfile.noVisits')} /> : null}
      {visits.map((v) => (
        <Card key={v.id} onPress={() => router.push(v.status === 'DRAFT' ? `/visit/${v.id}/confirm` : `/visit/${v.id}`)}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <Icon name={v.status === 'DRAFT' ? 'progress-pencil' : 'clipboard-check-outline'} color={v.status === 'DRAFT' ? palette.accent : palette.primary} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', fontSize: 17 }}>{t(`visit.types.${v.visitType}`)}</Text>
              <Text style={{ color: palette.textMuted }}>{formatDisplayDate(v.visitDate, i18n.language)} · {t(`visit.status.${v.status}`)}</Text>
            </View>
            <Icon name="chevron-right" color={palette.textMuted} />
          </View>
        </Card>
      ))}
      <BigButton style={{ marginTop: space.lg }} variant="ghost" icon="archive-outline" label={t('patientProfile.deletePatient')} onPress={remove} />
    </Screen>
  );
}
