// Input validation for tasks. Returns { errors, data } where errors is a field->message map.
const STATUSES = ['pending', 'in_progress', 'completed'];
const PRIORITIES = ['low', 'medium', 'high'];

function isValidDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

// partial=true for updates: only validate fields that are present.
function validateTask(body, { partial = false } = {}) {
  const errors = {};
  const data = {};
  body = body || {};

  if (!partial || body.title !== undefined) {
    if (typeof body.title !== 'string' || body.title.trim() === '') errors.title = 'Title is required';
    else if (body.title.trim().length > 200) errors.title = 'Title must be at most 200 characters';
    else data.title = body.title.trim();
  }
  if (body.description !== undefined && body.description !== null) {
    if (typeof body.description !== 'string') errors.description = 'Description must be a string';
    else if (body.description.length > 2000) errors.description = 'Description must be at most 2000 characters';
    else data.description = body.description;
  }
  if (body.status !== undefined) {
    if (!STATUSES.includes(body.status)) errors.status = `Status must be one of: ${STATUSES.join(', ')}`;
    else data.status = body.status;
  }
  if (body.priority !== undefined) {
    if (!PRIORITIES.includes(body.priority)) errors.priority = `Priority must be one of: ${PRIORITIES.join(', ')}`;
    else data.priority = body.priority;
  }
  if (body.due_date !== undefined) {
    if (body.due_date === null || body.due_date === '') data.due_date = null;
    else if (typeof body.due_date !== 'string' || !isValidDate(body.due_date)) errors.due_date = 'Due date must be a valid date (YYYY-MM-DD)';
    else data.due_date = body.due_date;
  }
  if (body.assigned_to !== undefined && body.assigned_to !== null) {
    if (typeof body.assigned_to !== 'string') errors.assigned_to = 'Assigned to must be a string';
    else if (body.assigned_to.length > 100) errors.assigned_to = 'Assigned to must be at most 100 characters';
    else data.assigned_to = body.assigned_to.trim();
  }
  return { errors, data };
}

module.exports = { validateTask, STATUSES, PRIORITIES };
