import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Menu, Sparkles, X } from 'lucide-react';
import { useAuth, homeForRole } from '../lib/auth';
import { Button } from './ui';
import LiveInfo from './LiveInfo';

type LogoSize = 'default' | 'sidebar' | 'compact' | 'footer';

export function Logo({
  light = false,
  size = 'default',
}: {
  light?: boolean;
  size?: LogoSize;
}) {
  const imageSize: Record<LogoSize, string> = {
    default: 'h-10 sm:h-12 md:h-14 lg:h-16',
    sidebar: 'h-14 w-auto',
    compact: 'h-8 sm:h-9',
    footer: 'h-9 sm:h-10',
  };

  const image = (
    <img
      src="/logo.png"
      alt="JanTrack"
      draggable={false}
      className={`block max-w-full shrink-0 object-contain object-left ${imageSize[size]}`}
    />
  );

  return (
    <Link
      to="/"
      aria-label="JanTrack home"
      title="JanTrack home"
      className="inline-flex min-w-0 shrink-0 items-center rounded-xl outline-none transition-opacity hover:opacity-90 focus-visible:ring-2 focus-visible:ring-brand-600 focus-visible:ring-offset-2"
    >
      {light ? (
        <span className="inline-flex items-center rounded-xl bg-white px-2.5 py-1.5 shadow-sm">
          {image}
        </span>
      ) : image}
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
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 shadow-[0_1px_8px_rgba(15,23,42,0.025)] backdrop-blur-xl">
        <div className="mx-auto flex h-14 w-full max-w-[1440px] items-center gap-2 px-3 sm:h-16 sm:gap-5 sm:px-6 md:h-20 lg:h-24 lg:px-8">
          <Logo />
          <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
            {NAV_LINKS.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                className={({ isActive }) =>
                  `rounded-xl px-3.5 py-2.5 text-[13px] transition-colors duration-150 ${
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
          <LiveInfo className="hidden items-center gap-2 lg:flex" />
          <div className="hidden items-center gap-2 lg:flex">
            <Link to="/judge-demo">
              <Button variant="brandOutline" size="sm">
                <Sparkles className="h-3.5 w-3.5" /> Demo for Judges
              </Button>
            </Link>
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
          <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1.5 sm:gap-2 lg:hidden">
            <LiveInfo compact />
            <button
              className="shrink-0 rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 sm:p-2"
              onClick={() => setOpen((v) => !v)}
              aria-label="Toggle menu"
              aria-expanded={open}
            >
              {open ? <X className="h-5 w-5 sm:h-6 sm:w-6" /> : <Menu className="h-5 w-5 sm:h-6 sm:w-6" />}
            </button>
          </div>
        </div>
        {open && (
          <div className="border-t border-slate-200/80 bg-white px-4 py-4 shadow-lg lg:hidden">
            <nav className="flex flex-col gap-1.5" aria-label="Mobile navigation">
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
              <Link
                to="/judge-demo"
                onClick={() => setOpen(false)}
                className="mt-1 flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-brand-700 px-3 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-800"
              >
                <Sparkles className="h-4 w-4" /> Demo for Judges
              </Link>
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
        <div className="mx-auto grid w-full max-w-[1440px] gap-10 px-4 py-14 sm:px-6 md:grid-cols-4 lg:px-8 lg:py-16">
          <div className="md:col-span-1">
            <Logo light size="footer" />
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
              <li>
                <Link to="/judge-demo" className="hover:text-white">
                  Demo for Judges
                </Link>
              </li>
              <li>
                <Link to="/privacy" className="hover:text-white">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link to="/terms" className="hover:text-white">
                  Terms &amp; Conditions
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
          <div className="mx-auto flex w-full max-w-[1440px] flex-col items-center justify-between gap-3 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:px-6 lg:px-8">
            <span>© {new Date().getFullYear()} JanTrack. Report. Track. Verify.</span>
            <span className="flex flex-wrap items-center gap-3">
              <Link to="/privacy" className="hover:text-slate-300">
                Privacy Policy
              </Link>
              <Link to="/terms" className="hover:text-slate-300">
                Terms and Conditions
              </Link>
              <span>Maps and address search use OpenStreetMap contributors.</span>
            </span>
          </div>
        </div>
      </footer>
    </div>
  );
}
