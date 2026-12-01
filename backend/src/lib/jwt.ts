import jwt from 'jsonwebtoken';
import type { WorkerRole } from '../types';

export interface TokenClaims {
  sub: string;
  role: WorkerRole;
  workerCode: string;
}

export function signAccessToken(claims: TokenClaims, secret: string, expiresIn: string): { token: string; expiresIn: number } {
  const token = jwt.sign({ role: claims.role, workerCode: claims.workerCode }, secret, {
    subject: claims.sub,
    expiresIn: expiresIn as jwt.SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
  const decoded = jwt.decode(token) as { exp: number; iat: number };
  return { token, expiresIn: decoded.exp - decoded.iat };
}

export function verifyAccessToken(token: string, secret: string): TokenClaims {
  const payload = jwt.verify(token, secret, { algorithms: ['HS256'] }) as jwt.JwtPayload;
  if (!payload.sub || !payload.role || !payload.workerCode) throw new Error('Malformed token');
  return { sub: payload.sub, role: payload.role as WorkerRole, workerCode: String(payload.workerCode) };
}
