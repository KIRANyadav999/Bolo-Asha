import React from 'react';
import { View } from 'react-native';
import { Text } from 'react-native-paper';
import { useTranslation } from 'react-i18next';
import { resolveInstruction } from '@/features/safety/protocols/instructions';
import { palette, severityColors, space } from '@/theme/theme';
import { BigButton, Card, Icon, SeverityPill, type IconName } from './ui';
import type { AlertSeverity } from '@/domain/types';

export interface AlertCardProps {
  severity: AlertSeverity;
  instructionKey: string;
  ruleId: string;
  ruleVersion: string;
  approvalStatus?: string;
  unverifiedTriggers: string[];
  patientName?: string;
  acknowledged?: boolean;
  acknowledgedAt?: string | null;
  onAcknowledge?: () => void;
  onPress?: () => void;
}

/**
 * Referral alert. Shows the instruction in the worker's language with its review status,
 * the English source text for unreviewed drafts, the rule that fired, verification prompts
 * for unconfirmed values, and the "a professional must assess" reminder.
 */
export function AlertCard(p: AlertCardProps) {
  const { t, i18n } = useTranslation();
  const c = severityColors[p.severity];
  const ins = resolveInstruction(p.instructionKey, i18n.language);
  // "symptom:CODE" / "VITAL=value" → translated, human-readable text
  const triggerText = (x: string) => {
    if (x.startsWith('symptom:')) return t(`symptoms.${x.slice(8)}`, { defaultValue: x.slice(8) });
    const [type, value] = x.split('=');
    return value !== undefined ? `${t(`vitals.${type}`, { defaultValue: type })} ${value}` : x;
  };
  return (
    <Card style={{ borderColor: c.fg, borderWidth: 2, backgroundColor: c.bg }} onPress={p.onPress} accessibilityLabel={`${t(`alerts.severity.${p.severity}`)} ${p.patientName ?? ''}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, marginBottom: space.sm }}>
        <Icon name={c.icon as IconName} size={30} color={c.fg} />
        <SeverityPill severity={p.severity} />
        {p.patientName ? <Text style={{ fontWeight: '800', fontSize: 17, flex: 1 }} numberOfLines={1}>{p.patientName}</Text> : null}
      </View>
      <Text style={{ fontSize: 18, lineHeight: 26, color: palette.text, fontWeight: '600' }}>{ins.text}</Text>
      {ins.reviewStatus === 'draft_unreviewed' ? (
        <Text style={{ marginTop: space.sm, color: palette.textMuted, fontSize: 14 }}>{t('alerts.translationDraft', { english: ins.englishText })}</Text>
      ) : null}
      {ins.isFallback ? <Text style={{ marginTop: space.sm, color: palette.info, fontSize: 14 }}>{t('alerts.translationPending')}</Text> : null}
      {p.unverifiedTriggers.length ? (
        <View style={{ flexDirection: 'row', gap: space.xs, marginTop: space.sm }}>
          <Icon name="help-circle-outline" size={20} color={palette.high} />
          <Text style={{ color: palette.high, fontWeight: '700', flex: 1 }}>{t('alerts.verify', { values: p.unverifiedTriggers.map(triggerText).join(', ') })}</Text>
        </View>
      ) : null}
      <Text style={{ marginTop: space.sm, fontWeight: '700', color: palette.text }}>{t('alerts.professional')}</Text>
      <Text style={{ marginTop: space.xs, color: palette.textMuted, fontSize: 13 }}>
        {t('alerts.rule', { rule: p.ruleId, version: p.ruleVersion })} · {t('alerts.demoProtocol')}
      </Text>
      {p.onAcknowledge && !p.acknowledged ? (
        <BigButton style={{ marginTop: space.md }} label={t('alerts.acknowledge')} icon="check" variant="secondary" onPress={p.onAcknowledge} />
      ) : null}
      {p.acknowledged && p.acknowledgedAt ? (
        <Text style={{ marginTop: space.sm, color: palette.success, fontWeight: '700' }}>✓ {t('alerts.acknowledged', { date: p.acknowledgedAt.slice(0, 16).replace('T', ' ') })}</Text>
      ) : null}
    </Card>
  );
}
