import { FormEvent, useCallback, useEffect, useState } from 'react';
import { KeyRound, Pencil, Search, UserPlus, Users as UsersIcon, X } from 'lucide-react';
import { buildQuery, get, patch, post } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useToast } from '../../lib/toast';
import { formatDate } from '../../lib/format';
import type { Department, User } from '../../lib/types';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Field,
  Input,
  Modal,
  PageHeader,
  PageLoader,
  Pagination,
  Select,
} from '../../components/ui';

const ROLE_STYLE: Record<string, string> = {
  admin: 'bg-rose-50 text-rose-800 ring-rose-200',
  officer: 'bg-sky-50 text-sky-800 ring-sky-200',
  citizen: 'bg-brand-50 text-brand-800 ring-brand-200',
};

const ROLE_LABEL: Record<string, string> = { admin: 'Administrator', officer: 'Officer', citizen: 'Citizen' };

function deptOf(u: User): Department | null {
  return typeof u.department === 'object' && u.department ? (u.department as unknown as Department) : null;
}

interface UserForm {
  name: string;
  email: string;
  password: string;
  phone: string;
  role: 'citizen' | 'officer' | 'frontline' | 'admin';
  departmentId: string;
  designation: string;
  isActive: boolean;
}

const EMPTY_FORM: UserForm = { name: '', email: '', password: '', phone: '', role: 'citizen', departmentId: '', designation: '', isActive: true };

export default function AdminUsers() {
  const { user: me } = useAuth();
  const toast = useToast();
  const [role, setRole] = useState('');
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const [createOpen, setCreateOpen] = useState(false);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [resetUser, setResetUser] = useState<User | null>(null);
  const [form, setForm] = useState<UserForm>(EMPTY_FORM);
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    get('/admin/departments')
      .then((d) => setDepartments(d.departments || []))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError('');
    get(`/admin/users${buildQuery({ role, q, page, limit: 12 })}`)
      .then((d) => alive && setData(d))
      .catch((e: any) => alive && setError(e.message || 'Could not load users.'))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [role, q, page, reloadKey]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFormError('');
    setFieldErrors({});
    setCreateOpen(true);
  };

  const openEdit = (u: User) => {
    setForm({
      name: u.name,
      email: u.email,
      password: '',
      phone: u.phone || '',
      role: u.role,
      departmentId: deptOf(u)?.id || '',
      designation: u.designation || '',
      isActive: u.isActive,
    });
    setFormError('');
    setFieldErrors({});
    setEditUser(u);
  };

  const submitCreate = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFieldErrors({});
    setBusy(true);
    try {
      await post('/admin/users', {
        name: form.name.trim(),
        email: form.email.trim(),
        password: form.password,
        role: form.role,
        departmentId: form.role === 'officer' || form.role === 'frontline' ? form.departmentId || undefined : undefined,
        designation: form.designation.trim(),
        phone: form.phone.trim(),
      });
      toast.success(`${form.name.trim()} was created. Share the password securely with the user.`);
      setCreateOpen(false);
      reload();
    } catch (err: any) {
      setFormError(err?.message || 'Could not create the user.');
      if (err?.fields) setFieldErrors(err.fields);
    } finally {
      setBusy(false);
    }
  };

  const submitEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    setFormError('');
    setFieldErrors({});
    setBusy(true);
    try {
      await patch(`/admin/users/${editUser.id}`, {
        name: form.name.trim(),
        phone: form.phone.trim(),
        role: form.role,
        departmentId: form.role === 'officer' || form.role === 'frontline' ? form.departmentId || null : null,
        designation: form.designation.trim(),
        isActive: form.isActive,
      });
      toast.success('User updated.');
      setEditUser(null);
      reload();
    } catch (err: any) {
      setFormError(err?.message || 'Could not update the user.');
      if (err?.fields) setFieldErrors(err.fields);
    } finally {
      setBusy(false);
    }
  };

  const submitReset = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetUser) return;
    setFormError('');
    setBusy(true);
    try {
      await post(`/admin/users/${resetUser.id}/reset-password`, { newPassword });
      toast.success(`Password reset for ${resetUser.email}.`);
      setResetUser(null);
      setNewPassword('');
    } catch (err: any) {
      setFormError(err?.message || 'Could not reset the password.');
    } finally {
      setBusy(false);
    }
  };

  const formBody = (mode: 'create' | 'edit') => (
    <form onSubmit={mode === 'create' ? submitCreate : submitEdit} className="space-y-4" noValidate>
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name" htmlFor="u-name" error={fieldErrors.name} required>
          <Input id="u-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        </Field>
        <Field label="Email address" htmlFor="u-email" error={fieldErrors.email} required>
          <Input id="u-email" type="email" disabled={mode === 'edit'} value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
        </Field>
      </div>
      {mode === 'create' && (
        <Field label="Temporary password" htmlFor="u-password" error={fieldErrors.password} hint="At least 8 characters. The user can change it later in Settings." required>
          <Input id="u-password" type="text" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
        </Field>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Role" htmlFor="u-role" error={fieldErrors.role} required>
          <Select id="u-role" value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as UserForm['role'] }))}>
            <option value="citizen">Citizen</option>
            <option value="officer">Department Officer</option>
            <option value="frontline">Frontline Staff</option>
            <option value="admin">Administrator</option>
          </Select>
        </Field>
        <Field label="Phone (optional)" htmlFor="u-phone">
          <Input id="u-phone" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
        </Field>
      </div>
      {(form.role === 'officer' || form.role === 'frontline') && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Department" htmlFor="u-dept" error={fieldErrors.departmentId} required>
            <Select id="u-dept" value={form.departmentId} onChange={(e) => setForm((f) => ({ ...f, departmentId: e.target.value }))}>
              <option value="">Select a department…</option>
              {departments.filter((d) => d.isActive !== false || d.id === form.departmentId).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code}){d.isActive === false ? ' — inactive' : ''}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Designation (optional)" htmlFor="u-designation">
            <Input id="u-designation" placeholder="For example: Assistant Engineer" value={form.designation} onChange={(e) => setForm((f) => ({ ...f, designation: e.target.value }))} />
          </Field>
        </div>
      )}
      {mode === 'edit' && (
        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-slate-300 text-brand-600"
            checked={form.isActive}
            disabled={editUser?.id === me?.id}
            onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
          />
          Account is active (inactive accounts cannot log in)
        </label>
      )}
      {mode === 'edit' && editUser?.id === me?.id && (
        <p className="text-xs text-slate-500">You cannot change your own role or deactivate your own account.</p>
      )}
      <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
        <Button variant="secondary" onClick={() => (mode === 'create' ? setCreateOpen(false) : setEditUser(null))} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" loading={busy}>
          {mode === 'create' ? 'Create user' : 'Save changes'}
        </Button>
      </div>
    </form>
  );

  return (
    <div>
      <PageHeader
        title="User management"
        description="Citizens register themselves. Create officer and administrator accounts here, assign officers to departments, and deactivate accounts when needed."
        actions={
          <Button onClick={openCreate}>
            <UserPlus className="h-4 w-4" /> Create user
          </Button>
        }
      />

      <Card>
        <div className="grid gap-3 p-4 sm:grid-cols-[1fr_200px]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setQ(qInput.trim());
              setPage(1);
            }}
            className="flex gap-2"
          >
            <Input aria-label="Search users" placeholder="Search name or email…" value={qInput} onChange={(e) => setQInput(e.target.value)} />
            <Button type="submit" variant="secondary" aria-label="Search">
              <Search className="h-4 w-4" />
            </Button>
          </form>
          <Select
            aria-label="Filter by role"
            value={role}
            onChange={(e) => {
              setRole(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All roles</option>
            <option value="citizen">Citizens</option>
            <option value="officer">Officers</option>
            <option value="admin">Administrators</option>
          </Select>
        </div>
      </Card>

      <div className="mt-5">
        {loading ? (
          <PageLoader label="Loading users…" />
        ) : error ? (
          <ErrorState message={error} onRetry={reload} />
        ) : !data || data.items.length === 0 ? (
          <Card>
            <EmptyState icon={UsersIcon} title="No users found" description="Try a different search or role filter." />
          </Card>
        ) : (
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="jt-table min-w-[860px]">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Department</th>
                    <th>Status</th>
                    <th>Created</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((u: User) => {
                    const dept = deptOf(u);
                    return (
                      <tr key={u.id}>
                        <td>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-navy-900">{u.name}</span>
                            {u.id === me?.id && <Badge className="bg-slate-100 text-slate-600 ring-slate-200">You</Badge>}
                            {u.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo</Badge>}
                          </div>
                          <p className="text-xs text-slate-500">{u.email}{u.phone ? ` · ${u.phone}` : ''}</p>
                        </td>
                        <td>
                          <Badge className={ROLE_STYLE[u.role]}>{ROLE_LABEL[u.role]}</Badge>
                        </td>
                        <td className="text-sm text-slate-600">
                          {dept ? `${dept.name}` : u.role === 'officer' ? <span className="text-amber-700">Not assigned</span> : '—'}
                          {u.designation && <div className="text-xs text-slate-500">{u.designation}</div>}
                        </td>
                        <td>
                          {u.isActive ? (
                            <Badge className="bg-brand-50 text-brand-800 ring-brand-200">Active</Badge>
                          ) : (
                            <Badge className="bg-rose-50 text-rose-800 ring-rose-200">Inactive</Badge>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-xs text-slate-500">{formatDate(u.createdAt)}</td>
                        <td>
                          <div className="flex justify-end gap-1.5">
                            <Button variant="secondary" size="sm" onClick={() => openEdit(u)}>
                              <Pencil className="h-3.5 w-3.5" /> Edit
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setNewPassword('');
                                setFormError('');
                                setResetUser(u);
                              }}
                            >
                              <KeyRound className="h-3.5 w-3.5" /> Reset password
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />
          </Card>
        )}
      </div>

      <Modal open={createOpen} title="Create user" onClose={() => setCreateOpen(false)} size="lg">
        {formBody('create')}
      </Modal>
      <Modal open={Boolean(editUser)} title={`Edit user — ${editUser?.name || ''}`} onClose={() => setEditUser(null)} size="lg">
        {formBody('edit')}
      </Modal>
      <Modal
        open={Boolean(resetUser)}
        title={`Reset password — ${resetUser?.name || ''}`}
        onClose={() => setResetUser(null)}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setResetUser(null)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="reset-password-form" loading={busy}>
              Set new password
            </Button>
          </>
        }
      >
        <form id="reset-password-form" onSubmit={submitReset} className="space-y-3">
          {formError && <Alert tone="error">{formError}</Alert>}
          <Field label="New password" htmlFor="reset-pw" hint="At least 8 characters. Tell the user to change it after login." required>
            <Input id="reset-pw" type="text" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          </Field>
        </form>
      </Modal>
      <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-500">
        <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo</Badge> marks seeded accounts created for the hackathon demonstration.
        <X className="hidden h-3 w-3" />
      </div>
    </div>
  );
}
