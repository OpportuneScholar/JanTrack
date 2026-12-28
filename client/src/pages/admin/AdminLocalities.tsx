import { FormEvent, useCallback, useEffect, useState } from 'react';
import { MapPin, Plus, Save, Trash2 } from 'lucide-react';
import { del, get, patch, post } from '../../lib/api';
import { useToast } from '../../lib/toast';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  Field,
  Input,
  PageHeader,
  PageLoader,
} from '../../components/ui';

interface LocalityRequest {
  id: string;
  name: string;
  district: string;
  state: string;
  pincode: string;
  requesterEmail: string;
  status: string;
  createdAt: string;
}

interface Locality {
  id: string;
  name: string;
  district: string;
  tehsil: string;
  state: string;
  pincodes: string[];
  isActive: boolean;
  isDemo: boolean;
  kind?: 'locality' | 'subdistrict';
  lgdCode?: string;
  userCount?: number;
  complaintCount?: number;
}

export default function AdminLocalities() {
  const toast = useToast();
  const [items, setItems] = useState<Locality[]>([]);
  const [directoryCount, setDirectoryCount] = useState(0);
  const [requests, setRequests] = useState<LocalityRequest[]>([]);
  const [reviewingRequestId, setReviewingRequestId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', district: '', tehsil: '', state: '', pincodes: '', isActive: true });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [data, requestData] = await Promise.all([
        get('/admin/localities?includeInactive=true'),
        get('/admin/locality-requests?status=pending'),
      ]);
      setItems(data.localities || []);
      setDirectoryCount(Number(data.directoryStats?.subdistricts || 0));
      setRequests(requestData.items || []);
    } catch (e: any) {
      setError(e?.message || 'Could not load localities.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (form.name.trim().length < 2) {
      setFormError('Locality name must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      await post('/admin/localities', {
        name: form.name.trim(),
        district: form.district.trim(),
        tehsil: form.tehsil.trim(),
        state: form.state.trim(),
        pincodes: form.pincodes.split(',').map((p) => p.trim()).filter(Boolean),
        isActive: form.isActive,
      });
      toast.success('Locality created.');
      setForm({ name: '', district: '', tehsil: '', state: '', pincodes: '', isActive: true });
      await load();
    } catch (err: any) {
      setFormError(err?.message || 'Could not create locality.');
    } finally {
      setSaving(false);
    }
  };

  const reviewLocalityRequest = async (request: LocalityRequest, action: 'approve' | 'reject') => {
    setReviewingRequestId(request.id);
    try {
      const result = await patch(`/admin/locality-requests/${request.id}`, {
        action,
        note: action === 'approve' ? 'Approved after administrator review.' : 'Not sufficiently verified as a JanTrack locality.',
      });
      toast.success(result.message || (action === 'approve' ? 'Locality approved.' : 'Request rejected.'));
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not review this locality request.');
    } finally {
      setReviewingRequestId('');
    }
  };

  const toggleActive = async (loc: Locality) => {
    try {
      await patch(`/admin/localities/${loc.id}`, { isActive: !loc.isActive });
      toast.success(loc.isActive ? 'Locality deactivated.' : 'Locality activated.');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not update locality.');
    }
  };

  if (loading) return <PageLoader label="Loading localities…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div>
      <PageHeader eyebrow="Administration" title="Localities" description="India-wide tehsil and sub-district records sync automatically from the LGD directory. Manage local wards and review citizen locality requests here." />

      <div className="mb-6 rounded-xl border border-brand-200 bg-brand-50/50 px-4 py-3">
        <p className="text-sm font-semibold text-navy-900">India-wide tehsil directory</p>
        <p className="mt-1 text-sm text-slate-700">
          <span className="font-semibold">{directoryCount.toLocaleString('en-IN')}</span> LGD sub-district records currently available in JanTrack.
          The backend refreshes this directory automatically; no CSV upload is required.
        </p>
      </div>

      <Card className="mb-6">
        <CardHeader
          title="Citizen locality requests"
          description="New wards and neighbourhoods requested during registration. Approve only after checking the district/state and whether this is a distinct locality."
          icon={MapPin}
        />
        {requests.length === 0 ? (
          <p className="px-5 pb-5 text-sm text-slate-500">No pending locality requests.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {requests.map((request) => (
              <li key={request.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-navy-900">{request.name}</p>
                  <p className="text-xs text-slate-600">
                    {[request.district, request.state, request.pincode].filter(Boolean).join(' · ')}
                  </p>
                  <p className="text-xs text-slate-500">
                    Requested by {request.requesterEmail} · {new Date(request.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    onClick={() => reviewLocalityRequest(request, 'approve')}
                    loading={reviewingRequestId === request.id}
                    disabled={Boolean(reviewingRequestId)}
                  >
                    Approve & add
                  </Button>
                  <Button
                    size="sm"
                    variant="dangerOutline"
                    onClick={() => reviewLocalityRequest(request, 'reject')}
                    disabled={Boolean(reviewingRequestId)}
                  >
                    Reject
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1.1fr_1fr]">
        <Card>
          <CardHeader title="Existing localities" icon={MapPin} />
          {items.length === 0 ? (
            <EmptyState icon={MapPin} title="No localities" />
          ) : (
            <ul className="divide-y divide-slate-100">
              {items.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                  <div>
                    <p className="font-medium text-navy-900">{l.name}{l.kind === 'subdistrict' ? ' (Tehsil / sub-district)' : ''}</p>
                    <p className="text-xs text-slate-500">
                      {l.district || '—'}{l.state ? `, ${l.state}` : ''}{l.lgdCode ? ` · LGD ${l.lgdCode}` : ''} · PIN {l.pincodes.join(', ') || '—'} · {l.userCount || 0} citizens · {l.complaintCount || 0} complaints
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge className={l.isActive ? 'bg-brand-50 text-brand-800 ring-brand-200' : 'bg-slate-100 text-slate-600 ring-slate-200'}>
                      {l.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                    <Button size="sm" variant="secondary" onClick={() => toggleActive(l)}>
                      {l.isActive ? 'Deactivate' : 'Activate'}
                    </Button>
                    {l.isActive && (
                      <Button size="sm" variant="dangerOutline" onClick={() => del(`/admin/localities/${l.id}`).then(() => { toast.success('Locality deactivated.'); load(); }).catch((e: any) => toast.error(e?.message))}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title="Add locality" icon={Plus} />
          <form onSubmit={create} className="space-y-4 p-5">
            {formError && <Alert tone="error">{formError}</Alert>}
            <Field label="Name" htmlFor="loc-name" required>
              <Input id="loc-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="District / city" htmlFor="loc-district">
              <Input id="loc-district" value={form.district} onChange={(e) => setForm({ ...form, district: e.target.value })} />
            </Field>
            <Field label="Tehsil / sub-district (optional)" htmlFor="loc-tehsil">
              <Input id="loc-tehsil" value={form.tehsil} onChange={(e) => setForm({ ...form, tehsil: e.target.value })} />
            </Field>
            <Field label="State" htmlFor="loc-state">
              <Input id="loc-state" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
            </Field>
            <Field label="PIN codes (comma separated)" htmlFor="loc-pincodes">
              <Input id="loc-pincodes" value={form.pincodes} onChange={(e) => setForm({ ...form, pincodes: e.target.value })} />
            </Field>
            <div className="flex justify-end">
              <Button type="submit" loading={saving}>
                <Save className="h-4 w-4" /> Create locality
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}
