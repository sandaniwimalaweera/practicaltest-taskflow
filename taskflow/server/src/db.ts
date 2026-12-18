import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { addDays, todayLocal } from './dates.ts';

// The CHECK constraints repeat the API rules, so bad data can't get in even if the API has a bug.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS tasks (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  title       TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 3 AND 120),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed')),
  priority    TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  due_date    TEXT NOT NULL CHECK (due_date IS date(due_date)),
  assigned_to TEXT NOT NULL CHECK (length(trim(assigned_to)) BETWEEN 2 AND 80),
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_priority ON tasks(priority);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON tasks(created_at);
CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`;

// [title, description, status, priority, days from today, assignee]
const SAMPLE_TASKS: [string, string, string, string, number, string][] = [
  ['Set up staging server', 'Provision the box and install Docker.', 'completed', 'high', -10, 'Nimal Perera'],
  ['Write onboarding guide', 'First-week checklist for new engineers.', 'completed', 'medium', -7, 'Sara Khan'],
  ['Fix invoice rounding bug', 'Totals are off by one cent on some orders.', 'completed', 'high', -4, 'Daniel Lee'],
  ['Choose an icon set', '', 'completed', 'low', -2, 'Maya Silva'],
  ['Build CSV export', 'Export the filtered list, not everything.', 'in_progress', 'high', -1, 'Nimal Perera'],
  ['Review access permissions', 'Remove accounts that are no longer used.', 'in_progress', 'medium', 2, 'Sara Khan'],
  ['Improve search speed', 'Measure first, then add indexes.', 'in_progress', 'high', 5, 'Daniel Lee'],
  ['Renew SSL certificate', 'Expires soon. Automate it if possible.', 'pending', 'high', -2, 'Maya Silva'],
  ['Prepare sprint demo', 'Slides and a five-minute walkthrough.', 'pending', 'medium', 0, 'Nimal Perera'],
  ['Test backup restore', 'Restore last night\'s backup to staging.', 'pending', 'medium', 3, 'Sara Khan'],
  ['Plan team workshop', 'Pick a date and collect topics.', 'pending', 'low', 12, 'Daniel Lee'],
  ['Draft Q1 roadmap', 'Collect input from every team lead.', 'pending', 'medium', 20, 'Maya Silva'],
];

export function openDb(file: string): DatabaseSync {
  if (file !== ':memory:') mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec(SCHEMA);
  // Seed once. The marker (not "is the table empty?") means deleting every task survives a restart.
  if (!getMeta(db, 'seeded_at')) resetDemoData(db);
  return db;
}

export function getMeta(db: DatabaseSync, key: string): string | undefined {
  return db.prepare('SELECT value FROM app_meta WHERE key = ?').get(key)?.value as string | undefined;
}

export function setMeta(db: DatabaseSync, key: string, value: string) {
  db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run(key, value);
}

/** Uses the configured secret, or generates one and keeps it so restarts don't sign people out. */
export function loadSecret(db: DatabaseSync, configured: string): string {
  if (configured) return configured;
  const saved = getMeta(db, 'auth_secret');
  if (saved) return saved;
  const secret = randomBytes(32).toString('hex');
  setMeta(db, 'auth_secret', secret);
  return secret;
}

/** Replaces all tasks with the samples. One transaction: it fully happens or not at all. */
export function resetDemoData(db: DatabaseSync): number {
  const today = todayLocal();
  db.exec('BEGIN');
  try {
    db.exec("DELETE FROM tasks; DELETE FROM sqlite_sequence WHERE name = 'tasks'");
    const insert = db.prepare(`INSERT INTO tasks
      (title, description, status, priority, due_date, assigned_to, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    SAMPLE_TASKS.forEach(([title, description, status, priority, offset, assignee], i) => {
      // Space creation times one hour apart so "recent tasks" has a clear order.
      const created = new Date(Date.now() - (SAMPLE_TASKS.length - i) * 3_600_000).toISOString();
      insert.run(title, description, status, priority, addDays(today, offset), assignee, created, created);
    });
    setMeta(db, 'seeded_at', new Date().toISOString());
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
  return SAMPLE_TASKS.length;
}
