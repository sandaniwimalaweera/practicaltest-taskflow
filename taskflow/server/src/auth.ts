import { createHash, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { ApiError } from './errors.ts';

// Tokens are standard JWTs (header.payload.signature), signed with HMAC-SHA256 (HS256).
// Anyone can read the payload, but nobody can change it without the secret.
const ALGORITHM = 'HS256';

/** Constant-time compare: the time taken doesn't reveal how much of the value was right. */
export function safeEqual(a: string, b: string): boolean {
  const hash = (s: string) => createHash('sha256').update(s).digest(); // equal lengths
  return timingSafeEqual(hash(a), hash(b));
}

export function createToken(email: string, secret: string, ttlHours: number) {
  const token = jwt.sign({}, secret, { algorithm: ALGORITHM, subject: email, expiresIn: ttlHours * 3600 });
  const { exp } = jwt.decode(token) as { exp: number };
  return { token, expiresAt: new Date(exp * 1000).toISOString() };
}

export function verifyToken(token: string, secret: string): boolean {
  try {
    // Only accept HS256: blocks the "alg: none" and algorithm-switching attacks. Expiry is checked too.
    jwt.verify(token, secret, { algorithms: [ALGORITHM] });
    return true;
  } catch {
    return false;
  }
}

export const requireAuth = (secret: string): RequestHandler => (req, _res, next) => {
  const token = req.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) throw new ApiError(401, 'UNAUTHORIZED', 'Please sign in to continue');
  if (!verifyToken(token, secret)) throw new ApiError(401, 'UNAUTHORIZED', 'Your session has expired');
  next();
};
