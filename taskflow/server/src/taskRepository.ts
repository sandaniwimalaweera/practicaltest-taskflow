import type { DatabaseSync, SQLOutputValue } from 'node:sqlite';
import { addDays } from './dates.ts';
import type { TaskInput, TaskQuery } from './validation.ts';

type Row = Record<string, SQLOutputValue>;

/** Database row (snake_case) → API object (camelCase). */
const toTask = (r: Row) => ({
  id: r.id, title: r.title, description: r.description, status: r.status, priority: r.priority,
  dueDate: r.due_date, assignedTo: r.assigned_to, createdAt: r.created_at, updatedAt: r.updated_at,
});

// User input picks a key; only these fixed strings ever reach the SQL.
const SORT_COLUMNS = { dueDate: 'due_date', createdAt: 'created_at' } as const;

const percent = (part: number, total: number) => (total ? Math.round((part / total) * 100) : 0);

/** All SQL for tasks lives here. */
export function createTaskRepository(db: DatabaseSync) {
  const findById = (id: number) => {
    const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id);
    return row ? toTask(row) : undefined;
  };

  return {
    findById,

    findAll(q: TaskQuery) {
      const where: string[] = [];
      const params: string[] = [];
      if (q.search) {
        // Escape % and _ so they match literally instead of acting as wildcards.
        where.push("title LIKE ? ESCAPE '\\'");
        params.push(`%${q.search.replace(/[\\%_]/g, '\\$&')}%`);
      }
      if (q.status) { where.push('status = ?'); params.push(q.status); }
      if (q.priority) { where.push('priority = ?'); params.push(q.priority); }
      const filter = where.length ? `WHERE ${where.join(' AND ')}` : '';
      const direction = q.order === 'desc' ? 'DESC' : 'ASC';
      // id breaks ties, so the order is always the same.
      return db
        .prepare(`SELECT * FROM tasks ${filter} ORDER BY ${SORT_COLUMNS[q.sortBy]} ${direction}, id ${direction}`)
        .all(...params).map(toTask);
    },

    create(t: TaskInput) {
      const now = new Date().toISOString();
      const { lastInsertRowid } = db.prepare(`INSERT INTO tasks
        (title, description, status, priority, due_date, assigned_to, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(t.title, t.description, t.status, t.priority, t.dueDate, t.assignedTo, now, now);
      return findById(Number(lastInsertRowid))!;
    },

    /** Returns undefined when the task doesn't exist. */
    update(id: number, t: TaskInput) {
      db.prepare(`UPDATE tasks SET title = ?, description = ?, status = ?, priority = ?,
        due_date = ?, assigned_to = ?, updated_at = ? WHERE id = ?`)
        .run(t.title, t.description, t.status, t.priority, t.dueDate, t.assignedTo, new Date().toISOString(), id);
      return findById(id);
    },

    remove: (id: number) => Number(db.prepare('DELETE FROM tasks WHERE id = ?').run(id).changes) > 0,

    stats(today: string, days: number) {
      // COUNT(CASE …) ignores rows where the condition is false, so one query gives every total.
      const t = db.prepare(`SELECT COUNT(*) AS total,
          COUNT(CASE WHEN status = 'completed' THEN 1 END) AS completed,
          COUNT(CASE WHEN status = 'in_progress' THEN 1 END) AS inProgress,
          COUNT(CASE WHEN status = 'pending' THEN 1 END) AS pending,
          COUNT(CASE WHEN status <> 'completed' AND due_date < ? THEN 1 END) AS overdue,
          COUNT(CASE WHEN priority = 'high' THEN 1 END) AS high,
          COUNT(CASE WHEN priority = 'medium' THEN 1 END) AS medium,
          COUNT(CASE WHEN priority = 'low' THEN 1 END) AS low
        FROM tasks`).get(today) as Record<string, number>;
      const { total, completed, inProgress, pending, overdue, high, medium, low } = t;
      const share = (count: number) => ({ count, percentage: percent(count, total) });
      return {
        totals: { total, completed, inProgress, pending, overdue },
        completionRate: percent(completed, total),
        statusDistribution: [
          { status: 'completed', ...share(completed) },
          { status: 'in_progress', ...share(inProgress) },
          { status: 'pending', ...share(pending) },
        ],
        priorityDistribution: [
          { priority: 'high', ...share(high) },
          { priority: 'medium', ...share(medium) },
          { priority: 'low', ...share(low) },
        ],
        recentTasks: db.prepare('SELECT * FROM tasks ORDER BY created_at DESC, id DESC LIMIT 5').all().map(toTask),
        upcomingDeadlines: db.prepare(`SELECT * FROM tasks
          WHERE status <> 'completed' AND due_date <= ? ORDER BY due_date, id LIMIT 6`)
          .all(addDays(today, days)).map(toTask),
      };
    },
  };
}
