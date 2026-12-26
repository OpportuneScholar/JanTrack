import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { useAuth, homeForRole } from '../lib/auth';
import { Button } from './ui';

export function LogoMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2.5c-3.4 0-6.2 2.8-6.2 6.2 0 4.4 6.2 11.3 6.2 11.3s6.2-6.9 6.2-11.3c0-3.4-2.8-6.2-6.2-6.2z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path
        d="M9.3 8.9l1.9 1.9 3.6-3.6"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <span className={`flex h-9 w-9 items-center justify-center rounded-lg ${light ? 'bg-white/10 text-white' : 'bg-brand-600 text-white'}`}>
        <LogoMark className="h-6 w-6" />
      </span>
      <span className="leading-tight">
        <span className={`block text-lg font-bold tracking-tight ${light ? 'text-white' : 'text-navy-900'}`}>JanTrack</span>
        <span className={`block text-xs font-semibold uppercase tracking-[0.14em] ${light ? 'text-brand-200' : 'text-brand-700'}`}>
          Report. Track. Verify.
        </span>
      </span>
    </Link>
  );
}

const NAV_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/how-it-works', label: 'How It Works' },
  { to: '/explore', label: 'Explore Complaints' },
  { to: '/about', label: 'About' },
];

export default function PublicLayout() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Logo />
          <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
            {NAV_LINKS.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-sm transition ${
                    isActive
                      ? 'bg-brand-50 font-semibold text-brand-800 ring-1 ring-brand-200'
                      : 'font-medium text-slate-600 hover:bg-slate-100 hover:text-navy-900'
                  }`
                }
              >
                {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="hidden items-center gap-2 md:flex">
            {user ? (
              <Link to={homeForRole(user.role)}>
                <Button variant="brandOutline" size="md">
                  Open Dashboard
                </Button>
              </Link>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost">Log in</Button>
                </Link>
                <Link to="/register">
                  <Button>Create account</Button>
                </Link>
              </>
            )}
          </div>
          <button
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
            onClick={() => setOpen((v) => !v)}
            aria-label="Toggle menu"
            aria-expanded={open}
          >
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
        {open && (
          <div className="border-t border-slate-200 bg-white px-4 py-3 md:hidden">
            <nav className="flex flex-col gap-1" aria-label="Mobile navigation">
              {NAV_LINKS.map((l) => (
                <NavLink
                  key={l.to}
                  to={l.to}
                  end={l.end}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `rounded-lg px-3 py-2 text-sm ${isActive ? 'bg-brand-50 font-semibold text-brand-800 ring-1 ring-brand-200' : 'font-medium text-slate-700 hover:bg-slate-100'}`
                  }
                >
                  {l.label}
                </NavLink>
              ))}
              <div className="mt-2 flex gap-2 border-t border-slate-200 pt-3">
                {user ? (
                  <Link to={homeForRole(user.role)} className="flex-1" onClick={() => setOpen(false)}>
                    <Button className="w-full">Open Dashboard</Button>
                  </Link>
                ) : (
                  <>
                    <Link to="/login" className="flex-1" onClick={() => setOpen(false)}>
                      <Button variant="secondary" className="w-full">
                        Log in
                      </Button>
                    </Link>
                    <Link to="/register" className="flex-1" onClick={() => setOpen(false)}>
                      <Button className="w-full">Create account</Button>
                    </Link>
                  </>
                )}
              </div>
            </nav>
          </div>
        )}
      </header>

      <main className="flex-1">
        <Outlet />
      </main>

      <footer className="border-t border-slate-200 bg-navy-950 text-slate-300">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-4 lg:px-8">
          <div className="md:col-span-1">
            <Logo light />
            <p className="mt-4 text-sm leading-relaxed text-slate-400">
              A transparent civic complaint and public accountability platform. Citizens report problems, officers add
              evidence, and the complainant verifies the repair.
            </p>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-white">Platform</h4>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link to="/how-it-works" className="hover:text-white">
                  How It Works
                </Link>
              </li>
              <li>
                <Link to="/explore" className="hover:text-white">
                  Explore Complaints
                </Link>
              </li>
              <li>
                <Link to="/about" className="hover:text-white">
                  About JanTrack
                </Link>
              </li>
              <li>
                <Link to="/register" className="hover:text-white">
                  Report a Problem
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-white">For Departments</h4>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <Link to="/login" className="hover:text-white">
                  Officer Login
                </Link>
              </li>
              <li>
                <Link to="/login" className="hover:text-white">
                  Administrator Login
                </Link>
              </li>
              <li>
                <Link to="/how-it-works#verification" className="hover:text-white">
                  Citizen Verification
                </Link>
              </li>
              <li>
                <Link to="/how-it-works#accountability" className="hover:text-white">
                  Closure Review Flags
                </Link>
              </li>
            </ul>
          </div>
          <div>
            <h4 className="text-sm font-semibold text-white">Important Notice</h4>
            <p className="mt-3 text-sm leading-relaxed text-slate-400">
              JanTrack is a demonstration civic technology product. Sample records are labelled as demonstration data.
              Citizen verification is a community check and is not official government certification. Figures shown are
              not government statistics.
            </p>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-8">
            <span>© {new Date().getFullYear()} JanTrack. Report. Track. Verify.</span>
            <span>Maps and address search use OpenStreetMap contributors.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
