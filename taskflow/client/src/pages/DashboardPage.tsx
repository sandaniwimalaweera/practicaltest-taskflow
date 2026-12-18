import { Plus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { DueDate, EmptyState, ErrorState, Loading, PriorityBadge, StatusBadge } from '../components/ui';
import { api, errorMessage, type Stats } from '../lib/api';
import { formatTimestamp, STATUS, today } from '../lib/format';

export function DashboardPage() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState('');

  const load = useCallback((signal?: AbortSignal) => {
    setError('');
    api.stats(today(), signal).then(setStats).catch((err) => {
      if (!signal?.aborted) setError(errorMessage(err));
    });
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (error) return <ErrorState message={error} onRetry={() => load()} />;
  if (!stats) return <Loading />;

  const { totals } = stats;
  const cards = [
    { label: 'All tasks', value: totals.total, to: '/tasks', accent: 'border-t-slate-700',
      note: totals.overdue ? <span className="font-medium text-red-600">{totals.overdue} past due</span> : 'None past due' },
    { label: 'Done', value: totals.completed, to: '/tasks?status=completed', accent: 'border-t-green-600', note: `${stats.completionRate}% finished` },
    { label: 'In progress', value: totals.inProgress, to: '/tasks?status=in_progress', accent: 'border-t-blue-600', note: 'Being worked on' },
    { label: 'Not started', value: totals.pending, to: '/tasks?status=pending', accent: 'border-t-amber-500', note: 'Waiting to begin' },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-teal-700">{new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Overview</h1>
        </div>
        <Link to="/tasks?new=1" className="btn-primary rounded-full"><Plus size={16} aria-hidden /> Add task</Link>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((c) => (
          <Link key={c.label} to={c.to} className={`card border-t-4 p-5 transition hover:-translate-y-0.5 hover:shadow-md ${c.accent}`}>
            <p className="text-4xl font-bold text-slate-900 tabular-nums">{c.value}</p>
            <p className="mt-1 font-medium text-slate-700">{c.label}</p>
            <p className="mt-2 text-xs text-slate-500">{c.note}</p>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="card p-6">
          <h2 className="mb-1 font-semibold text-slate-900">Progress</h2>
          <p className="mb-6 text-sm text-slate-500">{stats.completionRate}% of the work is done</p>
          {/* Donut-style ring built with a conic gradient: one slice per status. */}
          <div className="mx-auto mb-6 grid size-40 place-items-center rounded-full"
            style={{ background: totals.total ? `conic-gradient(#16a34a 0 ${stats.statusDistribution[0].percentage}%, #2563eb 0 ${stats.statusDistribution[0].percentage + stats.statusDistribution[1].percentage}%, #f59e0b 0 100%)` : '#e2e8f0' }}>
            <div className="grid size-28 place-items-center rounded-full bg-white text-center">
              <span><span className="block text-3xl font-bold">{totals.total}</span><span className="text-xs text-slate-500">tasks</span></span>
            </div>
          </div>
          <ul className="space-y-2">
            {stats.statusDistribution.map((s) => (
              <li key={s.status} className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2"><span className={`size-3 rounded ${STATUS[s.status].bar}`} />{STATUS[s.status].label}</span>
                <span className="text-slate-500 tabular-nums">{s.count} ({s.percentage}%)</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card p-6 lg:col-span-2">
          <h2 className="mb-1 font-semibold text-slate-900">Due this week</h2>
          <p className="mb-4 text-sm text-slate-500">Open work due in the next 7 days, plus anything late</p>
          {stats.upcomingDeadlines.length === 0
            ? <EmptyState title="All clear" text="Nothing open is due in the next 7 days." />
            : (
              <ul className="space-y-2">
                {stats.upcomingDeadlines.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-4 rounded-xl bg-slate-50 px-4 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">{t.title}</p>
                      <p className="text-xs text-slate-500">{t.assignedTo}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <PriorityBadge priority={t.priority} />
                      <DueDate date={t.dueDate} status={t.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>

      <section className="card p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-semibold text-slate-900">Latest additions</h2>
          <Link to="/tasks" className="text-sm font-medium text-teal-700 hover:underline">See every task →</Link>
        </div>
        {stats.recentTasks.length === 0
          ? <EmptyState title="No tasks yet" text="Add your first task to see it here." action={<Link className="btn-primary" to="/tasks?new=1">Add task</Link>} />
          : (
            <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {stats.recentTasks.map((t) => (
                <li key={t.id} className="rounded-xl border border-slate-200 p-4 text-sm">
                  <div className="mb-2 flex items-center justify-between gap-2"><StatusBadge status={t.status} /><PriorityBadge priority={t.priority} /></div>
                  <p className="font-medium text-slate-900">{t.title}</p>
                  <p className="mt-1 text-xs text-slate-500">{t.assignedTo} · added {formatTimestamp(t.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}
