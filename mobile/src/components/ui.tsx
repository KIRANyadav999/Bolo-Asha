/**
 * Reusable, accessible building blocks. Every interactive element is ≥56dp tall, has an
 * accessibilityLabel and uses high-contrast colours from the theme.
 */
import React from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View, type ViewStyle } from 'react-native';
import { Text } from 'react-native-paper';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { palette, radius, severityColors, space, touch } from '@/theme/theme';
import { useApp } from '@/core/AppContext';
import { getLanguage } from '@/core/i18n/languages';
import type { AlertSeverity } from '@/domain/types';

export type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

export function Icon({ name, size = 28, color = palette.text }: { name: IconName; size?: number; color?: string }) {
  return <MaterialCommunityIcons name={name} size={size} color={color} />;
}

/** Screen wrapper: safe area, scroll, RTL-aware direction, optional translation banner. */
export function Screen({ children, scroll = true, padded = true, edges = ['bottom'] as const, footer }: {
  children: React.ReactNode; scroll?: boolean; padded?: boolean; edges?: readonly ('top' | 'bottom')[]; footer?: React.ReactNode;
}) {
  const { language } = useApp();
  const rtl = getLanguage(language).rtl;
  const content = (
    <View style={[padded && styles.padded, { direction: rtl ? 'rtl' : 'ltr' }]}>
      <TranslationPendingBanner />
      {children}
    </View>
  );
  return (
    <SafeAreaView style={[styles.screen, { direction: rtl ? 'rtl' : 'ltr' }]} edges={edges as any}>
      {scroll ? <ScrollView contentContainerStyle={{ paddingBottom: space.xxl }} keyboardShouldPersistTaps="handled">{content}</ScrollView> : content}
      {footer ? <View style={styles.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function TranslationPendingBanner() {
  const { language } = useApp();
  const { t } = useTranslation();
  const l = getLanguage(language);
  if (l.uiTranslation === 'complete') return null;
  return (
    <View style={[styles.banner, { backgroundColor: palette.infoSoft }]} accessibilityRole="alert">
      <Icon name="translate" size={20} color={palette.info} />
      <Text style={{ color: palette.info, flex: 1 }}>{t('common.translationPending')}</Text>
    </View>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost';

export function BigButton({ label, icon, onPress, variant = 'primary', disabled, loading, style, hint }: {
  label: string; icon?: IconName; onPress: () => void; variant?: ButtonVariant; disabled?: boolean; loading?: boolean; style?: ViewStyle; hint?: string;
}) {
  const colors = {
    primary: { bg: palette.primary, fg: palette.onPrimary, border: palette.primary },
    secondary: { bg: palette.surface, fg: palette.primary, border: palette.primary },
    danger: { bg: palette.danger, fg: '#fff', border: palette.danger },
    ghost: { bg: 'transparent', fg: palette.primary, border: 'transparent' },
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!disabled, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        styles.bigButton,
        { backgroundColor: colors.bg, borderColor: colors.border, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={colors.fg} /> : icon ? <Icon name={icon} color={colors.fg} size={26} /> : null}
      <Text style={[styles.bigButtonText, { color: colors.fg }]}>{label}</Text>
    </Pressable>
  );
}

/** Large square tile used for primary actions on the dashboard. */
export function ActionTile({ label, icon, onPress, tone = 'primary' }: { label: string; icon: IconName; onPress: () => void; tone?: 'primary' | 'accent' | 'danger' }) {
  const fg = tone === 'accent' ? palette.accent : tone === 'danger' ? palette.danger : palette.primary;
  const bg = tone === 'accent' ? palette.accentSoft : tone === 'danger' ? palette.dangerSoft : '#DDF0EC';
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={({ pressed }) => [styles.tile, { backgroundColor: bg, opacity: pressed ? 0.85 : 1 }]}>
      <Icon name={icon} size={36} color={fg} />
      <Text style={[styles.tileText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function StatCard({ value, label, icon, color = palette.primary, bg = palette.surface, onPress }: {
  value: number | string; label: string; icon: IconName; color?: string; bg?: string; onPress?: () => void;
}) {
  return (
    <Pressable accessibilityRole={onPress ? 'button' : 'summary'} accessibilityLabel={`${label}: ${value}`} onPress={onPress} disabled={!onPress}
      style={({ pressed }) => [styles.stat, { backgroundColor: bg, opacity: pressed ? 0.85 : 1 }]}>
      <View style={styles.row}>
        <Icon name={icon} size={24} color={color} />
        <Text style={[styles.statValue, { color }]}>{value}</Text>
      </View>
      <Text style={styles.statLabel}>{label}</Text>
    </Pressable>
  );
}

export function SectionTitle({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <View style={[styles.row, { justifyContent: 'space-between', marginTop: space.xl, marginBottom: space.sm }]}>
      <Text variant="titleMedium" accessibilityRole="header">{children}</Text>
      {right}
    </View>
  );
}

export function Card({ children, style, onPress, accessibilityLabel }: { children: React.ReactNode; style?: ViewStyle; onPress?: () => void; accessibilityLabel?: string }) {
  if (onPress) {
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress}
        style={({ pressed }) => [styles.card, style, { opacity: pressed ? 0.88 : 1 }]}>
        {children}
      </Pressable>
    );
  }
  return <View style={[styles.card, style]}>{children}</View>;
}

export function Pill({ label, color = palette.textMuted, bg = palette.surfaceAlt, icon }: { label: string; color?: string; bg?: string; icon?: IconName }) {
  return (
    <View style={[styles.pill, { backgroundColor: bg }]}>
      {icon ? <Icon name={icon} size={16} color={color} /> : null}
      <Text style={{ color, fontWeight: '700', fontSize: 14 }}>{label}</Text>
    </View>
  );
}

export function SeverityPill({ severity }: { severity: AlertSeverity }) {
  const { t } = useTranslation();
  const c = severityColors[severity];
  return <Pill label={t(`alerts.severity.${severity}`)} color={c.fg} bg={c.bg} icon={c.icon as IconName} />;
}

export function EmptyState({ icon, text, action }: { icon: IconName; text: string; action?: React.ReactNode }) {
  return (
    <View style={styles.empty}>
      <Icon name={icon} size={56} color={palette.textMuted} />
      <Text variant="bodyLarge" style={{ textAlign: 'center', color: palette.textMuted }}>{text}</Text>
      {action}
    </View>
  );
}

export function Notice({ text, tone = 'info', icon }: { text: string; tone?: 'info' | 'warning' | 'danger' | 'success'; icon?: IconName }) {
  const c = {
    info: [palette.info, palette.infoSoft, 'information-outline'],
    warning: [palette.high, palette.highSoft, 'alert-outline'],
    danger: [palette.danger, palette.dangerSoft, 'alert-octagon'],
    success: [palette.success, palette.successSoft, 'check-circle-outline'],
  }[tone] as [string, string, IconName];
  return (
    <View style={[styles.banner, { backgroundColor: c[1] }]} accessibilityRole="alert">
      <Icon name={icon ?? c[2]} size={22} color={c[0]} />
      <Text style={{ color: c[0], flex: 1, fontSize: 16, lineHeight: 22 }}>{text}</Text>
    </View>
  );
}

export function Field({ label, value, onChangeText, error, keyboardType, placeholder, multiline, maxLength, secure, autoCapitalize }: {
  label: string; value: string; onChangeText: (v: string) => void; error?: string | null; keyboardType?: 'default' | 'number-pad' | 'decimal-pad' | 'phone-pad';
  placeholder?: string; multiline?: boolean; maxLength?: number; secure?: boolean; autoCapitalize?: 'none' | 'characters' | 'words' | 'sentences';
}) {
  return (
    <View style={{ marginBottom: space.lg }}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        keyboardType={keyboardType}
        placeholder={placeholder}
        placeholderTextColor={palette.textMuted}
        multiline={multiline}
        maxLength={maxLength}
        secureTextEntry={secure}
        autoCapitalize={autoCapitalize}
        style={[styles.input, multiline && { minHeight: 110, textAlignVertical: 'top' }, error ? { borderColor: palette.danger } : null]}
      />
      {error ? <Text style={styles.error} accessibilityLiveRegion="polite">{error}</Text> : null}
    </View>
  );
}

/** Large segmented choice (radio group). */
export function Choice<T extends string>({ label, options, value, onChange }: {
  label?: string; options: { value: T; label: string; icon?: IconName }[]; value: T | null; onChange: (v: T) => void;
}) {
  return (
    <View style={{ marginBottom: space.lg }}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <View style={styles.choiceWrap} accessibilityRole="radiogroup">
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable key={o.value} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={o.label}
              onPress={() => onChange(o.value)}
              style={[styles.choice, selected && { backgroundColor: palette.primary, borderColor: palette.primary }]}>
              {o.icon ? <Icon name={o.icon} size={22} color={selected ? '#fff' : palette.primary} /> : null}
              <Text style={{ color: selected ? '#fff' : palette.text, fontWeight: '700', fontSize: 16 }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function CheckRow({ label, checked, onToggle, sub }: { label: string; checked: boolean; onToggle: () => void; sub?: string }) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityState={{ checked }} accessibilityLabel={label} onPress={onToggle}
      style={[styles.checkRow, checked && { borderColor: palette.primary, backgroundColor: '#E8F5F2' }]}>
      <Icon name={checked ? 'checkbox-marked' : 'checkbox-blank-outline'} size={30} color={checked ? palette.primary : palette.textMuted} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 17, fontWeight: '600' }}>{label}</Text>
        {sub ? <Text style={{ color: palette.textMuted, fontSize: 14 }}>{sub}</Text> : null}
      </View>
    </Pressable>
  );
}

export function Loading() {
  return (
    <View style={[styles.empty, { flex: 1 }]}>
      <ActivityIndicator size="large" color={palette.primary} />
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: palette.background },
  padded: { paddingHorizontal: space.lg, paddingTop: space.md },
  footer: { padding: space.lg, borderTopWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, gap: space.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md, marginBottom: space.md },
  bigButton: { minHeight: touch.min, borderRadius: radius.md, borderWidth: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingHorizontal: space.lg, paddingVertical: space.sm },
  bigButtonText: { fontSize: 18, fontWeight: '800' },
  tile: { flex: 1, minHeight: 120, borderRadius: radius.lg, padding: space.lg, justifyContent: 'center', alignItems: 'center', gap: space.sm },
  tileText: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  stat: { flex: 1, minHeight: 104, borderRadius: radius.lg, padding: space.md, borderWidth: 1, borderColor: palette.border, justifyContent: 'space-between' },
  statValue: { fontSize: 32, fontWeight: '800' },
  statLabel: { fontSize: 15, color: palette.textMuted, fontWeight: '600', marginTop: space.xs },
  card: { backgroundColor: palette.surface, borderRadius: radius.lg, padding: space.lg, borderWidth: 1, borderColor: palette.border, marginBottom: space.md },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, alignSelf: 'flex-start' },
  empty: { alignItems: 'center', justifyContent: 'center', padding: space.xxl, gap: space.md },
  fieldLabel: { fontSize: 16, fontWeight: '700', marginBottom: space.xs, color: palette.text },
  input: { minHeight: touch.min, borderWidth: 2, borderColor: palette.border, borderRadius: radius.md, paddingHorizontal: space.md, fontSize: 18, backgroundColor: palette.surface, color: palette.text },
  error: { color: palette.danger, marginTop: space.xs, fontSize: 15, fontWeight: '600' },
  choiceWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choice: { minHeight: touch.min - 4, paddingHorizontal: space.lg, borderRadius: radius.pill, borderWidth: 2, borderColor: palette.border, backgroundColor: palette.surface, flexDirection: 'row', alignItems: 'center', gap: space.xs },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: touch.min, padding: space.md, borderWidth: 2, borderColor: palette.border, borderRadius: radius.md, backgroundColor: palette.surface, marginBottom: space.sm },
});
