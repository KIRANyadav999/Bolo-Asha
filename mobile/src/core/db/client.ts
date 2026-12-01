/**
 * Opens the app database (expo-sqlite), enables WAL + foreign keys, optionally applies a
 * SQLCipher key, and runs migrations. Safe to call many times (memoised).
 *
 * Encryption at rest: when built with the expo-sqlite `useSQLCipher` config plugin option and
 * EXPO_PUBLIC_DB_ENCRYPTION=true, the database is keyed with a random 256-bit key held in the
 * Android Keystore via expo-secure-store. Expo Go does not ship SQLCipher, so in Expo Go the
 * database is NOT encrypted (Android app sandbox only). See docs/SECURITY.md.
 */
import * as SQLite from 'expo-sqlite';
import { migrate } from './migrate';
import type { Db } from './types';
import { getOrCreateDbKey } from '@/core/security/secureStorage';
import { appConfig } from '@/core/config/appConfig';

let dbPromise: Promise<Db> | null = null;

async function open(): Promise<Db> {
  const db = await SQLite.openDatabaseAsync('bolo-asha.db');
  if (appConfig.dbEncryption) {
    const key = await getOrCreateDbKey();
    await db.execAsync(`PRAGMA key = "x'${key}'"`);
  }
  if (process.env.EXPO_OS !== 'web') {
    await db.execAsync('PRAGMA journal_mode = WAL;');
  }
  await db.execAsync('PRAGMA foreign_keys = ON;');
  const typed = db as unknown as Db;
  await migrate(typed);
  return typed;
}

export function getDb(): Promise<Db> {
  if (!dbPromise) {
    dbPromise = open().catch((e) => {
      dbPromise = null;
      throw e;
    });
  }
  return dbPromise;
}
