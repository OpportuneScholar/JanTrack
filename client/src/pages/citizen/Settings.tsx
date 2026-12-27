import { FormEvent, useEffect, useState } from 'react';
import { KeyRound, MapPin, Save, Search, ShieldCheck } from 'lucide-react';
import { get, patch, post } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import { Alert, Button, Card, CardHeader, Field, Input, PageHeader } from '../../components/ui';

export default function Settings() {
  const { user, refresh } = useAuth();
  const toast = useToast();

  const [address, setAddress] = useState({ line: '', area: '', localityId: '', district: '', state: '', pincode: '' });
  const [localities, setLocalities] = useState<any[]>([]);
  const [localityQuery, setLocalityQuery] = useState('');
  const [profile, setProfile] = useState({ name: '', phone: '' });
  const [savingProfile, setSavingProfile] = useState(false);

  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});
  const [pwError, setPwError] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  useEffect(() => {
    get('/meta/localities').then((d) => setLocalities(d.localities || [])).catch(() => setLocalities([]));
  }, []);

  useEffect(() => {
    if (!user) return;
    setProfile({ name: user.name || '', phone: user.phone || '' });
    setAddress({
      line: user.address?.line || '',
      area: user.address?.area || '',
      localityId: user.address?.localityId || '',
      district: user.address?.district || '',
      state: user.address?.state || '',
      pincode: user.address?.pincode || '',
    });
  }, [user]);

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (profile.name.trim().length < 2) {
      toast.error('Name must be at least 2 characters.');
      return;
    }
    setSavingProfile(true);
    try {
      await patch('/auth/profile', {
        name: profile.name.trim(),
        phone: profile.phone.trim(),
        address: {
          line: address.line.trim(),
          area: address.area.trim(),
          localityId: address.localityId || undefined,
          district: address.district.trim(),
          state: address.state.trim(),
          pincode: address.pincode.trim(),
        },
      });
      await refresh();
      toast.success('Default location and contact details saved.');
    } catch (err: any) {
      toast.error(err?.message || 'Could not save your details.');
    } finally {
      setSavingProfile(false);
    }
  };

  const changePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPwError('');
    const errs: Record<string, string> = {};
    if (!pw.currentPassword) errs.currentPassword = 'Enter your current password.';
    if (pw.newPassword.length < 8) errs.newPassword = 'New password must be at least 8 characters.';
    if (pw.confirm !== pw.newPassword) errs.confirm = 'The new passwords do not match.';
    setPwErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setSavingPw(true);
    try {
      await post('/auth/change-password', { currentPassword: pw.currentPassword, newPassword: pw.newPassword });
      setPw({ currentPassword: '', newPassword: '', confirm: '' });
      toast.success('Password changed successfully.');
    } catch (err: any) {
      if (err?.fields) setPwErrors(err.fields);
      setPwError(err?.message || 'Could not change your password.');
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        eyebrow="Settings"
        title="Account settings"
        description="Manage your contact details, default report location and password."
      />

      <div className="space-y-6">
        <Card>
          <CardHeader
            title="Default location for reports"
            description="Used to pre-fill the address when you report a problem. JanTrack never uses this address as a GPS location."
            icon={MapPin}
          />
          <form onSubmit={saveProfile} className="space-y-4 p-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Full name" htmlFor="set-name" required>
                <Input id="set-name" value={profile.name} onChange={(e) => setProfile((p) => ({ ...p, name: e.target.value }))} />
              </Field>
              <Field label="Phone number" htmlFor="set-phone">
                <Input id="set-phone" value={profile.phone} onChange={(e) => setProfile((p) => ({ ...p, phone: e.target.value }))} />
              </Field>
            </div>
            <Field label="Address line" htmlFor="set-line">
              <Input id="set-line" placeholder="House / street / landmark" value={address.line} onChange={(e) => setAddress((a) => ({ ...a, line: e.target.value }))} />
            </Field>
            <div className="space-y-2">
              <Field label="Locality" htmlFor="set-locality" hint="Changing locality updates which complaints you can see and verify. Free-text area edits do not grant access to another locality.">
                <div className="space-y-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <Input id="set-locality-search" placeholder="Search locality" value={localityQuery} onChange={(e) => setLocalityQuery(e.target.value)} className="pl-9" />
                  </div>
                  <select
                    id="set-locality"
                    value={address.localityId}
                    onChange={(e) => {
                      const loc = localities.find((l) => l.id === e.target.value);
                      setAddress((a) => ({
                        ...a,
                        localityId: e.target.value,
                        area: loc?.name || a.area,
                        district: loc?.district || a.district,
                        state: loc?.state || a.state,
                        pincode: (loc?.pincodes && loc.pincodes[0]) || a.pincode,
                      }));
                    }}
                    className="jt-input"
                  >
                    <option value="">Keep current locality</option>
                    {localities
                      .filter((l) => !localityQuery.trim() || `${l.name} ${l.district} ${l.state}`.toLowerCase().includes(localityQuery.trim().toLowerCase()))
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}{l.district ? ` — ${l.district}` : ''}{l.state ? `, ${l.state}` : ''}
                        </option>
                      ))}
                  </select>
                </div>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Area (snapshot)" htmlFor="set-area">
                <Input id="set-area" value={address.area} onChange={(e) => setAddress((a) => ({ ...a, area: e.target.value }))} />
              </Field>
              <Field label="District / city" htmlFor="set-district">
                <Input id="set-district" value={address.district} onChange={(e) => setAddress((a) => ({ ...a, district: e.target.value }))} />
              </Field>
              <Field label="State" htmlFor="set-state">
                <Input id="set-state" value={address.state} onChange={(e) => setAddress((a) => ({ ...a, state: e.target.value }))} />
              </Field>
              <Field label="PIN code" htmlFor="set-pincode">
                <Input id="set-pincode" inputMode="numeric" value={address.pincode} onChange={(e) => setAddress((a) => ({ ...a, pincode: e.target.value }))} />
              </Field>
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={savingProfile}>
                <Save className="h-4 w-4" /> Save details
              </Button>
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader title="Change password" description="Use at least 8 characters. You stay logged in on this device." icon={KeyRound} />
          <form onSubmit={changePassword} className="space-y-4 p-5" noValidate>
            {pwError && <Alert tone="error">{pwError}</Alert>}
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Current password" htmlFor="pw-current" error={pwErrors.currentPassword} required>
                <Input id="pw-current" type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw((p) => ({ ...p, currentPassword: e.target.value }))} />
              </Field>
              <Field label="New password" htmlFor="pw-new" error={pwErrors.newPassword} required>
                <Input id="pw-new" type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw((p) => ({ ...p, newPassword: e.target.value }))} />
              </Field>
              <Field label="Confirm new password" htmlFor="pw-confirm" error={pwErrors.confirm} required>
                <Input id="pw-confirm" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw((p) => ({ ...p, confirm: e.target.value }))} />
              </Field>
            </div>
            <div className="flex justify-end">
              <Button type="submit" variant="secondary" loading={savingPw}>
                Update password
              </Button>
            </div>
          </form>
        </Card>

        <Card>
          <CardHeader title="Account and security" icon={ShieldCheck} />
          <div className="space-y-2 p-5 text-sm text-slate-600">
            <p>
              <span className="font-medium text-navy-900">Email:</span> {user?.email}
            </p>
            <p>
              <span className="font-medium text-navy-900">Role:</span>{' '}
              {user?.role === 'citizen' ? 'Citizen' : user?.role === 'officer' ? 'Department Officer' : 'Administrator'}
            </p>
            <p className="text-xs leading-relaxed text-slate-500">
              Your role is controlled by the server. Citizens cannot open officer or administrator pages, and officer
              accounts can only see complaints in their own department. Report a problem if you think your account was
              changed without permission.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
