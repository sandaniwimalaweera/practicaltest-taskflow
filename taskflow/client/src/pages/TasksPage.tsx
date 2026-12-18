import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { TaskForm } from '../components/TaskForm';
import { DueDate, EmptyState, ErrorState, Loading, Modal, PriorityBadge, StatusBadge } from '../components/ui';
import { api, ApiError, errorMessage, type Task } from '../lib/api';
import { formatTimestamp, PRIORITY, STATUS } from '../lib/format';

type Notice = { text: string; bad?: boolean };

export function TasksPage() {
  // Filters live in the URL, so refresh, back and shared links all keep them.
  const [params, setParams] = useSearchParams();
  const urlSearch = params.get('search') ?? '';
  const status = params.get('status') ?? '';
  const priority = params.get('priority') ?? '';
  const order = params.get('order') === 'desc' ? 'desc' : 'asc';
  const filtered = !!(urlSearch || status || priority);

  const [search, setSearch] = useState(urlSearch);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Task | null | undefined>(); // undefined = closed, null = new task
  const [deleting, setDeleting] = useState<Task | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  const setFilter = useCallback((key: string, value: string) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value); else next.delete(key);
      return next;
    }, { replace: true });
  }, [setParams]);

  // Wait 300 ms after typing stops, so we don't call the API on every key press.
  useEffect(() => {
    if (search.trim() === urlSearch) return;
    const timer = setTimeout(() => setFilter('search', search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]); // eslint-disable-line react-hooks/exhaustive-deps
  // Keep the box in step when the URL changes some other way (back button, cleared filters).
  useEffect(() => setSearch((s) => (s.trim() === urlSearch ? s : urlSearch)), [urlSearch]);

  // Cancel the previous request, so a slow old response can't replace a newer one.
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams({ search: urlSearch, status, priority, sortBy: 'dueDate', order });
    setError('');
    api.tasks(query.toString(), controller.signal).then(setTasks).catch((err) => {
      if (!controller.signal.aborted) setError(errorMessage(err));
    });
    return () => controller.abort();
  }, [urlSearch, status, priority, order, version]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  // Dashboard "New task" button links here with ?new=1 to open the create form.
  useEffect(() => {
    if (params.get("new")) { setEditing(null); setFilter("new", ""); }
  }, [params, setFilter]);

  function fail(err: unknown) {
    const gone = err instanceof ApiError && err.status === 404;
    setNotice({ text: gone ? 'That task was already deleted' : errorMessage(err), bad: true });
    if (gone) reload();
  }

  async function openEdit(id: number) {
    try {
      setEditing(await api.task(id)); // re-read it, so we never edit stale data
    } catch (err) {
      fail(err);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusy(true);
    try {
      await api.deleteTask(deleting.id);
      setNotice({ text: 'Task deleted' });
      reload();
    } catch (err) {
      fail(err);
    } finally {
      setBusy(false);
      setDeleting(null);
    }
  }

  const newButton = <button className="btn-primary" onClick={() => setEditing(null)}><Plus size={16} aria-hidden /> New task</button>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-slate-600">Create, update and track every task across the team.</p>
          {tasks && <p className="text-sm text-slate-800">{tasks.length} task{tasks.length === 1 ? "" : "s"}</p>}
        </div>
        {newButton}
      </div>

      <div className="flex flex-wrap gap-3">
        <input type="search" aria-label="Search by title" placeholder="Search by title..." className="input sm:w-64" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Filter by status" className="input w-auto" value={status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
        </select>
        <select aria-label="Filter by priority" className="input w-auto" value={priority} onChange={(e) => setFilter('priority', e.target.value)}>
          <option value="">All priorities</option>
          {Object.entries(PRIORITY).map(([k, p]) => <option key={k} value={k}>{p.label}</option>)}
        </select>
        {filtered && <button className="btn-plain" onClick={() => setParams({})}>Clear filters</button>}
      </div>

      <div className="card overflow-x-auto">
        {error ? <ErrorState message={error} onRetry={reload} />
          : !tasks ? <Loading />
          : tasks.length === 0 ? (filtered
            ? <EmptyState title="No matching tasks" text="Try a different search or clear the filters." />
            : <EmptyState title="No tasks yet" text="Create the first task for your team." action={newButton} />)
          : (
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-slate-600">
                <tr className="[&>th]:px-4 [&>th]:py-3 [&>th]:font-medium">
                  <th>Task</th><th>Status</th><th>Priority</th>
                  <th aria-sort={order === 'asc' ? 'ascending' : 'descending'}>
                    <button className="inline-flex items-center gap-1 font-medium whitespace-nowrap" onClick={() => setFilter('order', order === 'asc' ? 'desc' : '')}>
                      Due date {order === 'asc' ? <ArrowUp size={14} aria-hidden /> : <ArrowDown size={14} aria-hidden />}
                    </button>
                  </th>
                  <th>Assigned to</th><th>Created</th><th><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tasks.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50 [&>td]:px-4 [&>td]:py-3">
                    <td className="max-w-xs min-w-48">
                      <p className="truncate font-medium" title={t.title}>{t.title}</p>
                      {t.description && <p className="truncate text-xs text-slate-500" title={t.description}>{t.description}</p>}
                    </td>
                    <td><StatusBadge status={t.status} /></td>
                    <td><PriorityBadge priority={t.priority} /></td>
                    <td><DueDate date={t.dueDate} status={t.status} /></td>
                    <td className="max-w-40 truncate" title={t.assignedTo}>{t.assignedTo}</td>
                    <td className="whitespace-nowrap text-slate-500">{formatTimestamp(t.createdAt)}</td>
                    <td className="whitespace-nowrap">
                      <button aria-label={`Edit ${t.title}`} className="rounded p-2 hover:bg-slate-200" onClick={() => openEdit(t.id)}><Pencil size={15} /></button>
                      <button aria-label={`Delete ${t.title}`} className="rounded p-2 text-red-700 hover:bg-red-100" onClick={() => setDeleting(t)}><Trash2 size={15} /></button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </div>

      {editing !== undefined && (
        <TaskForm task={editing} onClose={() => setEditing(undefined)}
          onSaved={(text) => { setEditing(undefined); setNotice({ text }); reload(); }} />
      )}
      {deleting && (
        <Modal title="Delete task?" onClose={() => setDeleting(null)}>
          <p className="mb-6 text-sm break-words">“{deleting.title}” will be permanently deleted.</p>
          <div className="flex justify-end gap-2">
            <button className="btn-plain" autoFocus onClick={() => setDeleting(null)}>Cancel</button>
            <button className="btn-danger" disabled={busy} onClick={confirmDelete}>{busy ? 'Deleting…' : 'Delete'}</button>
          </div>
        </Modal>
      )}
      {notice && (
        <p role="status" className={`fixed right-4 bottom-4 rounded-md px-4 py-3 text-sm text-white shadow-lg ${notice.bad ? 'bg-red-700' : 'bg-slate-800'}`}>{notice.text}</p>
      )}
    </div>
  );
}
