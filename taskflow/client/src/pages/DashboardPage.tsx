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
    { label: 'Total', value: totals.total, to: '/tasks', note: `${totals.overdue} overdue` },
    { label: 'Completed', value: totals.completed, to: '/tasks?status=completed', note: `${stats.completionRate}% of all tasks` },
    { label: 'In progress', value: totals.inProgress, to: '/tasks?status=in_progress', note: 'Being worked on' },
    { label: 'Pending', value: totals.pending, to: '/tasks?status=pending', note: 'Not started' },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Dashboard</h1>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((c) => (
          <Link key={c.label} to={c.to} className="card p-4 hover:border-teal-700">
            <p className="text-sm text-stone-600">{c.label}</p>
            <p className="my-1 text-3xl font-semibold tabular-nums">{c.value}</p>
            <p className="text-xs text-stone-500">{c.note}</p>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-4 font-semibold">Status distribution</h2>
          <ul className="space-y-4">
            {stats.statusDistribution.map((s) => (
              <li key={s.status}>
                <div className="mb-1 flex justify-between text-sm">
                  <span>{STATUS[s.status].label}</span>
                  <span className="text-stone-500 tabular-nums">{s.count} ({s.percentage}%)</span>
                </div>
                <div className="h-2 overflow-hidden rounded bg-stone-100">
                  <div className={`h-full ${STATUS[s.status].bar}`} style={{ width: `${s.percentage}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="card p-5">
          <h2 className="mb-2 font-semibold">Upcoming deadlines</h2>
          {stats.upcomingDeadlines.length === 0
            ? <EmptyState title="Nothing due soon" text="No open tasks are due in the next 7 days." />
            : (
              <ul className="divide-y divide-stone-100">
                {stats.upcomingDeadlines.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                    <span className="min-w-0 truncate">{t.title}</span>
                    <DueDate date={t.dueDate} status={t.status} />
                  </li>
                ))}
              </ul>
            )}
        </section>
      </div>

      <section className="card p-5">
        <h2 className="mb-2 font-semibold">Recent tasks</h2>
        {stats.recentTasks.length === 0
          ? <EmptyState title="No tasks yet" text="Create your first task to see it here." action={<Link className="btn-primary" to="/tasks">Go to tasks</Link>} />
          : (
            <ul className="divide-y divide-stone-100">
              {stats.recentTasks.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
                  <span className="min-w-0 flex-1 basis-48 truncate font-medium">{t.title}</span>
                  <span className="text-stone-500">{t.assignedTo}</span>
                  <PriorityBadge priority={t.priority} />
                  <StatusBadge status={t.status} />
                  <span className="text-stone-500">{formatTimestamp(t.createdAt)}</span>
                </li>
              ))}
            </ul>
          )}
      </section>
    </div>
  );
}
