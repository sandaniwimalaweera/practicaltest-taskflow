import { existsSync } from 'node:fs';
import path from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import express, { type ErrorRequestHandler, type Response } from 'express';
import { createToken, requireAuth, safeEqual } from './auth.ts';
import { config } from './config.ts';
import { loadSecret, resetDemoData } from './db.ts';
import { ApiError } from './errors.ts';
import { createTaskRepository } from './taskRepository.ts';
import {
  createTaskSchema, loginSchema, parse, parseId, statsQuerySchema, taskQuerySchema, updateTaskSchema,
} from './validation.ts';

const ok = (res: Response, data: unknown, meta?: object) =>
  res.json({ success: true, data, ...(meta && { meta }) });

const taskNotFound = () => new ApiError(404, 'NOT_FOUND', 'Task not found');

export function createApp(db: DatabaseSync) {
  const app = express();
  const tasks = createTaskRepository(db);
  const secret = loadSecret(db, config.authSecret);
  const user = { email: config.demo.email, name: config.demo.name };

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
    });
    next();
  });
  app.use(express.json({ limit: '100kb' }));

  // ---- Public routes ----
  app.get('/api/health', (_req, res) => {
    db.prepare('SELECT 1').get();
    ok(res, { status: 'ok' });
  });

  app.post('/api/auth/login', (req, res) => {
    const { email, password } = parse(loginSchema, req.body);
    const emailOk = safeEqual(email.toLowerCase(), config.demo.email.toLowerCase());
    const passwordOk = safeEqual(password, config.demo.password);
    // Same message either way, so it doesn't reveal which part was wrong.
    if (!emailOk || !passwordOk) throw new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
    ok(res, { ...createToken(user.email, secret, config.tokenTtlHours), user });
  });

  // ---- Everything below needs a valid token ----
  app.use('/api', requireAuth(secret));

  app.get('/api/auth/me', (_req, res) => { ok(res, { user }); });

  app.get('/api/tasks', (req, res) => {
    const filters = parse(taskQuerySchema, req.query);
    const list = tasks.findAll(filters);
    ok(res, list, { count: list.length, filters });
  });

  app.get('/api/tasks/:id', (req, res) => {
    const task = tasks.findById(parseId(req.params.id));
    if (!task) throw taskNotFound();
    ok(res, task);
  });

  app.post('/api/tasks', (req, res) => {
    const task = tasks.create(parse(createTaskSchema, req.body));
    ok(res.status(201).location(`/api/tasks/${task.id}`), task);
  });

  app.put('/api/tasks/:id', (req, res) => {
    const task = tasks.update(parseId(req.params.id), parse(updateTaskSchema, req.body));
    if (!task) throw taskNotFound();
    ok(res, task);
  });

  app.delete('/api/tasks/:id', (req, res) => {
    const id = parseId(req.params.id);
    if (!tasks.remove(id)) throw taskNotFound();
    ok(res, { id });
  });

  app.get('/api/dashboard/stats', (req, res) => {
    const { today, days } = parse(statsQuerySchema, req.query);
    ok(res, tasks.stats(today, days));
  });

  app.post('/api/system/reset-demo-data', (_req, res) => {
    if (!config.allowReset) throw new ApiError(403, 'FORBIDDEN', 'Resetting demo data is disabled');
    ok(res, { count: resetDemoData(db) });
  });

  app.use('/api', () => { throw new ApiError(404, 'NOT_FOUND', 'API route not found'); });

  // ---- React app: real files first, then index.html so /tasks works after a refresh ----
  if (existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist));
    app.get('/{*path}', (_req, res) => { res.sendFile(path.join(config.clientDist, 'index.html')); });
  }

  // ---- One place that formats every error ----
  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    let e: ApiError;
    if (err instanceof ApiError) e = err;
    else if (err?.type === 'entity.parse.failed') e = new ApiError(400, 'INVALID_JSON', 'Request body is not valid JSON');
    else if (err?.type === 'entity.too.large') e = new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
    else {
      console.error(err); // details go to the log, never to the client
      e = new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong');
    }
    res.status(e.status).json({
      success: false,
      error: { code: e.code, message: e.message, ...(e.details && { details: e.details }) },
    });
  };
  app.use(onError);
  return app;
}
