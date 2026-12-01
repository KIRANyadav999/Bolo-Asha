/**
 * Web-only presentation wrapper. On wide browser windows (laptop/desktop) the app is shown inside a
 * phone-sized device frame so it looks and behaves like the Android app (fixed ~412dp width, status
 * bar, rounded screen). On phones (Expo Go / native, or a narrow mobile browser) it renders children
 * unchanged, full-screen.
 */
import React, { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { palette } from '@/theme/theme';

const DEVICE_WIDTH = 412; // typical budget Android width in dp
const DEVICE_MAX_HEIGHT = 892;
const BREAKPOINT = 600;

function Clock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  return <Text style={styles.statusText}>{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}</Text>;
}

export function PhoneFrame({ children }: { children: React.ReactNode }) {
  const { width, height } = useWindowDimensions();
  if (Platform.OS !== 'web' || width < BREAKPOINT) return <>{children}</>;

  const deviceHeight = Math.min(DEVICE_MAX_HEIGHT, height - 48);
  return (
    <View style={styles.backdrop}>
      <View style={[styles.device, { height: deviceHeight }]}>
        <View style={styles.statusBar}>
          <Clock />
          <View style={styles.camera} />
          <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
            <MaterialCommunityIcons name="signal-cellular-3" size={14} color="#fff" />
            <MaterialCommunityIcons name="wifi" size={14} color="#fff" />
            <MaterialCommunityIcons name="battery-70" size={16} color="#fff" />
          </View>
        </View>
        <View style={styles.screen}>{children}</View>
        <View style={styles.navBar}>
          <View style={styles.homeIndicator} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E9E2D8',
  },
  device: {
    width: DEVICE_WIDTH + 20,
    borderRadius: 44,
    padding: 10,
    backgroundColor: '#1B1B1B',
    boxShadow: '0 24px 60px rgba(31, 26, 23, 0.35)',
  },
  statusBar: {
    height: 30,
    backgroundColor: palette.primaryDark,
    borderTopLeftRadius: 34,
    borderTopRightRadius: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
  },
  statusText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  camera: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#0B0B0B' },
  screen: { flex: 1, overflow: 'hidden', backgroundColor: palette.background },
  navBar: {
    height: 22,
    backgroundColor: '#FFFFFF',
    borderBottomLeftRadius: 34,
    borderBottomRightRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeIndicator: { width: 110, height: 4, borderRadius: 2, backgroundColor: '#1F1A17', opacity: 0.6 },
});
