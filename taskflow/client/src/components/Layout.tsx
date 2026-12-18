import { LayoutGrid, ListChecks, LogOut, Search, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../lib/auth';

const links = [
  { to: '/', label: 'Overview', icon: LayoutGrid },
  { to: '/tasks', label: 'Tasks', icon: ListChecks },
  { to: '/settings', label: 'Settings', icon: SlidersHorizontal },
];

const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();

/** Wraps every page except login, so one check protects them all. */
export function Layout() {
  const { user, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);

  // Press "/" anywhere (outside a text field) to focus the search box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) {
        e.preventDefault();
        searchRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Remember the requested page, so sign-in can return to it.
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate(`/tasks${query.trim() ? `?search=${encodeURIComponent(query.trim())}` : ''}`);
    setQuery('');
  };

  return (
    <div className="min-h-screen bg-slate-50 md:flex">
      <aside className="flex items-center gap-2 border-b border-slate-200 bg-white p-3 md:sticky md:top-0 md:h-screen md:w-64 md:flex-col md:items-stretch md:border-r md:border-b-0 md:p-5">
        <p className="flex items-center gap-2 px-1 text-xl font-bold tracking-tight text-slate-900 md:mb-6">
          <span className="size-3 rounded-full bg-teal-500" aria-hidden /> taskflow
        </p>

        <form onSubmit={submitSearch} className="relative mb-4 max-md:hidden">
          <Search size={15} className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
          <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a task  ( / )"
            aria-label="Find a task" className="input rounded-full bg-slate-50 pl-9" />
        </form>

        <nav className="flex flex-1 gap-1 md:flex-col">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) =>
              `flex items-center gap-3 rounded-full px-4 py-2 text-sm ${isActive ? 'bg-teal-50 font-semibold text-teal-800' : 'text-slate-600 hover:bg-slate-100'}`}>
              <Icon size={17} aria-hidden /> <span className="max-sm:sr-only">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-3 md:rounded-2xl md:bg-slate-50 md:p-3">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-teal-600 text-sm font-semibold text-white">{initials(user.name)}</span>
          <span className="min-w-0 flex-1 text-sm max-md:hidden">
            <span className="block truncate font-medium text-slate-900">{user.name}</span>
            <span className="block truncate text-xs text-slate-500">{user.email}</span>
          </span>
          <button onClick={signOut} aria-label="Sign out" title="Sign out" className="rounded-full p-2 text-slate-500 hover:bg-white hover:text-slate-900">
            <LogOut size={16} />
          </button>
        </div>
      </aside>

      <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 p-4 md:p-10"><Outlet /></main>
    </div>
  );
}
