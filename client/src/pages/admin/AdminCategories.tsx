import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ClipboardList, Pencil, Plus, PowerOff } from 'lucide-react';
import { del, get, patch, post } from '../../lib/api';
import { useToast } from '../../lib/toast';
import type { Category, Department } from '../../lib/types';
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
  Select,
  Textarea,
} from '../../components/ui';

interface CatForm {
  name: string;
  departmentId: string;
  description: string;
  keywords: string;
  basePriority: 'high' | 'medium' | 'low';
  slaHigh: string;
  slaMedium: string;
  slaLow: string;
}

const EMPTY: CatForm = { name: '', departmentId: '', description: '', keywords: '', basePriority: 'medium', slaHigh: '', slaMedium: '', slaLow: '' };

export default function AdminCategories() {
  const toast = useToast();
  const [items, setItems] = useState<Category[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  const [createOpen, setCreateOpen] = useState(false);
  const [editCat, setEditCat] = useState<Category | null>(null);
  const [deactivate, setDeactivate] = useState<Category | null>(null);
  const [form, setForm] = useState<CatForm>(EMPTY);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    Promise.all([get('/admin/categories'), get('/admin/departments')])
      .then(([c, d]) => {
        if (!alive) return;
        setItems(c.categories || []);
        setDepartments(d.departments || []);
      })
      .catch((e: any) => alive && setError(e.message || 'Could not load categories.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [reloadKey]);

  const openEdit = (c: Category) => {
    const dept = c.department as any;
    setForm({
      name: c.name,
      departmentId: dept?.id || '',
      description: c.description || '',
      keywords: (c.keywords || []).join(', '),
      basePriority: c.basePriority || 'medium',
      slaHigh: c.slaHours?.high ? String(c.slaHours.high) : '',
      slaMedium: c.slaHours?.medium ? String(c.slaHours.medium) : '',
      slaLow: c.slaHours?.low ? String(c.slaHours.low) : '',
    });
    setFormError('');
    setFieldErrors({});
    setEditCat(c);
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFieldErrors({});
    const errs: Record<string, string> = {};
    if (form.name.trim().length < 3) errs.name = 'Name must be at least 3 characters.';
    if (!form.departmentId) errs.departmentId = 'Select a department.';
    if (!form.keywords.trim()) errs.keywords = 'Add at least one keyword for the fallback analyzer.';
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    const slaHours: Record<string, number> = {};
    if (form.slaHigh.trim()) slaHours.high = Number(form.slaHigh);
    if (form.slaMedium.trim()) slaHours.medium = Number(form.slaMedium);
    if (form.slaLow.trim()) slaHours.low = Number(form.slaLow);

    setBusy(true);
    try {
      if (editCat) {
        await patch(`/admin/categories/${editCat.id}`, {
          name: form.name.trim(),
          departmentId: form.departmentId,
          description: form.description.trim(),
          keywords: form.keywords,
          basePriority: form.basePriority,
          slaHours,
        });
        toast.success('Category updated.');
        setEditCat(null);
      } else {
        await post('/admin/categories', {
          name: form.name.trim(),
          departmentId: form.departmentId,
          description: form.description.trim(),
          keywords: form.keywords,
          basePriority: form.basePriority,
          slaHours: Object.keys(slaHours).length ? slaHours : undefined,
        });
        toast.success('Category created.');
        setCreateOpen(false);
      }
      reload();
    } catch (err: any) {
      setFormError(err?.message || 'Could not save the category.');
      if (err?.fields) setFieldErrors(err.fields);
    } finally {
      setBusy(false);
    }
  };

  const confirmDeactivate = async () => {
    if (!deactivate) return;
    setBusy(true);
    try {
      await del(`/admin/categories/${deactivate.id}`);
      toast.success('Category deactivated. Existing complaints keep their category.');
      setDeactivate(null);
      reload();
    } catch (err: any) {
      toast.error(err?.message || 'Could not deactivate the category.');
    } finally {
      setBusy(false);
    }
  };

  const fields = () => (
    <form onSubmit={save} className="space-y-4" noValidate>
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Category name" htmlFor="cat-name" error={fieldErrors.name} required>
          <Input id="cat-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} placeholder="For example: Road Damage & Potholes" />
        </Field>
        <Field label="Department" htmlFor="cat-dept" error={fieldErrors.departmentId} required>
          <Select id="cat-dept" value={form.departmentId} onChange={(e) => setForm((f) => ({ ...f, departmentId: e.target.value }))}>
            <option value="">Select a department…</option>
            {departments.filter((d) => d.isActive !== false || d.id === form.departmentId).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.code}){d.isActive === false ? ' — inactive' : ''}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Field label="Description" htmlFor="cat-desc">
        <Textarea id="cat-desc" rows={2} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} placeholder="Short description shown to citizens and used in AI prompts." />
      </Field>
      <Field
        label="Keywords for the fallback analyzer"
        htmlFor="cat-keywords"
        error={fieldErrors.keywords}
        hint="Comma separated. Used when Gemini is not configured or unavailable, and when Gemini returns an unknown category."
        required
      >
        <Textarea id="cat-keywords" rows={2} value={form.keywords} onChange={(e) => setForm((f) => ({ ...f, keywords: e.target.value }))} placeholder="pothole, road, pavement, asphalt" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-4">
        <Field label="Default priority" htmlFor="cat-priority" hint="Used when no urgent keyword is found.">
          <Select id="cat-priority" value={form.basePriority} onChange={(e) => setForm((f) => ({ ...f, basePriority: e.target.value as CatForm['basePriority'] }))}>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </Select>
        </Field>
        <Field label="SLA high (h)" htmlFor="cat-sla-high">
          <Input id="cat-sla-high" type="number" min={1} max={8760} placeholder="Dept default" value={form.slaHigh} onChange={(e) => setForm((f) => ({ ...f, slaHigh: e.target.value }))} />
        </Field>
        <Field label="SLA medium (h)" htmlFor="cat-sla-medium">
          <Input id="cat-sla-medium" type="number" min={1} max={8760} placeholder="Dept default" value={form.slaMedium} onChange={(e) => setForm((f) => ({ ...f, slaMedium: e.target.value }))} />
        </Field>
        <Field label="SLA low (h)" htmlFor="cat-sla-low">
          <Input id="cat-sla-low" type="number" min={1} max={8760} placeholder="Dept default" value={form.slaLow} onChange={(e) => setForm((f) => ({ ...f, slaLow: e.target.value }))} />
        </Field>
      </div>
      <p className="text-xs text-slate-500">
        SLA fields are optional overrides. Leave them empty to use the department deadline. Category overrides apply to
        new complaints only.
      </p>
      <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
        <Button variant="secondary" onClick={() => (editCat ? setEditCat(null) : setCreateOpen(false))} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          {editCat ? 'Save changes' : 'Create category'}
        </Button>
      </div>
    </form>
  );

  return (
    <div>
      <PageHeader
        title="Category management"
        description="Categories route complaints to departments and drive AI classification. Each category has keywords for the fallback analyzer and an optional SLA override."
        actions={
          <Button
            onClick={() => {
              setForm(EMPTY);
              setFormError('');
              setFieldErrors({});
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add category
          </Button>
        }
      />

      {loading ? (
        <PageLoader label="Loading categories…" />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState icon={ClipboardList} title="No categories yet" description="Add departments first, then create complaint categories." />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="jt-table min-w-[960px]">
              <thead>
                <tr>
                  <th>Category</th>
                  <th>Department</th>
                  <th>Fallback keywords</th>
                  <th>Base priority</th>
                  <th>SLA override (H/M/L)</th>
                  <th>Complaints</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {items.map((c) => {
                  const dept = c.department as any;
                  const sla = c.slaHours || {};
                  const slaText = [sla.high, sla.medium, sla.low].filter((v) => typeof v === 'number').length
                    ? `${sla.high ?? '—'} / ${sla.medium ?? '—'} / ${sla.low ?? '—'} h`
                    : 'Department default';
                  return (
                    <tr key={c.id}>
                      <td className="max-w-[260px]">
                        <p className="font-semibold text-navy-900">{c.name}</p>
                        <p className="font-mono text-xs text-slate-500">{c.slug}</p>
                        {c.description && <p className="mt-0.5 text-xs text-slate-500">{c.description}</p>}
                      </td>
                      <td className="text-sm text-slate-600">
                        {dept ? (
                          <>
                            {dept.name}
                            {dept.isActive === false && <Badge className="ml-1.5 bg-rose-50 text-rose-700 ring-rose-200">Dept inactive</Badge>}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="max-w-[240px]">
                        <div className="flex flex-wrap gap-1">
                          {(c.keywords || []).slice(0, 5).map((k) => (
                            <span key={k} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                              {k}
                            </span>
                          ))}
                          {(c.keywords || []).length > 5 && <span className="text-[11px] text-slate-400">+{(c.keywords || []).length - 5}</span>}
                        </div>
                      </td>
                      <td className="text-sm capitalize text-slate-600">{c.basePriority}</td>
                      <td className="whitespace-nowrap text-xs text-slate-600">{slaText}</td>
                      <td className="text-sm text-slate-600">{c.complaintCount ?? 0}</td>
                      <td>
                        {c.isActive === false ? (
                          <Badge className="bg-rose-50 text-rose-800 ring-rose-200">Inactive</Badge>
                        ) : (
                          <Badge className="bg-brand-50 text-brand-800 ring-brand-200">Active</Badge>
                        )}
                      </td>
                      <td>
                        <div className="flex justify-end gap-1.5">
                          <Button variant="secondary" size="sm" onClick={() => openEdit(c)}>
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                          {c.isActive !== false && (
                            <Button variant="ghost" size="sm" onClick={() => setDeactivate(c)}>
                              <PowerOff className="h-3.5 w-3.5" /> Deactivate
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Alert tone="info" className="mt-6">
        Deactivating a category hides it from new complaints but keeps all existing complaints. Keyword changes take
        effect for the next AI fallback analysis.
      </Alert>

      <Modal open={createOpen} title="Add category" onClose={() => setCreateOpen(false)} size="lg">
        {fields()}
      </Modal>
      <Modal open={Boolean(editCat)} title={`Edit category — ${editCat?.name || ''}`} onClose={() => setEditCat(null)} size="lg">
        {fields()}
      </Modal>
      <ConfirmDialog
        open={Boolean(deactivate)}
        title={`Deactivate ${deactivate?.name || ''}?`}
        description="Citizens will not be able to select this category for new complaints. Existing complaints are not changed."
        confirmLabel="Deactivate category"
        tone="danger"
        loading={busy}
        onCancel={() => setDeactivate(null)}
        onConfirm={confirmDeactivate}
      />
    </div>
  );
}
