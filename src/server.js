const express = require('express');
const path = require('path');
const db = require('./db');
const { verifyPassword, newToken, requireAuth } = require('./auth');
const { validateTask, STATUSES, PRIORITIES } = require('./validation');

const app = express();
app.use(express.json());

// Consistent JSON envelope: { success, data } or { success: false, error: { message, details? } }
const ok = (res, data, status = 200) => res.status(status).json({ success: true, data });
const fail = (res, status, message, details) =>
  res.status(status).json({ success: false, error: details ? { message, details } : { message } });

app.get('/api/health', (req, res) => ok(res, { status: 'ok' }));

// ---------- Auth ----------
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const details = {};
  if (!email || typeof email !== 'string') details.email = 'Email is required';
  if (!password || typeof password !== 'string') details.password = 'Password is required';
  if (Object.keys(details).length) return fail(res, 400, 'Validation failed', details);

  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
  if (!user || !verifyPassword(password, user.password_hash)) return fail(res, 401, 'Invalid email or password');

  const token = newToken();
  db.prepare("INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, datetime('now', '+1 day'))")
    .run(token, user.id);
  ok(res, { token, user: { id: user.id, email: user.email, name: user.name } });
});

app.get('/api/auth/me', requireAuth, (req, res) => ok(res, { user: req.user }));

app.post('/api/auth/logout', requireAuth, (req, res) => {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(req.token);
  ok(res, { message: 'Logged out' });
});

// ---------- Tasks ----------
app.get('/api/tasks', requireAuth, (req, res) => {
  const { search, status, priority, sort, order } = req.query;
  if (status && !STATUSES.includes(status)) return fail(res, 400, 'Invalid status filter');
  if (priority && !PRIORITIES.includes(priority)) return fail(res, 400, 'Invalid priority filter');

  const where = [];
  const params = [];
  if (search) { where.push('title LIKE ?'); params.push(`%${search}%`); }
  if (status) { where.push('status = ?'); params.push(status); }
  if (priority) { where.push('priority = ?'); params.push(priority); }

  // Whitelisted sort columns only (never interpolate user input directly).
  const sortCols = { due_date: 'due_date', created_at: 'created_at', title: 'title', priority: 'priority' };
  const col = sortCols[sort] || 'created_at';
  const dir = (order || (sort ? 'asc' : 'desc')).toLowerCase() === 'desc' ? 'DESC' : 'ASC';
  // Tasks without a due date go last when sorting by due date.
  const orderBy = col === 'due_date' ? `due_date IS NULL, due_date ${dir}` : `${col} ${dir}`;

  const sql = `SELECT * FROM tasks ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${orderBy}, id DESC`;
  ok(res, db.prepare(sql).all(...params));
});

const parseId = (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) { fail(res, 400, 'Invalid task id'); return null; }
  return id;
};

app.get('/api/tasks/:id', requireAuth, (req, res) => {
  const id = parseId(req, res); if (id === null) return;
  const task = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
  if (!task) return fail(res, 404, 'Task not found');
  ok(res, task);
});

app.post('/api/tasks', requireAuth, (req, res) => {
  const { errors, data } = validateTask(req.body);
  if (Object.keys(errors).length) return fail(res, 400, 'Validation failed', errors);
  const t = {
    title: data.title,
    description: data.description ?? '',
    status: data.status ?? 'pending',
    priority: data.priority ?? 'medium',
    due_date: data.due_date ?? null,
    assigned_to: data.assigned_to ?? '',
  };
  const r = db.prepare(
    'INSERT INTO tasks (title, description, status, priority, due_date, assigned_to) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(t.title, t.description, t.status, t.priority, t.due_date, t.assigned_to);
  ok(res, db.prepare('SELECT * FROM tasks WHERE id = ?').get(r.lastInsertRowid), 201);
});

const updateTask = (req, res) => {
  const id = parseId(req, res); if (id === null) return;
  if (!db.prepare('SELECT id FROM tasks WHERE id = ?').get(id)) return fail(res, 404, 'Task not found');
  const { errors, data } = validateTask(req.body, { partial: true });
  if (Object.keys(errors).length) return fail(res, 400, 'Validation failed', errors);
  const fields = Object.keys(data);
  if (fields.length) {
    const set = fields.map((f) => `${f} = ?`).join(', ');
    db.prepare(`UPDATE tasks SET ${set}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`)
      .run(...fields.map((f) => data[f]), id);
  }
  ok(res, db.prepare('SELECT * FROM tasks WHERE id = ?').get(id));
};
app.put('/api/tasks/:id', requireAuth, updateTask);
app.patch('/api/tasks/:id', requireAuth, updateTask);

app.delete('/api/tasks/:id', requireAuth, (req, res) => {
  const id = parseId(req, res); if (id === null) return;
  const r = db.prepare('DELETE FROM tasks WHERE id = ?').run(id);
  if (r.changes === 0) return fail(res, 404, 'Task not found');
  ok(res, { id, message: 'Task deleted' });
});

// ---------- Dashboard ----------
app.get('/api/dashboard/stats', requireAuth, (req, res) => {
  const counts = db.prepare('SELECT status, COUNT(*) AS c FROM tasks GROUP BY status').all();
  const by = Object.fromEntries(STATUSES.map((s) => [s, 0]));
  for (const r of counts) by[r.status] = r.c;
  const total = by.pending + by.in_progress + by.completed;
  const today = new Date().toISOString().slice(0, 10);
  ok(res, {
    total,
    completed: by.completed,
    in_progress: by.in_progress,
    pending: by.pending,
    status_distribution: STATUSES.map((s) => ({
      status: s, count: by[s], percentage: total ? Math.round((by[s] / total) * 100) : 0,
    })),
    recent_tasks: db.prepare('SELECT * FROM tasks ORDER BY created_at DESC, id DESC LIMIT 5').all(),
    upcoming_deadlines: db.prepare(
      "SELECT * FROM tasks WHERE due_date IS NOT NULL AND due_date >= ? AND status != 'completed' ORDER BY due_date ASC LIMIT 5"
    ).all(today),
  });
});

// Unknown API routes -> JSON 404; bad JSON -> 400.
app.use('/api', (req, res) => fail(res, 404, 'Endpoint not found'));
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return fail(res, 400, 'Invalid JSON body');
  console.error(err);
  fail(res, 500, 'Internal server error');
});

// ---------- Frontend ----------
app.use(express.static(path.join(__dirname, '..', 'public')));
app.get('*', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'index.html')));

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`TaskFlow running on http://localhost:${PORT}`));
