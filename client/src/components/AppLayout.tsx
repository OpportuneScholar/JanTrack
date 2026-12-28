import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BadgeCheck,
  BarChart3,
  Bell,
  ClipboardList,
  Database,
  FileWarning,
  LayoutDashboard,
  LogOut,
  Map as MapIcon,
  MapPin,
  Menu,
  PlusCircle,
  Settings,
  UserRound,
  Users,
  X,
  LucideIcon,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { get } from '../lib/api';
import { initials } from '../lib/format';
import type { Role } from '../lib/types';
import { Logo } from './PublicLayout';
import LiveInfo from './LiveInfo';

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const NAV_BY_ROLE: Record<Role, NavItem[]> = {
  citizen: [
    { to: '/app/citizen', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/app/citizen/complaints', label: 'My Complaints', icon: ClipboardList },
    { to: '/app/citizen/submit', label: 'Submit Complaint', icon: PlusCircle },
    { to: '/app/citizen/map', label: 'Nearby Map', icon: MapIcon },
    { to: '/app/citizen/verification', label: 'Verifications', icon: BadgeCheck },
    { to: '/app/notifications', label: 'Notifications', icon: Bell },
    { to: '/app/settings', label: 'Settings', icon: Settings },
  ],
  officer: [
    { to: '/app/officer', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/app/officer/complaints', label: 'Assigned Complaints', icon: ClipboardList },
    { to: '/app/officer/performance', label: 'Reports', icon: BarChart3 },
    { to: '/app/notifications', label: 'Notifications', icon: Bell },
  ],
  frontline: [
    { to: '/app/frontline', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/app/frontline/complaints', label: 'My Assignments', icon: ClipboardList },
    { to: '/app/notifications', label: 'Notifications', icon: Bell },
    { to: '/app/profile', label: 'Profile', icon: UserRound },
  ],
  admin: [
    { to: '/app/admin', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/app/admin/complaints', label: 'Complaints', icon: ClipboardList },
    { to: '/app/admin/users', label: 'Users', icon: Users },
    { to: '/app/admin/localities', label: 'Localities', icon: MapPin },
    { to: '/app/admin/escalations', label: 'Verification', icon: BadgeCheck },
    { to: '/app/admin/feedback-reviews', label: 'Feedback Review', icon: FileWarning },
    { to: '/app/admin/analytics', label: 'Reports', icon: BarChart3 },
    { to: '/app/admin/settings', label: 'Settings', icon: Settings },
  ],
};

const ROLE_LABEL: Record<Role, string> = {
  citizen: 'Citizen',
  officer: 'Department Officer',
  frontline: 'Frontline Staff',
  admin: 'Administrator',
};

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;
  const items = NAV_BY_ROLE[user.role];

  const handleLogout = async () => {
    await logout();
    onNavigate?.();
    navigate('/');
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-20 shrink-0 items-center border-b border-slate-200/80 px-5">
        <Logo size="sidebar" />
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Dashboard navigation">
        <div className="mb-3 flex items-center justify-between px-3">
          <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">Workspace</p>
          <span className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
            {ROLE_LABEL[user.role]}
          </span>
        </div>
        {items.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            onClick={onNavigate}
            className={({ isActive }) =>
              `relative flex min-h-10 items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                isActive ? 'bg-brand-50 text-brand-800 shadow-[inset_3px_0_0_0_#14806f]' : 'text-slate-600 hover:bg-slate-100/90 hover:text-navy-900'
              }`
            }
          >
            <item.icon className="h-[18px] w-[18px] shrink-0 opacity-90" />
            {item.label}
          </NavLink>
        ))}
        <div className="mt-4 border-t border-slate-200/80 pt-3">
          <p className="mb-2 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400">Account</p>
          <NavLink
            to="/app/profile"
            onClick={onNavigate}
            className={({ isActive }) =>
              `flex min-h-10 items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600/40 ${
                isActive ? 'bg-brand-50 text-brand-800 shadow-[inset_3px_0_0_0_#14806f]' : 'text-slate-600 hover:bg-slate-100/90 hover:text-navy-900'
              }`
            }
          >
            <UserRound className="h-[18px] w-[18px] shrink-0 opacity-90" /> Profile
          </NavLink>
        </div>
      </nav>
      <div className="shrink-0 border-t border-slate-200/80 bg-white p-3">
        <div className="mb-2 flex items-center gap-3 rounded-xl border border-slate-200/80 bg-slate-50/80 px-3 py-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-600 to-brand-800 text-xs font-bold text-white shadow-sm ring-2 ring-white">
            {initials(user.name)}
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-navy-900">{user.name}</p>
            <p className="truncate text-xs text-slate-500">{ROLE_LABEL[user.role]}</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-[13px] font-medium text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/40"
        >
          <LogOut className="h-4 w-4" /> Log out
        </button>
      </div>
    </div>
  );
}

export default function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [unread, setUnread] = useState(0);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const loadUnread = useCallback(async () => {
    try {
      const data = await get<{ unreadCount: number }>('/notifications/unread-count');
      setUnread(data.unreadCount || 0);
    } catch {
      // Ignore polling errors; the bell simply stops updating.
    }
  }, []);

  useEffect(() => {
    loadUnread();
    const timer = window.setInterval(loadUnread, 30000);
    return () => window.clearInterval(timer);
  }, [loadUnread, location.pathname]);

  useEffect(() => {
    setDrawerOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [drawerOpen]);

  if (!user) return null;

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className="jt-app-background min-h-screen">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 border-r border-slate-200/80 bg-white shadow-[1px_0_0_rgba(15,23,42,0.02)] lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button type="button" className="absolute inset-0 bg-navy-950/50" onClick={() => setDrawerOpen(false)} aria-label="Close navigation menu" />
          <aside id="dashboard-mobile-drawer" role="dialog" aria-modal="true" aria-label="Dashboard navigation" className="absolute inset-y-0 left-0 w-72 max-w-[85%] bg-white shadow-lift">
            <button
              className="absolute right-3 top-4 rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
              onClick={() => setDrawerOpen(false)}
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
            <SidebarContent onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      <div className="min-w-0 lg:pl-64">
        <div className="sticky top-0 z-30">
        <header className="flex h-14 items-center gap-1.5 border-b border-slate-200/80 bg-white/95 px-2 shadow-[0_1px_0_rgba(15,23,42,0.02)] backdrop-blur-xl sm:gap-3 sm:px-6 lg:h-[72px] lg:px-6 xl:px-8">
          {/* Mobile/tablet header: logo, location, live time, date, menu all in one row */}
          <div className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2 lg:hidden">
            <Logo size="compact" />
            <div className="ml-auto flex min-w-0 flex-1 items-center justify-end">
              <LiveInfo compact />
            </div>
            <button
              className="shrink-0 rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 sm:p-2"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open menu"
              aria-controls="dashboard-mobile-drawer"
              aria-expanded={drawerOpen}
            >
              <Menu className="h-5 w-5 sm:h-6 sm:w-6" />
            </button>
          </div>
          {/* Desktop header keeps the existing workspace controls */}
          <div className="hidden min-w-0 flex-1 items-center gap-3 lg:flex">
            <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] font-semibold tracking-wide text-slate-600">
              <Database className="h-3.5 w-3.5" />
              {ROLE_LABEL[user.role]} workspace
            </span>
          </div>
          <div className="hidden items-center gap-2 lg:flex xl:gap-3">
            <LiveInfo className="hidden items-center gap-2 lg:flex" />
            <Link
              to="/explore"
              className="inline-flex items-center rounded-xl px-3 py-2 text-[13px] font-semibold text-slate-600 transition-colors hover:bg-slate-100 hover:text-navy-900"
            >
              Public explorer
            </Link>
            <Link
              to="/app/notifications"
              className="relative rounded-xl p-2.5 text-slate-600 transition-colors hover:bg-brand-50 hover:text-brand-800"
              aria-label={`Notifications, ${unread} unread`}
            >
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white">
                  {unread > 99 ? '99+' : unread}
                </span>
              )}
            </Link>
            <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-brand-600 to-brand-800 text-xs font-bold text-white shadow-sm ring-2 ring-white">
                {initials(user.name)}
              </span>
              <div className="hidden leading-tight xl:block">
                <p className="max-w-[140px] truncate text-sm font-semibold text-navy-900">{user.name}</p>
                <p className="text-xs text-slate-500">{ROLE_LABEL[user.role]}</p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="rounded-xl p-2.5 text-slate-500 transition-colors hover:bg-rose-50 hover:text-rose-700"
              title="Log out"
              aria-label="Log out"
            >
              <LogOut className="h-5 w-5" />
            </button>
          </div>
        </header>
        </div>
        <main className="mx-auto min-h-[calc(100vh-72px)] w-full max-w-[1440px] px-4 py-6 sm:px-6 sm:py-7 lg:px-8 lg:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
