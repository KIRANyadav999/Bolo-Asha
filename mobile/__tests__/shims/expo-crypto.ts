import { createHash, randomBytes, randomUUID as nodeUUID } from 'crypto';
export const CryptoDigestAlgorithm = { SHA256: 'SHA-256' } as const;
export const randomUUID = () => nodeUUID();
export const getRandomBytesAsync = async (n: number) => new Uint8Array(randomBytes(n));
export const digestStringAsync = async (_alg: string, data: string) => createHash('sha256').update(data).digest('hex');
