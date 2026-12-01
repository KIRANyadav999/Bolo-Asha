/**
 * Crypto helpers built on expo-crypto. UUIDs are generated on the device (RFC 4122 v4).
 *
 * PIN hashing: salted SHA-256 iterated PIN_ITERATIONS times. This protects the offline PIN
 * against casual disclosure; it is not a substitute for the server's bcrypt check. A native
 * KDF (Argon2/scrypt) is recommended for production builds.
 */
import * as Crypto from 'expo-crypto';

export const PIN_ITERATIONS = 2000;

export function newId(): string {
  return Crypto.randomUUID();
}

export async function randomHex(bytes: number): Promise<string> {
  const arr = await Crypto.getRandomBytesAsync(bytes);
  return Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashPin(pin: string, salt: string): Promise<string> {
  let h = `${salt}:${pin}`;
  for (let i = 0; i < PIN_ITERATIONS; i++) {
    h = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, `${salt}${h}`);
  }
  return h;
}

/** Constant-time comparison for equal-length hex strings. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
