import { LayoutDashboard, ListTodo, LogOut } from 'lucide-react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import { useAuth } from '../lib/auth';

const links = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/tasks', label: 'All tasks', icon: ListTodo },
];

/** Wraps every page except login, so one check protects them all. */
export function Layout() {
  const { user, signOut } = useAuth();
  const location = useLocation();
  // Remember the requested page, so sign-in can return to it.
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;

  return (
    <div className="min-h-screen md:flex">
      <aside className="flex items-center gap-2 bg-teal-950 p-3 text-teal-50 md:sticky md:top-0 md:h-screen md:w-56 md:flex-col md:items-stretch md:p-4">
        <p className="px-2 text-lg font-semibold md:mb-6">TaskFlow</p>
        <nav className="flex flex-1 gap-1 md:flex-col">
          {links.map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) =>
              `flex items-center gap-2 rounded-md px-3 py-2 text-sm ${isActive ? 'bg-teal-800 font-medium' : 'hover:bg-teal-900'}`}>
              <Icon size={16} aria-hidden /> <span className="max-sm:sr-only">{label}</span>
            </NavLink>
          ))}
        </nav>
        <div className="flex items-center gap-2 md:justify-between md:border-t md:border-teal-800 md:pt-4">
          <span className="truncate text-sm max-md:hidden" title={user.email}>{user.name}</span>
          <button onClick={signOut} aria-label="Sign out" title="Sign out" className="rounded p-2 hover:bg-teal-900"><LogOut size={16} /></button>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl min-w-0 flex-1 p-4 md:p-8"><Outlet /></main>
    </div>
  );
}
