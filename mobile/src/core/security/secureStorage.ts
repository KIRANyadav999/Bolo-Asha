/**
 * Secure storage for auth tokens and the database key (Android Keystore / iOS Keychain via
 * expo-secure-store). Never store tokens in SQLite or AsyncStorage.
 */
import * as SecureStore from 'expo-secure-store';
import { randomHex } from './crypto';

const KEYS = {
  accessToken: 'bolo_asha_access_token',
  dbKey: 'bolo_asha_db_key',
} as const;

const isWeb = process.env.EXPO_OS === 'web';
// Web preview only (dev/demo): SecureStore is unavailable, so use sessionStorage (cleared when the
// tab closes). Native builds always use the Android Keystore via expo-secure-store.
const memory = {
  get: (k: string) => { try { return globalThis.sessionStorage?.getItem(k) ?? null; } catch { return null; } },
  set: (k: string, v: string) => { try { globalThis.sessionStorage?.setItem(k, v); } catch { /* ignore */ } },
  delete: (k: string) => { try { globalThis.sessionStorage?.removeItem(k); } catch { /* ignore */ } },
};

async function getItem(key: string) {
  if (isWeb) return memory.get(key);
  return SecureStore.getItemAsync(key);
}
async function setItem(key: string, value: string) {
  if (isWeb) return void memory.set(key, value);
  await SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
}
async function deleteItem(key: string) {
  if (isWeb) return void memory.delete(key);
  await SecureStore.deleteItemAsync(key);
}

export const tokenStorage = {
  get: () => getItem(KEYS.accessToken),
  set: (token: string) => setItem(KEYS.accessToken, token),
  clear: () => deleteItem(KEYS.accessToken),
};

export async function getOrCreateDbKey(): Promise<string> {
  const existing = await getItem(KEYS.dbKey);
  if (existing) return existing;
  const key = await randomHex(32);
  await setItem(KEYS.dbKey, key);
  return key;
}
