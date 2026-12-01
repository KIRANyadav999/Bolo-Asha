import React, { useState } from 'react';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import type { Patient, PatientCategory, PregnancyRecord, Sex } from '@/domain/types';
import type { PatientInput, PregnancyInput } from '@/domain/schemas';
import { BigButton, CheckRow, Choice, Field, Notice, Screen, SectionTitle } from '@/components/ui';
import { ValidationError } from './patientService';
import { CATEGORY_ICON } from '@/components/PatientCard';

const num = (s: string) => (s.trim() === '' ? null : Number(s));
const str = (s: string) => s.trim() || null;

/** Shared registration / edit form. Minimal typing: big choices first, then a few short fields. */
export function PatientForm({ initial, pregnancy, onSubmit, initialName }: {
  initial?: Patient | null;
  initialName?: string;
  pregnancy?: PregnancyRecord | null;
  onSubmit: (p: PatientInput, preg: PregnancyInput | null) => Promise<void>;
}) {
  const { t } = useTranslation();
  const [category, setCategory] = useState<PatientCategory>(initial?.category ?? 'PREGNANT');
  const [sex, setSex] = useState<Sex>(initial?.sex ?? 'FEMALE');
  const [fullName, setFullName] = useState(initial?.fullName ?? initialName ?? '');
  const [age, setAge] = useState(initial?.ageYears?.toString() ?? '');
  const [dob, setDob] = useState(initial?.dateOfBirth ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [village, setVillage] = useState(initial?.village ?? '');
  const [household, setHousehold] = useState(initial?.householdId ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [lmp, setLmp] = useState(pregnancy?.lmpDate ?? '');
  const [edd, setEdd] = useState(pregnancy?.eddDate ?? '');
  const [gravida, setGravida] = useState(pregnancy?.gravida?.toString() ?? '');
  const [parity, setParity] = useState(pregnancy?.parity?.toString() ?? '');
  const [highRisk, setHighRisk] = useState(pregnancy?.highRisk ?? false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [generalError, setGeneralError] = useState<string | null>(null);

  const err = (k: string) => (errors[k] ? t(errors[k], { defaultValue: t('errors.generic') }) : null);

  const save = async () => {
    setBusy(true);
    setErrors({});
    setGeneralError(null);
    try {
      await onSubmit(
        { fullName, ageYears: num(age), dateOfBirth: str(dob), sex, phone: phone.trim(), village, householdId: household, category, notes },
        category === 'PREGNANT' ? { lmpDate: str(lmp), eddDate: str(edd), gravida: num(gravida), parity: num(parity), highRisk } : null,
      );
    } catch (e) {
      if (e instanceof ValidationError) setErrors(e.fieldErrors);
      else setGeneralError(t('errors.saveFailed'));
    } finally {
      setBusy(false);
    }
  };

  const cats: PatientCategory[] = ['PREGNANT', 'NEWBORN', 'CHILD', 'TB', 'GENERAL'];
  return (
    <Screen footer={<BigButton label={t('common.save')} icon="content-save" loading={busy} onPress={save} />}>
      <Choice label={t('patientForm.category')} value={category} onChange={setCategory}
        options={cats.map((c) => ({ value: c, label: t(`patients.category.${c}`), icon: CATEGORY_ICON[c] }))} />
      <Field label={t('patientForm.fullName')} value={fullName} onChangeText={setFullName} error={err('fullName')} autoCapitalize="words" />
      <Choice label={t('patientForm.sex')} value={sex} onChange={setSex}
        options={[{ value: 'FEMALE', label: t('patientForm.female') }, { value: 'MALE', label: t('patientForm.male') }, { value: 'OTHER', label: t('patientForm.other') }]} />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}><Field label={t('patientForm.age')} value={age} onChangeText={(v) => setAge(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={3} error={err('ageYears')} /></View>
        <View style={{ flex: 1.4 }}><Field label={t('patientForm.dob')} value={dob} onChangeText={setDob} placeholder="2026-01-31" error={err('dateOfBirth')} /></View>
      </View>
      <Field label={t('patientForm.village')} value={village} onChangeText={setVillage} error={err('village')} autoCapitalize="words" />
      <Field label={`${t('patientForm.phone')} (${t('common.optional')})`} value={phone} onChangeText={(v) => setPhone(v.replace(/\D/g, ''))} keyboardType="phone-pad" maxLength={10} error={err('phone')} />
      <Field label={`${t('patientForm.household')} (${t('common.optional')})`} value={household} onChangeText={setHousehold} />

      {category === 'PREGNANT' ? (
        <View>
          <SectionTitle>{t('patientForm.pregnancySection')}</SectionTitle>
          <Field label={t('patientForm.lmp')} value={lmp} onChangeText={setLmp} placeholder="2026-05-20" error={err('lmpDate')} />
          <Field label={t('patientForm.edd')} value={edd} onChangeText={setEdd} placeholder="2027-02-24" error={err('eddDate')} />
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ flex: 1 }}><Field label={t('patientForm.gravida')} value={gravida} onChangeText={(v) => setGravida(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={2} /></View>
            <View style={{ flex: 1 }}><Field label={t('patientForm.parity')} value={parity} onChangeText={(v) => setParity(v.replace(/\D/g, ''))} keyboardType="number-pad" maxLength={2} /></View>
          </View>
          <CheckRow label={t('patientForm.highRisk')} checked={highRisk} onToggle={() => setHighRisk(!highRisk)} />
        </View>
      ) : null}
      <Field label={`${t('patientForm.notes')} (${t('common.optional')})`} value={notes} onChangeText={setNotes} multiline />
      {generalError ? <Notice text={generalError} tone="danger" /> : null}
    </Screen>
  );
}
