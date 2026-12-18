// TaskFlow frontend: a small vanilla-JS single-page app (no build step).
// Routes: /login, / (dashboard), /tasks (filters in URL), /settings, anything else -> not found.

const TOKEN_KEY = 'taskflow.token';
const STATUS = { pending: 'Pending', in_progress: 'In Progress', completed: 'Completed' };
const PRIORITY = { high: 'High', medium: 'Medium', low: 'Low' };
const $app = document.getElementById('app');
let currentUser = null;
let listController = null; // AbortController for the in-flight task list request

// ---------- Helpers ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todayLocal = () => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };
const fmtDate = (s) => (s ? new Date(s.length === 10 ? s + 'T00:00:00' : s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const statusBadge = (s) => `<span class="badge s-${s}">${STATUS[s] || esc(s)}</span>`;
const priorityBadge = (p) => `<span class="badge p-${p}">${PRIORITY[p] || esc(p)}</span>`;
function dueLabel(task) {
  const today = todayLocal();
  if (task.status !== 'completed' && task.dueDate < today) return `<span class="overdue">${fmtDate(task.dueDate)} · Overdue</span>`;
  if (task.dueDate === today) return `<strong>${fmtDate(task.dueDate)} · Today</strong>`;
  return fmtDate(task.dueDate);
}
function toast(msg, type = '') {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

// ---------- API client: adds token, unwraps envelope, handles 401 globally ----------
class ApiError extends Error {
  constructor(status, body) {
    super(body?.error?.message || 'Request failed');
    this.status = status;
    this.code = body?.error?.code;
    this.fieldErrors = Object.fromEntries((body?.error?.details || []).map((d) => [d.field, d.message]));
  }
}
async function api(path, { method = 'GET', body, signal } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined, signal });
  const json = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401 && path !== '/auth/login') {
      localStorage.removeItem(TOKEN_KEY);
      currentUser = null;
      navigate('/login?expired=1&next=' + encodeURIComponent(location.pathname + location.search), true);
    }
    throw new ApiError(res.status, json);
  }
  return json;
}

// ---------- Router ----------
function navigate(url, replace = false) {
  history[replace ? 'replaceState' : 'pushState']({}, '', url);
  render();
}
window.addEventListener('popstate', render);
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-link]');
  if (a && !e.ctrlKey && !e.metaKey) { e.preventDefault(); navigate(a.getAttribute('href')); }
});
// Press "/" anywhere to focus search
document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
    const s = document.getElementById('search');
    if (s) { e.preventDefault(); s.focus(); }
  }
});

async function render() {
  const path = location.pathname;
  if (path === '/login') return currentUser ? navigate(new URLSearchParams(location.search).get('next') || '/', true) : renderLogin();
  if (!currentUser) return navigate('/login?next=' + encodeURIComponent(path + location.search), true);
  if (path === '/') return renderDashboard();
  if (path === '/tasks') return renderTasks();
  if (path === '/settings') return renderSettings();
  layout('Not found', `<div class="empty"><h3>Page not found</h3><p><a href="/" data-link>Back to dashboard</a></p></div>`);
}

function layout(title, inner) {
  const p = location.pathname;
  $app.innerHTML = `
  <div class="layout">
    <nav class="sidebar">
      <h1>TaskFlow</h1>
      <a href="/" data-link class="${p === '/' ? 'active' : ''}">Dashboard</a>
      <a href="/tasks" data-link class="${p === '/tasks' ? 'active' : ''}">All Tasks</a>
      <a href="/settings" data-link class="${p === '/settings' ? 'active' : ''}">Settings</a>
    </nav>
    <div class="main">
      <header class="topbar">
        <h2>${esc(title)}</h2>
        <div><span class="muted">${esc(currentUser?.name)}</span> <button class="btn btn-sm" id="logout">Sign out</button></div>
      </header>
      <section class="content" id="content">${inner}</section>
    </div>
  </div>`;
  document.getElementById('logout').onclick = () => {
    localStorage.removeItem(TOKEN_KEY);
    currentUser = null;
    navigate('/login');
  };
}

// ---------- Login ----------
function renderLogin() {
  const params = new URLSearchParams(location.search);
  $app.innerHTML = `
  <div class="login-wrap"><div class="card login-card">
    <h2 style="margin-top:0">Sign in to TaskFlow</h2>
    ${params.get('expired') ? '<div class="alert">Your session has expired. Please sign in again.</div>' : ''}
    <div id="login-error"></div>
    <form id="login-form" novalidate>
      <div class="field"><label for="email">Email</label><input id="email" type="email" autocomplete="username" required /></div>
      <div class="field"><label for="password">Password</label><input id="password" type="password" autocomplete="current-password" required /></div>
      <button class="btn btn-primary" style="width:100%" type="submit">Sign in</button>
    </form>
    <div class="hint">Demo account: admin@taskflow.com / Admin123!</div>
  </div></div>`;
  const form = document.getElementById('login-form');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const email = form.email.value.trim();
    const password = form.password.value;
    const errBox = document.getElementById('login-error');
    if (!email || !password) { errBox.innerHTML = '<div class="alert">Enter your email and password.</div>'; return; }
    const btn = form.querySelector('button');
    btn.disabled = true; btn.textContent = 'Signing in…';
    try {
      const { data } = await api('/auth/login', { method: 'POST', body: { email, password } });
      localStorage.setItem(TOKEN_KEY, data.token);
      currentUser = data.user;
      navigate(params.get('next') || '/', true);
    } catch (err) {
      errBox.innerHTML = `<div class="alert">${esc(err.message)}</div>`;
      btn.disabled = false; btn.textContent = 'Sign in';
    }
  };
}

// ---------- Dashboard ----------
async function renderDashboard() {
  layout('Dashboard', '<p class="muted">Loading…</p>');
  let d;
  try {
    ({ data: d } = await api(`/dashboard/stats?days=7&today=${todayLocal()}`));
  } catch (err) {
    if (err.status !== 401) document.getElementById('content').innerHTML = `<div class="empty">Could not load dashboard: ${esc(err.message)}</div>`;
    return;
  }
  const card = (label, value, href) => `<a class="card" href="${href}" data-link><div class="stat-label">${label}</div><div class="stat-value">${value}</div></a>`;
  const color = { completed: 'var(--completed)', in_progress: 'var(--in_progress)', pending: 'var(--pending)' };
  const taskRow = (t, right) => `<div class="list-item"><div><div>${esc(t.title)}</div><div class="desc">${esc(t.assignedTo)}</div></div>${right}</div>`;
  document.getElementById('content').innerHTML = `
    <div class="cards">
      ${card('Total Tasks', d.totals.total, '/tasks')}
      ${card('Completed', d.totals.completed, '/tasks?status=completed')}
      ${card('In Progress', d.totals.inProgress, '/tasks?status=in_progress')}
      ${card('Pending', d.totals.pending, '/tasks?status=pending')}
    </div>
    <div class="grid-2">
      <div class="card"><h3>Recent Tasks</h3>
        ${d.recentTasks.length ? d.recentTasks.map((t) => taskRow(t, statusBadge(t.status))).join('') : '<p class="muted">No tasks yet.</p>'}
      </div>
      <div class="card"><h3>Status Distribution</h3>
        <p class="muted" style="margin-top:0">Completion rate: <strong>${d.completionRate}%</strong> · Overdue: <strong>${d.totals.overdue}</strong></p>
        ${d.statusDistribution.map((s) => `
          <div style="display:flex;justify-content:space-between"><span>${STATUS[s.status]}</span><span>${s.count} (${s.percentage}%)</span></div>
          <div class="bar"><span style="width:${s.percentage}%;background:${color[s.status]}"></span></div>`).join('')}
      </div>
      <div class="card"><h3>Upcoming Deadlines</h3>
        ${d.upcomingDeadlines.length ? d.upcomingDeadlines.map((t) => taskRow(t, `<div style="text-align:right">${dueLabel(t)}<br>${priorityBadge(t.priority)}</div>`)).join('') : '<p class="muted">Nothing due in the next 7 days.</p>'}
      </div>
    </div>`;
}

// ---------- Tasks ----------
async function renderTasks() {
  const q = new URLSearchParams(location.search);
  const opts = (map, sel) => Object.entries(map).map(([v, l]) => `<option value="${v}" ${sel === v ? 'selected' : ''}>${l}</option>`).join('');
  layout('All Tasks', `
    <div class="toolbar">
      <input id="search" type="search" placeholder="Search by title… (press /)" value="${esc(q.get('search') || '')}" />
      <select id="f-status"><option value="">All statuses</option>${opts(STATUS, q.get('status'))}</select>
      <select id="f-priority"><option value="">All priorities</option>${opts(PRIORITY, q.get('priority'))}</select>
      <select id="f-order">
        <option value="asc" ${q.get('order') !== 'desc' ? 'selected' : ''}>Due date: soonest first</option>
        <option value="desc" ${q.get('order') === 'desc' ? 'selected' : ''}>Due date: latest first</option>
      </select>
      <button class="btn btn-primary" id="new-task">+ New Task</button>
    </div>
    <div id="task-list"><p class="muted">Loading…</p></div>`);

  // Filters live in the URL so refresh/share/back all work.
  const setParam = (k, v) => {
    const p = new URLSearchParams(location.search);
    v ? p.set(k, v) : p.delete(k);
    history.replaceState({}, '', '/tasks' + (p.toString() ? '?' + p : ''));
    loadTasks();
  };
  let timer;
  document.getElementById('search').oninput = (e) => { clearTimeout(timer); timer = setTimeout(() => setParam('search', e.target.value.trim()), 300); };
  document.getElementById('f-status').onchange = (e) => setParam('status', e.target.value);
  document.getElementById('f-priority').onchange = (e) => setParam('priority', e.target.value);
  document.getElementById('f-order').onchange = (e) => setParam('order', e.target.value === 'desc' ? 'desc' : '');
  document.getElementById('new-task').onclick = () => openTaskModal(null);
  loadTasks();
}

async function loadTasks() {
  const box = document.getElementById('task-list');
  if (!box) return;
  const q = new URLSearchParams(location.search);
  const params = new URLSearchParams({ sortBy: 'dueDate', order: q.get('order') === 'desc' ? 'desc' : 'asc' });
  for (const k of ['search', 'status', 'priority']) if (q.get(k)) params.set(k, q.get(k));

  listController?.abort(); // cancel older request so it can't overwrite a newer one
  listController = new AbortController();
  let res;
  try {
    res = await api(`/tasks?${params}`, { signal: listController.signal });
  } catch (err) {
    if (err.name === 'AbortError' || err.status === 401) return;
    box.innerHTML = `<div class="empty">Could not load tasks: ${esc(err.message)}</div>`;
    return;
  }
  const tasks = res.data;
  const filtered = ['search', 'status', 'priority'].some((k) => q.get(k));
  if (!tasks.length) {
    box.innerHTML = filtered
      ? `<div class="empty"><h3>No tasks match your filters</h3><p><a href="/tasks" data-link>Clear filters</a></p></div>`
      : `<div class="empty"><h3>No tasks yet</h3><p>Create your first task to get started.</p></div>`;
    return;
  }
  box.innerHTML = `
    <p class="muted">${res.meta.count} task${res.meta.count === 1 ? '' : 's'}</p>
    <div class="table-wrap"><table>
      <thead><tr><th>Title</th><th>Status</th><th>Priority</th><th>Due date</th><th>Assigned to</th><th>Created</th><th></th></tr></thead>
      <tbody>${tasks.map((t) => `
        <tr>
          <td><strong>${esc(t.title)}</strong>${t.description ? `<div class="desc">${esc(t.description)}</div>` : ''}</td>
          <td>${statusBadge(t.status)}</td>
          <td>${priorityBadge(t.priority)}</td>
          <td>${dueLabel(t)}</td>
          <td>${esc(t.assignedTo)}</td>
          <td>${fmtDate(t.createdAt)}</td>
          <td style="white-space:nowrap">
            <button class="btn btn-sm" data-edit="${t.id}">Edit</button>
            <button class="btn btn-sm" data-delete="${t.id}" data-title="${esc(t.title)}">Delete</button>
          </td>
        </tr>`).join('')}
      </tbody>
    </table></div>`;
  box.querySelectorAll('[data-edit]').forEach((b) => (b.onclick = () => openTaskModal(Number(b.dataset.edit))));
  box.querySelectorAll('[data-delete]').forEach((b) => (b.onclick = () => confirmDelete(Number(b.dataset.delete), b.dataset.title)));
}

// Client-side validation mirrors the API rules (API remains the source of truth).
function validateForm(v) {
  const e = {};
  const title = v.title.trim();
  if (!title) e.title = 'Title is required';
  else if (title.length < 3 || title.length > 120) e.title = 'Title must be 3–120 characters';
  if (v.description.trim().length > 1000) e.description = 'Description must be at most 1000 characters';
  if (!v.dueDate) e.dueDate = 'Due date is required';
  const who = v.assignedTo.trim().replace(/\s+/g, ' ');
  if (!who) e.assignedTo = 'Assigned to is required';
  else if (who.length < 2 || who.length > 80) e.assignedTo = 'Assigned to must be 2–80 characters';
  return e;
}

function openModal(html, onReady) {
  const prev = document.activeElement;
  const backdrop = document.createElement('div');
  backdrop.className = 'backdrop';
  backdrop.innerHTML = `<div class="modal" role="dialog" aria-modal="true">${html}</div>`;
  document.body.appendChild(backdrop);
  const close = () => { backdrop.remove(); document.removeEventListener('keydown', onKey); prev?.focus?.(); };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') { // simple focus trap
      const f = backdrop.querySelectorAll('input,select,textarea,button');
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('mousedown', (e) => { if (e.target === backdrop) close(); });
  onReady(backdrop, close);
}

async function openTaskModal(id) {
  let task = { title: '', description: '', status: 'pending', priority: 'medium', dueDate: '', assignedTo: '' };
  if (id) {
    try {
      ({ data: task } = await api(`/tasks/${id}`)); // re-read so we never edit stale data
    } catch (err) {
      if (err.status === 404) { toast('That task no longer exists.', 'error'); loadTasks(); }
      else if (err.status !== 401) toast(err.message, 'error');
      return;
    }
  }
  const opts = (map, sel) => Object.entries(map).map(([v, l]) => `<option value="${v}" ${sel === v ? 'selected' : ''}>${l}</option>`).join('');
  const field = (name, label, input) => `<div class="field"><label for="m-${name}">${label}</label>${input}<div class="field-error" data-err="${name}"></div></div>`;
  openModal(`
    <h3>${id ? 'Edit task' : 'New task'}</h3>
    <form id="task-form" novalidate>
      ${field('title', 'Title *', `<input id="m-title" name="title" maxlength="120" value="${esc(task.title)}" />`)}
      ${field('description', 'Description', `<textarea id="m-description" name="description" maxlength="1000">${esc(task.description)}</textarea>`)}
      <div class="row">
        ${field('status', 'Status', `<select id="m-status" name="status">${opts(STATUS, task.status)}</select>`)}
        ${field('priority', 'Priority', `<select id="m-priority" name="priority">${opts(PRIORITY, task.priority)}</select>`)}
      </div>
      <div class="row">
        ${field('dueDate', 'Due date *', `<input id="m-dueDate" name="dueDate" type="date" value="${esc(task.dueDate)}" />`)}
        ${field('assignedTo', 'Assigned to *', `<input id="m-assignedTo" name="assignedTo" maxlength="80" value="${esc(task.assignedTo)}" />`)}
      </div>
      <div class="actions">
        <button type="button" class="btn" id="m-cancel">Cancel</button>
        <button type="submit" class="btn btn-primary">${id ? 'Save changes' : 'Create task'}</button>
      </div>
    </form>`, (root, close) => {
    const form = root.querySelector('#task-form');
    root.querySelector('#m-title').focus();
    root.querySelector('#m-cancel').onclick = close;
    const showErrors = (errs) => {
      root.querySelectorAll('[data-err]').forEach((el) => {
        el.textContent = errs[el.dataset.err] || '';
        root.querySelector(`#m-${el.dataset.err}`)?.classList.toggle('invalid', !!errs[el.dataset.err]);
      });
    };
    form.onsubmit = async (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(form));
      const errs = validateForm(values);
      showErrors(errs);
      if (Object.keys(errs).length) return;
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      try {
        await api(id ? `/tasks/${id}` : '/tasks', { method: id ? 'PUT' : 'POST', body: values });
        close();
        toast(id ? 'Task updated' : 'Task created');
        loadTasks();
      } catch (err) {
        btn.disabled = false;
        if (err.status === 400 && Object.keys(err.fieldErrors).length) showErrors(err.fieldErrors);
        else if (err.status === 404) { close(); toast('That task no longer exists.', 'error'); loadTasks(); }
        else if (err.status !== 401) toast(err.message, 'error');
      }
    };
  });
}

function confirmDelete(id, title) {
  openModal(`
    <h3>Delete task?</h3>
    <p>“${esc(title)}” will be permanently deleted. This cannot be undone.</p>
    <div class="actions">
      <button class="btn" id="d-cancel">Cancel</button>
      <button class="btn btn-danger" id="d-confirm">Delete</button>
    </div>`, (root, close) => {
    const cancel = root.querySelector('#d-cancel');
    cancel.focus(); // focus starts on Cancel (safer default)
    cancel.onclick = close;
    root.querySelector('#d-confirm').onclick = async () => {
      try {
        await api(`/tasks/${id}`, { method: 'DELETE' });
        toast('Task deleted');
      } catch (err) {
        if (err.status === 404) toast('That task was already deleted.', 'error');
        else if (err.status !== 401) toast(err.message, 'error');
      }
      close();
      loadTasks();
    };
  });
}

// ---------- Settings ----------
async function renderSettings() {
  layout('Settings', `
    <div class="grid-2">
      <div class="card"><h3>Profile</h3><p>${esc(currentUser.name)}<br><span class="muted">${esc(currentUser.email)}</span></p></div>
      <div class="card"><h3>API status</h3><p id="health" class="muted">Checking…</p></div>
      <div class="card"><h3>Demo data</h3><p class="muted">Replace all tasks with the 12 sample tasks.</p>
        <button class="btn btn-danger" id="reset">Reset demo data</button></div>
    </div>`);
  document.getElementById('reset').onclick = () => openModal(`
    <h3>Reset demo data?</h3><p>All tasks will be deleted and replaced with the sample tasks.</p>
    <div class="actions"><button class="btn" id="r-cancel">Cancel</button><button class="btn btn-danger" id="r-ok">Reset</button></div>`,
  (root, close) => {
    root.querySelector('#r-cancel').focus();
    root.querySelector('#r-cancel').onclick = close;
    root.querySelector('#r-ok').onclick = async () => {
      try { await api('/system/reset-demo-data', { method: 'POST' }); toast('Demo data reset'); }
      catch (err) { if (err.status !== 401) toast(err.message, 'error'); }
      close();
    };
  });
  try {
    const { data } = await api('/health');
    document.getElementById('health').innerHTML = `<span class="badge s-completed">Healthy</span> <span class="muted">${new Date(data.time).toLocaleString()}</span>`;
  } catch {
    document.getElementById('health').innerHTML = '<span class="badge p-high">Unreachable</span>';
  }
}

// ---------- Boot: check stored token via /auth/me ----------
(async function boot() {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    try {
      const { data } = await api('/auth/me');
      currentUser = data.user;
    } catch (err) {
      if (!err.status) { // server unreachable: offer retry instead of signing out
        $app.innerHTML = '<div class="center"><p>Can’t reach the server.</p><button class="btn" onclick="location.reload()">Retry</button></div>';
        return;
      }
    }
  }
  render();
})();
