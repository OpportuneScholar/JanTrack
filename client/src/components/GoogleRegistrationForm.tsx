import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Loader2, UserPlus } from 'lucide-react';
import { ApiError, post } from '../lib/api';
import { Alert, Button, Field, Input } from './ui';
import LocalityPicker from './LocalityPicker';

interface PendingGoogleRegistration {
  requiresRegistration?: boolean;
  requiresProfileCompletion?: boolean;
  registrationToken: string;
  profile: { name?: string; email?: string; picture?: string };
}

interface GoogleRegistrationFormProps {
  pending: PendingGoogleRegistration;
  onCancel: () => void;
  onDone: (user: any) => void;
}

export default function GoogleRegistrationForm({ pending, onCancel, onDone }: GoogleRegistrationFormProps) {
  const [localityId, setLocalityId] = useState('');
  const [phone, setPhone] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isCompletion = Boolean(pending.requiresProfileCompletion);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!localityId) {
      setError('Select your locality from the list.');
      return;
    }
    if (!agreed) {
      setError('You must accept the Privacy Policy and Terms and Conditions.');
      return;
    }
    setBusy(true);
    try {
      const data = await post<{ user: any }>('/auth/google/register', {
        registrationToken: pending.registrationToken,
        localityId,
        phone: phone.trim() || undefined,
        acceptTerms: true,
      });
      onDone(data.user);
    } catch (err: any) {
      if (err instanceof ApiError && err.fields) {
        // Server validation uses `details`; keep a friendly fallback.
      }
      setError(err instanceof ApiError ? err.message : 'Google registration failed. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4 p-5" noValidate>
      <div className="flex items-center gap-3">
        {pending.profile.picture ? (
          <img src={pending.profile.picture} alt="" className="h-12 w-12 rounded-full border border-slate-200 object-cover" />
        ) : (
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-700">
            <UserPlus className="h-5 w-5" />
          </div>
        )}
        <div>
          <h2 className="text-base font-semibold text-navy-900">
            {isCompletion ? 'Complete your registration' : 'Complete your citizen registration'}
          </h2>
          <p className="text-xs text-slate-600">
            {pending.profile.name || 'Google account'} · {pending.profile.email}
          </p>
        </div>
      </div>

      {error && <Alert tone="error">{error}</Alert>}

      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs leading-relaxed text-slate-600">
        {isCompletion
          ? 'Your existing JanTrack account is linked to Google. Choose your locality to continue. Your role and existing data are preserved.'
          : 'Your JanTrack account will be created as a Citizen account only. Officer and administrator accounts are created by a platform administrator.'}
      </p>

      <Field
        label="Locality / ward"
        htmlFor="google-locality"
        hint="Choose the locality where you live. This decides which complaints you can see and verify. Selecting a locality is not proof of residence."
        required
      >
        <LocalityPicker
          id="google-locality"
          value={localityId}
          onChange={setLocalityId}
          requesterEmail={pending.profile.email || ''}
          hint="GPS is optional and is not proof of residence."
        />
      </Field>

      <Field label="Phone number (optional)" htmlFor="google-phone">
        <Input id="google-phone" type="tel" autoComplete="tel" placeholder="Optional contact number" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>

      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input type="checkbox" className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span>
          I have read and agree to the{' '}
          <Link to="/privacy" target="_blank" rel="noreferrer" className="jt-link">
            Privacy Policy
          </Link>{' '}
          and{' '}
          <Link to="/terms" target="_blank" rel="noreferrer" className="jt-link">
            Terms and Conditions
          </Link>
          .
        </span>
      </label>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" size="lg" className="w-full sm:flex-1" loading={busy} disabled={!localityId || !agreed}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
          {isCompletion ? 'Save locality and continue' : 'Create citizen account'}
        </Button>
        <Button type="button" variant="secondary" size="lg" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </form>
  );
}