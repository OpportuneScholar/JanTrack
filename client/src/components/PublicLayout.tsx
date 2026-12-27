import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Clock, MapPin, Menu, RefreshCw, X } from 'lucide-react';
import { useAuth, homeForRole } from '../lib/auth';
import { useLocationContext } from '../lib/location';
import { Button } from './ui';

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <Link to="/" className="flex items-center">
      {light ? (
        <span className="flex items-center rounded-lg bg-white/95 px-2 py-1">
          <img src="/logo.png" alt="JanTrack" className="h-8 w-auto sm:h-10 md:h-12" />
        </span>
      ) : (
        <img src="/logo.png" alt="JanTrack" className="h-12 w-auto sm:h-14 md:h-16 lg:h-20" />
      )}
    </Link>
  );
}

const NAV_LINKS = [
  { to: '/', label: 'Home', end: true },
  { to: '/how-it-works', label: 'How It Works' },
  { to: '/explore', label: 'Explore Complaints' },
  { to: '/about', label: 'About' },
];

function useLiveTime() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

function LiveInfo({ compact = false }: { compact?: boolean }) {
  const { status, place, requestLocation } = useLocationContext();
  const now = useLiveTime();
  const timeStr = now.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit', hour12: true });
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const locationText =
    status === 'detecting'
      ? 'Detecting location…'
      : status === 'denied' || status === 'unavailable' || status === 'error'
        ? 'Location unavailable'
        : place
          ? [place.area, place.district].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', ') || 'Location unavailable'
          : 'Detecting location…';

  if (compact) {
    return (
      <div className="flex flex-col gap-2 border-t border-slate-200 pt-3 text-xs text-slate-600">
        <div className="flex items-center gap-2">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-700" />
          <span className="truncate">{locationText}</span>
          <button
            type="button"
            onClick={() => requestLocation(true)}
            className="ml-auto rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-navy-900"
            aria-label="Refresh location"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex items-center gap-2">
          <Clock className="h-3.5 w-3.5 shrink-0 text-brand-700" />
          <span>{timeStr}</span>
          {tz && <span className="text-slate-400">({tz})</span>}
        </div>
      </div>
    );
  }

  return (
    <div className="hidden items-center gap-3 md:flex">
      <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
        <MapPin className="h-3.5 w-3.5 shrink-0 text-brand-700" />
        <span className="max-w-[160px] truncate">{locationText}</span>
        <button
          type="button"
          onClick={() => requestLocation(true)}
          className="rounded-md p-0.5 text-slate-500 hover:text-navy-900"
          aria-label={status === 'denied' ? 'Enable location' : 'Refresh location'}
          title={status === 'denied' ? 'Enable location' : 'Refresh location'}
        >
          {status === 'denied' ? <MapPin className="h-3 w-3" /> : <RefreshCw className="h-3 w-3" />}
        </button>
      </div>
      <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700">
        <Clock className="h-3.5 w-3.5 shrink-0 text-brand-700" />
        <span>{timeStr}</span>
        {tz && <span className="text-slate-400">{tz.split('/').pop()?.replace('_', ' ')}</span>}
      </div>
    </div>
  );
}

export default function PublicLayout() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8 md:h-20 lg:h-24">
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
          <LiveInfo />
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
              <LiveInfo compact />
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
