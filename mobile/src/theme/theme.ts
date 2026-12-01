/**
 * Warm, high-contrast theme. All text/background pairs meet WCAG AA (most AAA) contrast.
 * Large type scale and ≥56dp touch targets for budget phones in bright sunlight.
 */
import { MD3LightTheme, configureFonts, type MD3Theme } from 'react-native-paper';

export const palette = {
  primary: '#0B6B63', // deep teal — trust, health (7.0:1 on white)
  primaryDark: '#064C46',
  onPrimary: '#FFFFFF',
  accent: '#C25E12', // warm saffron/terracotta (4.6:1 on white)
  accentSoft: '#FDEBD8',
  background: '#FFF9F2', // warm off-white
  surface: '#FFFFFF',
  surfaceAlt: '#F4EDE4',
  text: '#1F1A17', // 16:1 on background
  textMuted: '#5A514B', // 7.5:1
  border: '#D9CEC2',
  danger: '#A1221B', // URGENT
  dangerSoft: '#FCE4E1',
  high: '#9A4A00', // HIGH
  highSoft: '#FFEBD2',
  moderate: '#6B5A00',
  moderateSoft: '#FFF5C7',
  info: '#1F4E8C',
  infoSoft: '#E3EDFB',
  success: '#1D6B3A',
  successSoft: '#DFF3E5',
  offline: '#4A4A4A',
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 14, lg: 20, pill: 999 };
export const touch = { min: 56, large: 72 };

const fonts = configureFonts({
  config: {
    bodyLarge: { fontSize: 18, lineHeight: 26, fontWeight: '400', letterSpacing: 0.1, fontFamily: 'System' },
    bodyMedium: { fontSize: 16, lineHeight: 24, fontWeight: '400', letterSpacing: 0.1, fontFamily: 'System' },
    bodySmall: { fontSize: 14, lineHeight: 20, fontWeight: '400', letterSpacing: 0.1, fontFamily: 'System' },
    titleLarge: { fontSize: 24, lineHeight: 32, fontWeight: '700', letterSpacing: 0, fontFamily: 'System' },
    titleMedium: { fontSize: 20, lineHeight: 28, fontWeight: '700', letterSpacing: 0, fontFamily: 'System' },
    titleSmall: { fontSize: 18, lineHeight: 24, fontWeight: '600', letterSpacing: 0, fontFamily: 'System' },
    labelLarge: { fontSize: 18, lineHeight: 24, fontWeight: '700', letterSpacing: 0.2, fontFamily: 'System' },
    headlineMedium: { fontSize: 30, lineHeight: 38, fontWeight: '800', letterSpacing: 0, fontFamily: 'System' },
  },
});

export const theme: MD3Theme = {
  ...MD3LightTheme,
  roundness: 4,
  fonts,
  colors: {
    ...MD3LightTheme.colors,
    primary: palette.primary,
    onPrimary: palette.onPrimary,
    primaryContainer: '#CDEDE8',
    onPrimaryContainer: palette.primaryDark,
    secondary: palette.accent,
    secondaryContainer: palette.accentSoft,
    onSecondaryContainer: '#5A2A00',
    background: palette.background,
    surface: palette.surface,
    surfaceVariant: palette.surfaceAlt,
    onSurface: palette.text,
    onSurfaceVariant: palette.textMuted,
    outline: palette.border,
    error: palette.danger,
  },
};

export const severityColors = {
  URGENT: { fg: palette.danger, bg: palette.dangerSoft, icon: 'alert-octagon' },
  HIGH: { fg: palette.high, bg: palette.highSoft, icon: 'alert' },
  MODERATE: { fg: palette.moderate, bg: palette.moderateSoft, icon: 'alert-circle-outline' },
  INFO: { fg: palette.info, bg: palette.infoSoft, icon: 'information-outline' },
} as const;
