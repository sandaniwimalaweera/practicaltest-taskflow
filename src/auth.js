// Stateless signed tokens: base64url(JSON payload).base64url(HMAC-SHA256 signature).
const crypto = require('crypto');
const config = require('./config');
const { getMeta, setMeta } = require('./db');
const { ApiError } = require('./errors');

// AUTH_SECRET if set, otherwise generate once and keep in app_meta so sessions survive restarts.
let secret = config.authSecret;
if (!secret) {
  secret = getMeta('auth_secret');
  if (!secret) {
    secret = crypto.randomBytes(32).toString('hex');
    setMeta('auth_secret', secret);
  }
}

const b64 = (buf) => Buffer.from(buf).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', secret).update(data).digest('base64url');

function createToken(email) {
  const exp = Date.now() + config.tokenTtlHours * 3600 * 1000;
  const payload = b64(JSON.stringify({ sub: email, exp }));
  return { token: `${payload}.${sign(payload)}`, expiresAt: new Date(exp).toISOString() };
}

function verifyToken(token) {
  const [payload, sig] = String(token).split('.');
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return data.exp > Date.now() ? data : null;
  } catch {
    return null;
  }
}

// Constant-time string compare (hash both sides so lengths match).
const safeEqual = (a, b) => {
  const h = (s) => crypto.createHash('sha256').update(String(s)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
};

const demoUser = () => ({ email: config.demoEmail, name: config.demoName });

function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(new ApiError(401, 'UNAUTHORIZED', 'Authentication required'));
  const data = verifyToken(token);
  if (!data || data.sub !== config.demoEmail) return next(new ApiError(401, 'UNAUTHORIZED', 'Your session has expired'));
  req.user = demoUser();
  next();
}

module.exports = { createToken, safeEqual, requireAuth, demoUser };
