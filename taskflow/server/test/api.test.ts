import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { createApp } from '../src/app.ts';
import { openDb } from '../src/db.ts';

let base = '';
let token = '';
let close = () => {};
const valid = { title: 'Write tests', dueDate: '2026-12-20', assignedTo: 'Kaushalya' };

async function call(method: string, url: string, body?: unknown, auth = token) {
  const res = await fetch(base + url, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth && { Authorization: `Bearer ${auth}` }) },
    body: typeof body === 'string' ? body : body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, headers: res.headers, body: (await res.json()) as any };
}
const fields = (r: any) => r.body.error.details.map((d: any) => d.field).sort();

before(async () => {
  const db = openDb(':memory:');
  const server = createApp(db).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  close = () => { server.close(); server.closeAllConnections(); };
  const r = await call('POST', '/auth/login', { email: 'admin@taskflow.com', password: 'Admin123!' });
  token = r.body.data.token;
});
after(() => close());

test('auth: rejects bad login, missing token and tampered token', async () => {
  assert.equal((await call('POST', '/auth/login', { email: 'admin@taskflow.com', password: 'no' })).status, 401);
  assert.equal((await call('POST', '/auth/login', {})).status, 400);
  assert.equal((await call('GET', '/tasks', undefined, '')).status, 401);
  assert.equal((await call('GET', '/tasks', undefined, token + 'x')).status, 401);
  assert.equal((await call('GET', '/auth/me')).body.data.user.email, 'admin@taskflow.com');
});

test('seed: 12 tasks with the documented split', async () => {
  const { body } = await call('GET', '/dashboard/stats');
  const { total, completed, inProgress, pending } = body.data.totals;
  assert.deepEqual([total, completed, inProgress, pending], [12, 4, 3, 5]);
  assert.deepEqual(body.data.priorityDistribution.map((p: any) => p.count), [5, 5, 2]);
  assert.equal(body.data.completionRate, 33);
  assert.equal(body.data.recentTasks.length, 5);
});

test('CRUD: create, read, update, delete', async () => {
  const created = await call('POST', '/tasks', { ...valid, title: '  Write tests  ', assignedTo: ' A   B ' });
  assert.equal(created.status, 201);
  const task = created.body.data;
  assert.equal(created.headers.get('location'), `/api/tasks/${task.id}`);
  assert.deepEqual([task.title, task.assignedTo, task.status, task.priority], ['Write tests', 'A B', 'pending', 'medium']);

  const noStatus = await call('PUT', `/tasks/${task.id}`, valid);
  assert.deepEqual(fields(noStatus), ['priority', 'status']);
  const updated = await call('PUT', `/tasks/${task.id}`, { ...valid, status: 'completed', priority: 'low' });
  assert.equal(updated.body.data.status, 'completed');

  assert.deepEqual((await call('DELETE', `/tasks/${task.id}`)).body.data, { id: task.id });
  assert.equal((await call('GET', `/tasks/${task.id}`)).status, 404);
  assert.equal((await call('DELETE', `/tasks/${task.id}`)).status, 404);
});

test('validation: lists every invalid field', async () => {
  assert.deepEqual(fields(await call('POST', '/tasks', {})), ['assignedTo', 'dueDate', 'title']);
  const bad = await call('POST', '/tasks', { title: 'ab', dueDate: '2026-02-30', assignedTo: 'x', status: 'done', description: 'x'.repeat(1001) });
  assert.equal(bad.status, 400);
  assert.deepEqual(fields(bad), ['assignedTo', 'description', 'dueDate', 'status', 'title']);
  assert.equal((await call('POST', '/tasks', '{oops')).status, 400);
  assert.equal((await call('POST', '/tasks', { ...valid, description: 'x'.repeat(110_000) })).status, 413);
  assert.equal((await call('GET', '/tasks/abc')).status, 400);
  assert.equal((await call('POST', '/tasks')).status, 400);
});

test('list: search, filter, sort and bad query values', async () => {
  const pending = (await call('GET', '/tasks?status=pending&priority=high')).body;
  assert.ok(pending.data.length > 0);
  assert.ok(pending.data.every((t: any) => t.status === 'pending' && t.priority === 'high'));
  assert.equal(pending.meta.count, pending.data.length);
  assert.equal((await call('GET', '/tasks?search=SSL')).body.data.length, 1);
  assert.equal((await call('GET', '/tasks?search=%25')).body.data.length, 0);
  const dates = (await call('GET', '/tasks?order=desc')).body.data.map((t: any) => t.dueDate);
  assert.deepEqual(dates, [...dates].sort().reverse());
  assert.equal((await call('GET', '/tasks?status=nope')).status, 400);
  assert.equal((await call('GET', '/tasks?status=pending&status=completed')).status, 400);
  assert.equal((await call('GET', '/tasks?sortBy=title')).status, 400);
});

test('dashboard: window and overdue follow the "today" parameter', async () => {
  const { data } = (await call('GET', '/dashboard/stats?today=2000-01-01&days=1')).body;
  assert.equal(data.totals.overdue, 0);
  assert.equal(data.upcomingDeadlines.length, 0);
  assert.equal((await call('GET', '/dashboard/stats?days=91')).status, 400);
});
