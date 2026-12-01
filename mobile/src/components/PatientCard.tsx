import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import type { PatientCategory } from '@/domain/types';
import { Card, Icon, Pill, type IconName } from './ui';
import { palette, space } from '@/theme/theme';
import { formatDisplayDate } from '@/core/utils/dates';

export const CATEGORY_ICON: Record<PatientCategory, IconName> = {
  PREGNANT: 'human-pregnant',
  NEWBORN: 'baby-face-outline',
  CHILD: 'human-child',
  TB: 'lungs',
  GENERAL: 'account',
};

export function PatientCard({ name, category, village, ageYears, lastVisitDate, openAlerts, onPress }: {
  name: string; category: PatientCategory; village: string; ageYears: number | null; lastVisitDate?: string | null; openAlerts?: number; onPress: () => void;
}) {
  const { t, i18n } = useTranslation();
  return (
    <Card onPress={onPress} accessibilityLabel={`${name}, ${t(`patients.category.${category}`)}, ${village}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
        <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: '#E3F3EF', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={CATEGORY_ICON[category]} color={palette.primary} size={30} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 19, fontWeight: '800' }} numberOfLines={1}>{name}</Text>
          <Text style={{ color: palette.textMuted, fontSize: 15 }}>
            {t(`patients.category.${category}`)} · {village}{ageYears !== null ? ` · ${t('common.years', { count: ageYears })}` : ''}
          </Text>
          {lastVisitDate !== undefined ? (
            <Text style={{ color: palette.textMuted, fontSize: 14 }}>
              {lastVisitDate ? t('patients.lastVisit', { date: formatDisplayDate(lastVisitDate, i18n.language) }) : t('patients.neverVisited')}
            </Text>
          ) : null}
        </View>
        {openAlerts ? <Pill label={String(openAlerts)} icon="alert" color={palette.danger} bg={palette.dangerSoft} /> : <Icon name="chevron-right" color={palette.textMuted} />}
      </View>
    </Card>
  );
}
