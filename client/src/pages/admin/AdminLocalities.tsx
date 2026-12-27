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

interface Locality {
  id: string;
  name: string;
  district: string;
  tehsil: string;
  state: string;
  pincodes: string[];
  isActive: boolean;
  isDemo: boolean;
  userCount?: number;
  complaintCount?: number;
}

export default function AdminLocalities() {
  const toast = useToast();
  const [items, setItems] = useState<Locality[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [form, setForm] = useState({ name: '', district: '', tehsil: '', state: '', pincodes: '', isActive: true });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await get('/admin/localities?includeInactive=true');
      setItems(data.localities || []);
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
      <PageHeader eyebrow="Administration" title="Localities" description="Manage the active localities citizens can register in. Deactivation keeps historical records." />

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
                    <p className="font-medium text-navy-900">{l.name}</p>
                    <p className="text-xs text-slate-500">
                      {l.district || '—'}{l.tehsil ? ` / ${l.tehsil}` : ''}{l.state ? `, ${l.state}` : ''} · PIN {l.pincodes.join(', ') || '—'} · {l.userCount || 0} citizens · {l.complaintCount || 0} complaints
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
