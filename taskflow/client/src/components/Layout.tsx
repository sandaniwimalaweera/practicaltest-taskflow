import { Check, ChevronDown, LayoutDashboard, ListTodo, LogOut, Search, Settings } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useAuth } from '../lib/auth';

const links = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/tasks', label: 'All Tasks', icon: ListTodo },
  { to: '/settings', label: 'Settings', icon: Settings },
];
const titles: Record<string, string> = { '/': 'Dashboard', '/tasks': 'All Tasks', '/settings': 'Settings' };

const initials = (name: string) => name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();

/** Wraps every page except login, so one check protects them all. */
export function Layout() {
  const { user, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);

  // Press "/" anywhere (outside a text field) to focus the top-bar search.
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
    <div className="min-h-screen md:flex">
      <aside className="flex items-center gap-2 bg-slate-900 p-3 text-slate-300 md:sticky md:top-0 md:h-screen md:w-60 md:flex-col md:items-stretch md:p-0">
        <div className="flex items-center gap-2 md:h-16 md:border-b md:border-slate-800 md:px-5">
          <span className="grid size-8 place-items-center rounded-lg bg-indigo-600 text-white"><Check size={18} /></span>
          <span className="text-lg font-semibold text-white">TaskFlow</span>
        </div>
        <nav className="flex flex-1 gap-1 md:flex-col md:p-3">
          <p className="mb-2 px-3 pt-2 text-xs font-medium tracking-wider text-slate-500 max-md:hidden">MENU</p>
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) =>
              `flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-slate-800 font-medium text-white' : 'hover:bg-slate-800 hover:text-white'}`}>
              <Icon size={18} aria-hidden /> <span className="max-sm:sr-only">{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-800 px-5 py-4 text-xs max-md:hidden">
          <p className="text-slate-300">Product Team workspace</p>
          <p className="text-slate-500">TaskFlow v1.0.0</p>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-10 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 md:px-8">
          <h1 className="text-lg font-semibold text-slate-900">{titles[location.pathname] ?? 'TaskFlow'}</h1>
          <div className="flex items-center gap-4">
            <form onSubmit={submitSearch} className="relative max-sm:hidden">
              <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-slate-400" />
              <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tasks..."
                aria-label="Search tasks" className="input w-72 pr-8 pl-9" />
              <kbd className="absolute top-1/2 right-2 -translate-y-1/2 rounded border border-slate-300 px-1.5 text-xs text-slate-400">/</kbd>
            </form>
            <div className="relative">
              <button onClick={() => setMenuOpen((o) => !o)} className="flex items-center gap-3 rounded-lg p-1 text-left hover:bg-slate-50">
                <span className="grid size-9 place-items-center rounded-full bg-rose-100 text-sm font-semibold text-rose-700">{initials(user.name)}</span>
                <span className="text-sm max-md:hidden">
                  <span className="block font-medium text-slate-900">{user.name}</span>
                  <span className="block text-xs text-slate-500">Administrator</span>
                </span>
                <ChevronDown size={16} className="text-slate-400" />
              </button>
              {menuOpen && (
                <div className="absolute right-0 mt-2 w-48 rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
                  <p className="truncate px-3 py-2 text-xs text-slate-500">{user.email}</p>
                  <button onClick={signOut} className="flex w-full items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-slate-100">
                    <LogOut size={16} /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        <main className="mx-auto w-full max-w-6xl p-4 md:p-8"><Outlet /></main>
      </div>
    </div>
  );
}
