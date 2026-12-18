// 12 sample tasks: 4 completed, 3 in progress, 5 pending; 5 high, 5 medium, 2 low.
// Due dates are relative to "today", so there is always overdue, due-soon and later work.
const { db, getMeta, setMeta } = require('./db');

const SAMPLE_TASKS = [
  // [title, description, status, priority, dueInDays, assignedTo]
  ['Set up CI pipeline', 'Run build and tests on every push.', 'completed', 'high', -10, 'Priya Shah'],
  ['Design login page', 'Wireframes and final UI for sign-in.', 'completed', 'medium', -7, 'Daniel Kim'],
  ['Configure staging server', 'Provision staging and deploy the latest build.', 'completed', 'high', -4, 'Marcus Lee'],
  ['Write onboarding guide', 'Guide for new team members.', 'completed', 'low', -2, 'Sofia Rossi'],
  ['Write API documentation', 'Document every REST endpoint with examples.', 'in_progress', 'medium', 2, 'Daniel Kim'],
  ['Implement task filters', 'Filter by status and priority on the server.', 'in_progress', 'high', 1, 'Priya Shah'],
  ['Dashboard charts', 'Status distribution and deadlines widgets.', 'in_progress', 'medium', 5, 'Marcus Lee'],
  ['Fix timezone bug', 'Due dates show one day early for some users.', 'pending', 'high', -1, 'Sofia Rossi'],
  ['Nightly database backups', 'Back up the SQLite volume every night.', 'pending', 'high', 0, 'Marcus Lee'],
  ['Accessibility review', 'Check contrast, focus order and labels.', 'pending', 'medium', 4, 'Priya Shah'],
  ['Customer feedback survey', 'Draft questions for the quarterly survey.', 'pending', 'medium', 12, 'Daniel Kim'],
  ['Clean up old branches', 'Delete merged branches in the repo.', 'pending', 'low', 20, 'Sofia Rossi'],
];

const dayOffset = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

function insertSamples() {
  const ins = db.prepare(
    'INSERT INTO tasks (title, description, status, priority, due_date, assigned_to) VALUES (?, ?, ?, ?, ?, ?)'
  );
  for (const [title, desc, status, priority, due, who] of SAMPLE_TASKS) {
    ins.run(title, desc, status, priority, dayOffset(due), who);
  }
}

// First start only: presence of seeded_at stops re-seeding (even if all tasks are later deleted).
function seedIfNeeded() {
  if (getMeta('seeded_at')) return;
  db.exec('BEGIN');
  try {
    insertSamples();
    setMeta('seeded_at', new Date().toISOString());
    db.exec('COMMIT');
    console.log('Seeded 12 sample tasks');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// Delete all tasks, restart ids at 1, re-insert samples — in one transaction.
function resetDemoData() {
  db.exec('BEGIN');
  try {
    db.exec("DELETE FROM tasks; DELETE FROM sqlite_sequence WHERE name = 'tasks';");
    insertSamples();
    setMeta('seeded_at', new Date().toISOString());
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

module.exports = { seedIfNeeded, resetDemoData };
