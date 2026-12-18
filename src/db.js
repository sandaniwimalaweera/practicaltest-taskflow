// SQLite access using Node's built-in driver (no native compile step needed).
const { DatabaseSync } = require('node:sqlite');
const path = require('path');
const fs = require('fs');
const { hashPassword } = require('./auth');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '..', 'data', 'taskflow.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','completed')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  due_date TEXT,
  assigned_to TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
`);

// Seed only on first run (empty tables), so data survives restarts.
function seed() {
  const userCount = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  if (userCount === 0) {
    db.prepare('INSERT INTO users (email, name, password_hash) VALUES (?, ?, ?)')
      .run('admin@taskflow.com', 'Admin', hashPassword('Admin123!'));
  }
  const taskCount = db.prepare('SELECT COUNT(*) AS c FROM tasks').get().c;
  if (taskCount === 0) {
    const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
    const samples = [
      ['Set up CI pipeline', 'Configure build and test on every push', 'completed', 'high', day(-5), 'Alice'],
      ['Design login page', 'Wireframes and final UI for sign-in', 'completed', 'medium', day(-2), 'Bob'],
      ['Write API documentation', 'Document all REST endpoints', 'in_progress', 'medium', day(3), 'Carol'],
      ['Implement task filters', 'Filter by status and priority', 'in_progress', 'high', day(2), 'Alice'],
      ['Database backups', 'Nightly SQLite backup job', 'pending', 'high', day(5), 'Dave'],
      ['Dashboard charts', 'Status distribution chart', 'pending', 'medium', day(7), 'Bob'],
      ['Fix date bug', 'Due dates shown in wrong timezone', 'pending', 'low', day(10), 'Carol'],
      ['Onboarding guide', 'Guide for new team members', 'pending', 'low', null, ''],
    ];
    const ins = db.prepare(
      'INSERT INTO tasks (title, description, status, priority, due_date, assigned_to) VALUES (?, ?, ?, ?, ?, ?)'
    );
    for (const s of samples) ins.run(...s);
  }
}
seed();

module.exports = db;
