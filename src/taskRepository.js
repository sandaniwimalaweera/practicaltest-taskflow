// All task SQL lives here. Rows are converted to camelCase JSON by toTask().
const { db } = require('./db');
const { SORT_FIELDS } = require('./validation');

const toTask = (r) =>
  r && {
    id: r.id,
    title: r.title,
    description: r.description,
    status: r.status,
    priority: r.priority,
    dueDate: r.due_date,
    assignedTo: r.assigned_to,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };

function findAll({ search, status, priority, sortBy, order }) {
  const where = [];
  const params = [];
  if (search) { where.push("title LIKE ? ESCAPE '\\'"); params.push(`%${search.replace(/[\\%_]/g, '\\$&')}%`); }
  if (status) { where.push('status = ?'); params.push(status); }
  if (priority) { where.push('priority = ?'); params.push(priority); }
  // Column + direction come from a whitelist, never from raw user input.
  const col = SORT_FIELDS[sortBy];
  const dir = order === 'desc' ? 'DESC' : 'ASC';
  const sql = `SELECT * FROM tasks ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${col} ${dir}, id ${dir}`;
  return db.prepare(sql).all(...params).map(toTask);
}

const findById = (id) => toTask(db.prepare('SELECT * FROM tasks WHERE id = ?').get(id));

function create(t) {
  const r = db.prepare(
    'INSERT INTO tasks (title, description, status, priority, due_date, assigned_to) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(t.title, t.description, t.status, t.priority, t.dueDate, t.assignedTo);
  return findById(Number(r.lastInsertRowid));
}

function update(id, t) {
  const r = db.prepare(
    'UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?, due_date = ?, assigned_to = ? WHERE id = ?'
  ).run(t.title, t.description, t.status, t.priority, t.dueDate, t.assignedTo, id);
  return r.changes ? findById(id) : null;
}

const remove = (id) => db.prepare('DELETE FROM tasks WHERE id = ?').run(id).changes > 0;

function stats({ days, today }) {
  const t = db.prepare(`
    SELECT COUNT(*) AS total,
      COALESCE(SUM(status = 'completed'), 0) AS completed,
      COALESCE(SUM(status = 'in_progress'), 0) AS inProgress,
      COALESCE(SUM(status = 'pending'), 0) AS pending,
      COALESCE(SUM(status != 'completed' AND due_date < ?), 0) AS overdue
    FROM tasks`).get(today);
  const pct = (n) => (t.total ? Math.round((n / t.total) * 100) : 0);
  const prio = Object.fromEntries(
    db.prepare('SELECT priority, COUNT(*) AS c FROM tasks GROUP BY priority').all().map((r) => [r.priority, r.c])
  );
  return {
    totals: { total: t.total, completed: t.completed, inProgress: t.inProgress, pending: t.pending, overdue: t.overdue },
    completionRate: pct(t.completed),
    statusDistribution: [
      ['completed', t.completed], ['in_progress', t.inProgress], ['pending', t.pending],
    ].map(([status, count]) => ({ status, count, percentage: pct(count) })),
    priorityDistribution: ['high', 'medium', 'low'].map((p) => ({ priority: p, count: prio[p] || 0, percentage: pct(prio[p] || 0) })),
    recentTasks: db.prepare('SELECT * FROM tasks ORDER BY created_at DESC, id DESC LIMIT 5').all().map(toTask),
    upcomingDeadlines: db.prepare(
      "SELECT * FROM tasks WHERE status != 'completed' AND due_date <= date(?, '+' || ? || ' days') ORDER BY due_date ASC, id ASC LIMIT 6"
    ).all(today, days).map(toTask),
  };
}

module.exports = { findAll, findById, create, update, remove, stats };
