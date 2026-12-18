// Task validation. Returns clean values or throws one 400 listing every invalid field.
const { ApiError } = require('./errors');

const STATUSES = ['pending', 'in_progress', 'completed'];
const PRIORITIES = ['low', 'medium', 'high'];
const SORT_FIELDS = { dueDate: 'due_date', createdAt: 'created_at' };

// Real calendar date as YYYY-MM-DD (rejects 2026-02-30).
function isValidDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

const fail = (details) => {
  throw new ApiError(400, 'VALIDATION_ERROR', 'Some fields are invalid', details);
};

// Used by POST (create) and PUT (full replacement). status/priority default on create only.
function validateTaskBody(body, { isCreate }) {
  const errors = [];
  const add = (field, message) => errors.push({ field, message });
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail([{ field: 'body', message: 'Body must be a JSON object' }]);

  const out = {};

  if (typeof body.title !== 'string' || body.title.trim() === '') add('title', 'Title is required');
  else if (body.title.trim().length < 3 || body.title.trim().length > 120) add('title', 'Title must be 3–120 characters');
  else out.title = body.title.trim();

  if (body.description === undefined || body.description === null) out.description = '';
  else if (typeof body.description !== 'string') add('description', 'Description must be text');
  else if (body.description.trim().length > 1000) add('description', 'Description must be at most 1000 characters');
  else out.description = body.description.trim();

  if (body.status === undefined && isCreate) out.status = 'pending';
  else if (!STATUSES.includes(body.status)) add('status', `Status must be one of: ${STATUSES.join(', ')}`);
  else out.status = body.status;

  if (body.priority === undefined && isCreate) out.priority = 'medium';
  else if (!PRIORITIES.includes(body.priority)) add('priority', `Priority must be one of: ${PRIORITIES.join(', ')}`);
  else out.priority = body.priority;

  if (body.dueDate === undefined || body.dueDate === null || body.dueDate === '') add('dueDate', 'Due date is required');
  else if (!isValidDate(body.dueDate)) add('dueDate', 'Due date must be a real date (YYYY-MM-DD)');
  else out.dueDate = body.dueDate;

  const who = typeof body.assignedTo === 'string' ? body.assignedTo.trim().replace(/\s+/g, ' ') : null;
  if (!who) add('assignedTo', 'Assigned to is required');
  else if (who.length < 2 || who.length > 80) add('assignedTo', 'Assigned to must be 2–80 characters');
  else out.assignedTo = who;

  if (errors.length) fail(errors);
  return out;
}

function validateId(raw) {
  if (!/^\d+$/.test(raw) || Number(raw) < 1 || !Number.isSafeInteger(Number(raw))) {
    fail([{ field: 'id', message: 'Task id must be a positive integer' }]);
  }
  return Number(raw);
}

function validateTaskQuery(q) {
  const errors = [];
  for (const [k, v] of Object.entries(q)) {
    if (typeof v !== 'string') errors.push({ field: k, message: `${k} must be given once` });
  }
  if (errors.length) fail(errors);
  const out = {};
  if (q.search) out.search = q.search.trim();
  if (q.status) STATUSES.includes(q.status) ? (out.status = q.status) : errors.push({ field: 'status', message: 'Unknown status' });
  if (q.priority) PRIORITIES.includes(q.priority) ? (out.priority = q.priority) : errors.push({ field: 'priority', message: 'Unknown priority' });
  out.sortBy = q.sortBy || 'dueDate';
  if (!SORT_FIELDS[out.sortBy]) errors.push({ field: 'sortBy', message: 'sortBy must be dueDate or createdAt' });
  out.order = q.order || 'asc';
  if (!['asc', 'desc'].includes(out.order)) errors.push({ field: 'order', message: 'order must be asc or desc' });
  if (errors.length) fail(errors);
  return out;
}

function validateStatsQuery(q) {
  const errors = [];
  let days = 7;
  if (q.days !== undefined) {
    days = Number(q.days);
    if (typeof q.days !== 'string' || !Number.isInteger(days) || days < 1 || days > 90) errors.push({ field: 'days', message: 'days must be 1–90' });
  }
  let today = new Date().toISOString().slice(0, 10);
  if (q.today !== undefined) {
    if (!isValidDate(q.today)) errors.push({ field: 'today', message: 'today must be YYYY-MM-DD' });
    else today = q.today;
  }
  if (errors.length) fail(errors);
  return { days, today };
}

module.exports = { validateTaskBody, validateId, validateTaskQuery, validateStatsQuery, STATUSES, PRIORITIES, SORT_FIELDS };
