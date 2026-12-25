import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Layers, Pencil, Plus, PowerOff, Users } from 'lucide-react';
import { del, get, patch, post } from '../../lib/api';
import { useToast } from '../../lib/toast';
import type { Department } from '../../lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  PageLoader,
  Textarea,
} from '../../components/ui';

interface DeptForm {
  name: string;
  code: string;
  description: string;
  high: string;
  medium: string;
  low: string;
}

const EMPTY: DeptForm = { name: '', code: '', description: '', high: '24', medium: '72', low: '168' };

export default function AdminDepartments() {
  const toast = useToast();
  const [items, setItems] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [editDept, setEditDept] = useState<Department | null>(null);
  const [deactivate, setDeactivate] = useState<Department | null>(null);
  const [form, setForm] = useState<DeptForm>(EMPTY);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    get('/admin/departments')
      .then((d) => alive && setItems(d.departments || []))
      .catch((e: any) => alive && setError(e.message || 'Could not load departments.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const openEdit = (d: Department) => {
    setForm({
      name: d.name,
      code: d.code,
      description: d.description || '',
      high: String(d.slaHours?.high ?? 24),
      medium: String(d.slaHours?.medium ?? 72),
      low: String(d.slaHours?.low ?? 168),
    });
    setFormError('');
    setFieldErrors({});
    setEditDept(d);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFieldErrors({});
    const errs: Record<string, string> = {};
    if (form.name.trim().length < 3) errs.name = 'Name must be at least 3 characters.';
    if (form.code.trim().length < 2) errs.code = 'Code must be at least 2 characters.';
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;
    setBusy(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        description: form.description.trim(),
        slaHours: { high: Number(form.high), medium: Number(form.medium), low: Number(form.low) },
      };
      if (editDept) {
        await patch(`/admin/departments/${editDept.id}`, payload);
        toast.success('Department updated.');
        setEditDept(null);
      } else {
        payload.code = form.code.trim();
        await post('/admin/departments', payload);
        toast.success('Department created.');
        setCreateOpen(false);
      }
      reload();
    } catch (err: any) {
      setFormError(err?.message || 'Could not save the department.');
      if (err?.fields) setFieldErrors(err.fields);
    } finally {
      setBusy(false);
    }
  };

  const confirmDeactivate = async () => {
    if (!deactivate) return;
    setBusy(true);
    try {
      await del(`/admin/departments/${deactivate.id}`);
      toast.success('Department deactivated. Historical complaints are kept.');
      setDeactivate(null);
      reload();
    } catch (err: any) {
      toast.error(err?.message || 'Could not deactivate the department.');
      setDeactivate(null);
    } finally {
      setBusy(false);
    }
  };

  const formFields = () => (
    <form onSubmit={save} className="space-y-4" noValidate>
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="grid gap-4 sm:grid-cols-[1fr_160px]">
        <Field label="Department name" htmlFor="dept-name" error={fieldErrors.name} required>
          <Input id="dept-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="For example: Road Maintenance" />
        </Field>
        <Field label="Short code" htmlFor="dept-code" error={fieldErrors.code} hint={editDept ? 'Code cannot be changed.' : 'Uppercase letters, 2–12 characters.'} required>
          <Input id="dept-code" value={form.code} disabled={Boolean(editDept)} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} placeholder="ROADS" />
        </Field>
      </div>
      <Field label="Description" htmlFor="dept-desc">
        <Textarea id="dept-desc" rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="What does this department handle?" />
      </Field>
      <div>
        <p className="jt-label">SLA deadlines (hours by priority)</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="High priority" htmlFor="dept-high" error={fieldErrors['slaHours.high']}>
            <Input id="dept-high" type="number" min={1} max={8760} value={form.high} onChange={(e) => setForm((f) => ({ ...f, high: e.target.value }))} />
          </Field>
          <Field label="Medium priority" htmlFor="dept-medium" error={fieldErrors['slaHours.medium']}>
            <Input id="dept-medium" type="number" min={1} max={8760} value={form.medium} onChange={(e) => setForm((f) => ({ ...f, medium: e.target.value }))} />
          </Field>
          <Field label="Low priority" htmlFor="dept-low" error={fieldErrors['slaHours.low']}>
            <Input id="dept-low" type="number" min={1} max={8760} value={form.low} onChange={(e) => setForm((f) => ({ ...f, low: e.target.value }))} />
          </Field>
        </div>
        <p className="mt-1 text-xs text-slate-500">Changing SLA hours affects new complaints only. Existing deadlines are not changed.</p>
      </div>
      <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
        <Button variant="secondary" onClick={() => (editDept ? setEditDept(null) : setCreateOpen(false))} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          {editDept ? 'Save changes' : 'Create department'}
        </Button>
      </div>
    </form>
  );

  return (
    <div>
      <PageHeader
        title="Department management"
        description="Departments receive routed complaints. Each department has SLA deadlines by priority and a team of officers."
        actions={
          <Button
            onClick={() => {
              setForm(EMPTY);
              setFormError('');
              setFieldErrors({});
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add department
          </Button>
        }
      />

      {loading ? (
        <PageLoader label="Loading departments…" />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState icon={Layers} title="No departments yet" description="Add departments before creating categories." />
        </Card>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {items.map((d) => (
            <Card key={d.id} className={`flex flex-col p-5 ${d.isActive === false ? 'opacity-70' : ''}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-base font-semibold text-navy-900">{d.name}</h2>
                    <Badge className="bg-slate-100 text-slate-700 ring-slate-200">{d.code}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-slate-600">{d.description || 'No description.'}</p>
                </div>
                {d.isActive === false ? (
                  <Badge className="bg-rose-50 text-rose-800 ring-rose-200">Inactive</Badge>
                ) : (
                  <Badge className="bg-brand-50 text-brand-800 ring-brand-200">Active</Badge>
                )}
              </div>

              <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-rose-50 px-2 py-2">
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-rose-700">High</dt>
                  <dd className="text-sm font-bold text-navy-900">{d.slaHours.high} h</dd>
                </div>
                <div className="rounded-lg bg-amber-50 px-2 py-2">
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-amber-700">Medium</dt>
                  <dd className="text-sm font-bold text-navy-900">{d.slaHours.medium} h</dd>
                </div>
                <div className="rounded-lg bg-slate-100 px-2 py-2">
                  <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">Low</dt>
                  <dd className="text-sm font-bold text-navy-900">{d.slaHours.low} h</dd>
                </div>
              </dl>

              <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Users className="h-3.5 w-3.5" /> {d.officerCount ?? 0} officer{d.officerCount === 1 ? '' : 's'}
                </span>
                <span>· {d.complaintCount ?? 0} complaint{d.complaintCount === 1 ? '' : 's'}</span>
                {d.isDemonstration && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo department</Badge>}
              </div>

              <div className="mt-auto flex flex-wrap gap-2 pt-4">
                <Button variant="secondary" size="sm" onClick={() => openEdit(d)}>
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </Button>
                {d.isActive !== false && (
                  <Button variant="ghost" size="sm" onClick={() => setDeactivate(d)}>
                    <PowerOff className="h-3.5 w-3.5" /> Deactivate
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Alert tone="info" className="mt-6">
        Demonstration departments are seeded for the hackathon. They do not describe real government offices, officers
        or official contact details. Deactivating a department keeps all historical complaints and hides it from new
        routing.
      </Alert>

      <Modal open={createOpen} title="Add department" onClose={() => setCreateOpen(false)} size="lg">
        {formFields()}
      </Modal>
      <Modal open={Boolean(editDept)} title={`Edit department — ${editDept?.name || ''}`} onClose={() => setEditDept(null)} size="lg">
        {formFields()}
      </Modal>
      <ConfirmDialog
        open={Boolean(deactivate)}
        title={`Deactivate ${deactivate?.name || ''}?`}
        description="The department will no longer be available for new categories or routing. Historical complaints are kept. Departments with open complaints cannot be deactivated."
        confirmLabel="Deactivate department"
        tone="danger"
        loading={busy}
        onCancel={() => setDeactivate(null)}
        onConfirm={confirmDeactivate}
      />
    </div>
  );
}
