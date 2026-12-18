import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth';

/** Profile and API health. (Demo-data reset is left out on purpose: the brief says not to use it.) */
export function SettingsPage() {
  const { user } = useAuth();
  const [health, setHealth] = useState<'checking' | 'ok' | 'down'>('checking');

  useEffect(() => {
    fetch('/api/health')
      .then((r) => setHealth(r.ok ? 'ok' : 'down'))
      .catch(() => setHealth('down'));
  }, []);

  return (
    <div className="space-y-6">
    <h1 className="text-3xl font-bold tracking-tight text-slate-900">Settings</h1>
    <div className="grid gap-6 md:grid-cols-2">
      <section className="card p-5">
        <h3 className="mb-3 font-semibold text-slate-900">Profile</h3>
        <p className="font-medium">{user?.name}</p>
        <p className="text-sm text-slate-500">{user?.email}</p>
        
      </section>
      <section className="card p-5">
        <h3 className="mb-3 font-semibold text-slate-900">API status</h3>
        {health === 'checking' && <p className="text-sm text-slate-500">Checking…</p>}
        {health === 'ok' && <p className="text-sm text-green-700">● Healthy: the API and database are responding</p>}
        {health === 'down' && <p className="text-sm text-red-700">● Unreachable</p>}
      </section>
    </div>
    </div>
  );
}
