// Password hashing (scrypt, built into Node) and token auth middleware.
const crypto = require('crypto');

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  const candidate = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(candidate, Buffer.from(hash, 'hex'));
}

function newToken() {
  return crypto.randomBytes(32).toString('hex');
}

// Middleware: requires "Authorization: Bearer <token>" that exists in the sessions table.
function requireAuth(req, res, next) {
  const db = require('./db');
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ success: false, error: { message: 'Authentication required' } });
  const row = db.prepare(
    `SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > datetime('now')`
  ).get(token);
  if (!row) return res.status(401).json({ success: false, error: { message: 'Invalid or expired token' } });
  req.user = row;
  req.token = token;
  next();
}

module.exports = { hashPassword, verifyPassword, newToken, requireAuth };
