import { CheckCircle2, CircleDashed, ClipboardList, Clock, Plus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { DueDate, EmptyState, ErrorState, Loading, PriorityBadge, StatusBadge } from '../components/ui';
import { api, errorMessage, type Stats } from '../lib/api';
import { useAuth } from '../lib/auth';
import { formatDay, STATUS, today } from '../lib/format';

const greeting = () => {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
};

// "Added yesterday", "Added 3 days ago" — whole calendar days in the user's time zone.
function addedAgo(iso: string) {
  const start = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(new Date(iso))) / 86400000);
  return days <= 0 ? 'Added today' : days === 1 ? 'Added yesterday' : `Added ${days} days ago`;
}

export function DashboardPage() {
  const { user } = useAuth();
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
  const pct = (n: number) => (totals.total ? Math.round((n / totals.total) * 100) : 0);
  const cards = [
    { label: 'Total Tasks', value: totals.total, to: '/tasks', icon: ClipboardList, tone: 'bg-indigo-50 text-indigo-600',
      note: totals.overdue ? <span className="text-red-600">{totals.overdue} overdue</span> : 'Nothing overdue' },
    { label: 'Completed', value: totals.completed, to: '/tasks?status=completed', icon: CheckCircle2, tone: 'bg-green-50 text-green-600',
      note: `${stats.completionRate}% completion rate` },
    { label: 'In Progress', value: totals.inProgress, to: '/tasks?status=in_progress', icon: Clock, tone: 'bg-blue-50 text-blue-600',
      note: `${pct(totals.inProgress)}% of all tasks` },
    { label: 'Pending', value: totals.pending, to: '/tasks?status=pending', icon: CircleDashed, tone: 'bg-amber-50 text-amber-500',
      note: `${pct(totals.pending)}% of all tasks` },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">{greeting()}, {user?.name.split(' ')[0]}</h2>
          <p className="text-slate-600">Here's an overview of your team's tasks today.</p>
        </div>
        <Link to="/tasks?new=1" className="btn-primary"><Plus size={16} aria-hidden /> New task</Link>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map(({ label, value, to, icon: Icon, tone, note }) => (
          <Link key={label} to={to} className="card p-5 hover:border-indigo-300 hover:shadow-sm">
            <div className="flex items-start justify-between">
              <p className="text-sm text-slate-600">{label}</p>
              <span className={`grid size-10 place-items-center rounded-lg ${tone}`}><Icon size={20} aria-hidden /></span>
            </div>
            <p className="text-3xl font-semibold text-slate-900 tabular-nums">{value}</p>
            <p className="mt-3 text-xs text-slate-500">{note}</p>
          </Link>
        ))}
      </div>

      <section className="card overflow-hidden">
        <div className="flex items-start justify-between p-5">
          <div>
            <h3 className="font-semibold text-slate-900">Recent tasks</h3>
            <p className="text-xs text-slate-500">The latest tasks added by your team</p>
          </div>
          <Link to="/tasks" className="text-sm text-indigo-600 hover:underline">View all tasks</Link>
        </div>
        {stats.recentTasks.length === 0
          ? <EmptyState title="No tasks yet" text="Create your first task to see it here." action={<Link className="btn-primary" to="/tasks?new=1">New task</Link>} />
          : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-y border-slate-200 bg-slate-50 text-left text-xs tracking-wide text-slate-500 uppercase">
                  <tr><th className="px-5 py-3">Task</th><th className="px-5 py-3">Assigned to</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Priority</th><th className="px-5 py-3">Due date</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stats.recentTasks.map((t) => (
                    <tr key={t.id}>
                      <td className="px-5 py-3"><p className="font-medium text-slate-900">{t.title}</p><p className="text-xs text-slate-500">{addedAgo(t.createdAt)}</p></td>
                      <td className="px-5 py-3">{t.assignedTo}</td>
                      <td className="px-5 py-3"><StatusBadge status={t.status} /></td>
                      <td className="px-5 py-3"><PriorityBadge priority={t.priority} /></td>
                      <td className="px-5 py-3"><DueDate date={t.dueDate} status={t.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="card p-5 lg:col-span-2">
          <h3 className="font-semibold text-slate-900">Task status distribution</h3>
          <p className="mb-5 text-xs text-slate-500">Share of all {totals.total} tasks</p>
          <div className="mb-5 flex h-2 gap-1 overflow-hidden rounded">
            {stats.statusDistribution.map((s) => s.count > 0 && (
              <div key={s.status} className={STATUS[s.status].bar} style={{ width: `${s.percentage}%` }} />
            ))}
          </div>
          <ul className="space-y-3">
            {stats.statusDistribution.map((s) => (
              <li key={s.status} className="flex items-center justify-between text-sm">
                <span className="flex items-center gap-2"><span className={`size-2.5 rounded-full ${STATUS[s.status].bar}`} />{STATUS[s.status].label}</span>
                <span className="text-slate-500 tabular-nums">{s.count} · {s.percentage}%</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card p-5 lg:col-span-3">
          <div className="mb-3 flex items-start justify-between">
            <div>
              <h3 className="font-semibold text-slate-900">Upcoming deadlines</h3>
              <p className="text-xs text-slate-500">Open tasks due in the next 7 days, including overdue ones</p>
            </div>
            <Link to="/tasks" className="text-sm text-indigo-600 hover:underline">View all</Link>
          </div>
          {stats.upcomingDeadlines.length === 0
            ? <EmptyState title="Nothing due soon" text="No open tasks are due in the next 7 days." />
            : (
              <ul className="divide-y divide-slate-100">
                {stats.upcomingDeadlines.map((t) => {
                  const [, , d] = t.dueDate.split('-');
                  const mon = formatDay(t.dueDate).split(' ')[1]?.toUpperCase();
                  return (
                    <li key={t.id} className="flex items-center gap-4 py-3 text-sm">
                      <span className="grid w-11 shrink-0 place-items-center rounded-lg bg-slate-50 py-1 leading-tight">
                        <span className="text-[10px] font-semibold text-slate-500">{mon}</span>
                        <span className="text-base font-semibold text-slate-900">{Number(d)}</span>
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-slate-900">{t.title}</p>
                        <p className="flex items-center gap-2 text-xs text-slate-500">{t.assignedTo} <PriorityBadge priority={t.priority} /></p>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        <DueDate date={t.dueDate} status={t.status} />
                        <StatusBadge status={t.status} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
        </section>
      </div>
    </div>
  );
}
