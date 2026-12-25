import { Link } from 'react-router-dom';
import { Building2, Mail, MapPin, Phone, Settings as SettingsIcon, ShieldCheck, UserRound } from 'lucide-react';
import { useAuth } from '../lib/auth';
import { formatDateTime, initials } from '../lib/format';
import { Badge, Button, Card, CardHeader, PageHeader } from '../components/ui';
import { InfoRow } from '../components/ComplaintBits';

const ROLE_LABEL: Record<string, string> = {
  citizen: 'Citizen',
  officer: 'Department Officer',
  admin: 'Administrator',
};

export default function Profile() {
  const { user } = useAuth();
  if (!user) return null;
  const dept = typeof user.department === 'object' && user.department ? user.department.name : '';
  const address = user.address || {};
  const addressText = [address.line, address.area, address.district, address.state, address.pincode].filter(Boolean).join(', ');

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow="Profile"
        title="Your profile"
        description="Account information for this JanTrack workspace. Contact an administrator if your role or department is wrong."
        actions={
          <Link to="/app/settings">
            <Button variant="secondary">
              <SettingsIcon className="h-4 w-4" /> Edit profile &amp; password
            </Button>
          </Link>
        }
      />

      <div className="grid gap-6 md:grid-cols-[280px_1fr]">
        <Card className="h-fit p-6 text-center">
          <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-brand-600 text-2xl font-bold text-white">
            {initials(user.name)}
          </span>
          <h2 className="mt-3 text-lg font-bold text-navy-900">{user.name}</h2>
          <p className="text-sm text-slate-500">{user.email}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            <Badge className="bg-brand-50 text-brand-800 ring-brand-200">{ROLE_LABEL[user.role]}</Badge>
            {user.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo account</Badge>}
            {user.isActive === false && <Badge className="bg-rose-50 text-rose-800 ring-rose-200">Inactive</Badge>}
          </div>
          {dept && (
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
              <Building2 className="h-3.5 w-3.5" /> {dept}
              {user.designation ? ` · ${user.designation}` : ''}
            </p>
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Account details" icon={UserRound} />
            <div className="px-5 py-3">
              <dl>
                <InfoRow label="Full name">{user.name}</InfoRow>
                <InfoRow label="Email">
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5 text-slate-400" /> {user.email}
                  </span>
                </InfoRow>
                <InfoRow label="Phone">
                  <span className="inline-flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5 text-slate-400" /> {user.phone || 'Not provided'}
                  </span>
                </InfoRow>
                <InfoRow label="Role">{ROLE_LABEL[user.role]}</InfoRow>
                {user.role === 'officer' && <InfoRow label="Department">{dept || 'Not assigned'}</InfoRow>}
                {user.role === 'officer' && <InfoRow label="Designation">{user.designation || '—'}</InfoRow>}
                <InfoRow label="Account created">{formatDateTime(user.createdAt)}</InfoRow>
                <InfoRow label="Last login">{formatDateTime(user.lastLoginAt)}</InfoRow>
              </dl>
            </div>
          </Card>

          <Card>
            <CardHeader title="Default address" description="Pre-fills address text in report forms. Never used as GPS coordinates." icon={MapPin} />
            <div className="p-5 text-sm text-slate-700">
              {addressText ? (
                <p className="inline-flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" /> {addressText}
                </p>
              ) : (
                <p className="text-slate-500">No default address saved. You can add one in Settings.</p>
              )}
              <div className="mt-3">
                <Link to="/app/settings" className="jt-link text-sm">
                  Update address in Settings
                </Link>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Security" icon={ShieldCheck} />
            <div className="space-y-2 p-5 text-sm text-slate-600">
              <p>
                Passwords are stored as bcrypt hashes. You stay logged in with a secure HTTP-only session cookie. Log out
                from the top bar or sidebar when you finish on a shared computer.
              </p>
              <Link to="/app/settings" className="jt-link text-sm">
                Change your password
              </Link>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
