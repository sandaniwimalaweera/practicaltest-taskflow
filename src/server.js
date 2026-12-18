const express = require('express');
const path = require('path');
const fs = require('fs');
const config = require('./config');
const { db } = require('./db');
const { seedIfNeeded, resetDemoData } = require('./seed');
const { createToken, safeEqual, requireAuth, demoUser } = require('./auth');
const { ApiError, sendSuccess } = require('./errors');
const v = require('./validation');
const tasks = require('./taskRepository');

seedIfNeeded();

const app = express();
app.disable('x-powered-by');

// Security headers + request log
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' });
  const start = Date.now();
  res.on('finish', () => {
    if (req.path.startsWith('/api')) console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${Date.now() - start}ms`);
  });
  next();
});
app.use(express.json({ limit: '100kb' }));

const api = express.Router();

api.get('/health', (req, res) => {
  db.prepare('SELECT 1').get();
  sendSuccess(res, { status: 'ok', time: new Date().toISOString() });
});

// ---------- Auth ----------
api.post('/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const details = [];
  if (typeof email !== 'string' || !email.trim()) details.push({ field: 'email', message: 'Email is required' });
  if (typeof password !== 'string' || !password) details.push({ field: 'password', message: 'Password is required' });
  if (details.length) throw new ApiError(400, 'VALIDATION_ERROR', 'Some fields are invalid', details);

  const emailOk = safeEqual(email.trim().toLowerCase(), config.demoEmail.toLowerCase());
  const passOk = safeEqual(password, config.demoPassword);
  if (!(emailOk && passOk)) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');

  const { token, expiresAt } = createToken(config.demoEmail);
  sendSuccess(res, { token, expiresAt, user: demoUser() });
});

api.get('/auth/me', requireAuth, (req, res) => sendSuccess(res, { user: req.user }));

// ---------- Tasks ----------
api.get('/tasks', requireAuth, (req, res) => {
  const q = v.validateTaskQuery(req.query);
  const data = tasks.findAll(q);
  sendSuccess(res, data, { meta: { count: data.length, filters: q } });
});

api.get('/tasks/:id', requireAuth, (req, res) => {
  const task = tasks.findById(v.validateId(req.params.id));
  if (!task) throw new ApiError(404, 'NOT_FOUND', 'Task not found');
  sendSuccess(res, task);
});

api.post('/tasks', requireAuth, (req, res) => {
  const task = tasks.create(v.validateTaskBody(req.body, { isCreate: true }));
  res.location(`/api/tasks/${task.id}`);
  sendSuccess(res, task, { status: 201 });
});

api.put('/tasks/:id', requireAuth, (req, res) => {
  const id = v.validateId(req.params.id);
  const body = v.validateTaskBody(req.body, { isCreate: false });
  const task = tasks.update(id, body);
  if (!task) throw new ApiError(404, 'NOT_FOUND', 'Task not found');
  sendSuccess(res, task);
});

api.delete('/tasks/:id', requireAuth, (req, res) => {
  const id = v.validateId(req.params.id);
  if (!tasks.remove(id)) throw new ApiError(404, 'NOT_FOUND', 'Task not found');
  sendSuccess(res, { id });
});

// ---------- Dashboard ----------
api.get('/dashboard/stats', requireAuth, (req, res) => {
  sendSuccess(res, tasks.stats(v.validateStatsQuery(req.query)));
});

// ---------- System ----------
api.post('/system/reset-demo-data', requireAuth, (req, res) => {
  if (!config.allowDataReset) throw new ApiError(403, 'FORBIDDEN', 'Demo data reset is disabled');
  resetDemoData();
  sendSuccess(res, { message: 'Demo data reset' });
});

api.use((req, res, next) => next(new ApiError(404, 'NOT_FOUND', 'Endpoint not found')));
app.use('/api', api);

// ---------- Frontend (static + SPA fallback) ----------
const clientDir = path.join(__dirname, '..', 'public');
app.use(express.static(clientDir));
app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(clientDir, 'index.html')));

// ---------- Errors: one place that formats them ----------
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') err = new ApiError(400, 'INVALID_JSON', 'Request body is not valid JSON');
  if (err.type === 'entity.too.large') err = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is larger than 100 KB');
  if (!(err instanceof ApiError)) {
    console.error(err);
    err = new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong');
  }
  const error = { code: err.code, message: err.message };
  if (err.details) error.details = err.details;
  res.status(err.status).json({ success: false, error });
});

const server = app.listen(config.port, () => console.log(`TaskFlow running on http://localhost:${config.port}`));
const shutdown = () => server.close(() => { db.close(); process.exit(0); });
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
