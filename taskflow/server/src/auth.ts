import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { RequestHandler } from 'express';
import { ApiError } from './errors.ts';

// Token = base64url(payload) + "." + base64url(HMAC signature of the payload).
// Anyone can read the payload, but nobody can change it without the secret.
const sign = (body: string, secret: string) => createHmac('sha256', secret).update(body).digest('base64url');

/** Constant-time compare: the time taken doesn't reveal how much of the value was right. */
export function safeEqual(a: string, b: string): boolean {
  const hash = (s: string) => createHash('sha256').update(s).digest(); // equal lengths
  return timingSafeEqual(hash(a), hash(b));
}

export function createToken(email: string, secret: string, ttlHours: number) {
  const exp = Date.now() + ttlHours * 3_600_000;
  const body = Buffer.from(JSON.stringify({ sub: email, exp })).toString('base64url');
  return { token: `${body}.${sign(body, secret)}`, expiresAt: new Date(exp).toISOString() };
}

export function verifyToken(token: string, secret: string): boolean {
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra !== undefined) return false;
  if (!safeEqual(signature, sign(body, secret))) return false;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString()).exp > Date.now();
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
