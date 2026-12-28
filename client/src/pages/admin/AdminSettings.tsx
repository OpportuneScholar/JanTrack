import { FormEvent, useCallback, useEffect, useState } from 'react';
import { Bot, Database, HardDrive, History, Save, Settings as SettingsIcon, ShieldCheck } from 'lucide-react';
import { buildQuery, get, patch } from '../../lib/api';
import { useToast } from '../../lib/toast';
import { formatDateTime } from '../../lib/format';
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
  Pagination,
} from '../../components/ui';

interface SettingsForm {
  verificationQuorum: string;
  suspiciousFastResolveHours: string;
  suspiciousRepeatThreshold: string;
  suspiciousReopenThreshold: string;
  publicExplorerEnabled: boolean;
}

export default function AdminSettings() {
  const toast = useToast();
  const [systemData, setSystemData] = useState<any>(null);
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [auditPage, setAuditPage] = useState(1);
  const [audit, setAudit] = useState<any>(null);
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState('');
  const [auditKey, setAuditKey] = useState(0);
  const reloadAudit = useCallback(() => setAuditKey((k) => k + 1), []);

  useEffect(() => {
    setLoading(true);
    setError('');
    get('/admin/settings')
      .then((d) => {
        setSystemData(d);
        const s = d.settings;
        setForm({
          verificationQuorum: String(s.verificationQuorum),
          suspiciousFastResolveHours: String(s.suspiciousFastResolveHours),
          suspiciousRepeatThreshold: String(s.suspiciousRepeatThreshold),
          suspiciousReopenThreshold: String(s.suspiciousReopenThreshold),
          publicExplorerEnabled: Boolean(s.publicExplorerEnabled),
        });
      })
      .catch((e: any) => setError(e.message || 'Could not load settings.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    let alive = true;
    setAuditLoading(true);
    setAuditError('');
    get(`/admin/audit${buildQuery({ page: auditPage, limit: 12 })}`)
      .then((d) => alive && setAudit(d))
      .catch((e: any) => alive && setAuditError(e.message || 'Could not load the audit log.'))
      .finally(() => alive && setAuditLoading(false));
    return () => {
      alive = false;
    };
  }, [auditPage, auditKey]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setFormError('');
    setFieldErrors({});
    const payload = {
      verificationQuorum: Number(form.verificationQuorum),
      suspiciousFastResolveHours: Number(form.suspiciousFastResolveHours),
      suspiciousRepeatThreshold: Number(form.suspiciousRepeatThreshold),
      suspiciousReopenThreshold: Number(form.suspiciousReopenThreshold),
      publicExplorerEnabled: form.publicExplorerEnabled,
    };
    if (!Number.isInteger(payload.verificationQuorum) || payload.verificationQuorum < 1 || payload.verificationQuorum > 10) {
      setFormError('Citizen verification quorum must be a whole number between 1 and 10.');
      return;
    }
    if (!Number.isFinite(payload.suspiciousFastResolveHours) || payload.suspiciousFastResolveHours < 0.25 || payload.suspiciousFastResolveHours > 720) {
      setFormError('Fast-resolution threshold must be between 0.25 and 720 hours.');
      return;
    }
    setSaving(true);
    try {
      const data = await patch('/admin/settings', payload);
      toast.success(data.message || 'Settings saved.');
      setSystemData((prev: any) => ({ ...prev, settings: data.settings }));
      reloadAudit();
    } catch (err: any) {
      setFormError(err?.message || 'Could not save settings.');
      if (err?.fields) setFieldErrors(err.fields);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <PageLoader label="Loading settings…" />;
  if (error) return <ErrorState message={error} />;
  if (!form) return null;

  const sys = systemData.system;

  return (
    <div>
      <PageHeader
        eyebrow="Platform configuration"
        title="System settings"
        description="Configure the verification quorum, suspicious closure rules and the public explorer. View integration status and the audit log."
      />

      <div className="grid min-w-0 gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="min-w-0 space-y-6">
          <Card className="min-w-0 overflow-hidden">
            <CardHeader title="Verification and accountability rules" description="Applies to new actions across the platform" icon={SettingsIcon} />
            <form onSubmit={save} className="space-y-4 p-5" noValidate>
              {formError && <Alert tone="error">{formError}</Alert>}
              <Field
                label="Citizen verification quorum"
                htmlFor="set-quorum"
                error={fieldErrors.verificationQuorum}
                hint="Number of verifications needed before a complaint becomes Citizen Verified. Only the complainant from the same area can verify. Default: 1."
              >
                <Input id="set-quorum" type="number" min={1} max={10} value={form.verificationQuorum} onChange={(e) => setForm({ ...form, verificationQuorum: e.target.value })} className="!w-32" />
              </Field>
              <Field
                label="Fast-resolution review threshold (hours)"
                htmlFor="set-fast"
                error={fieldErrors.suspiciousFastResolveHours}
                hint="If work is marked complete sooner than this after the complaint was created, a closure review flag is created. Default: 6 hours."
              >
                <Input id="set-fast" type="number" min={0.25} max={720} step={0.25} value={form.suspiciousFastResolveHours} onChange={(e) => setForm({ ...form, suspiciousFastResolveHours: e.target.value })} className="!w-32" />
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Reopen threshold (per closure)"
                  htmlFor="set-reopen"
                  error={fieldErrors.suspiciousReopenThreshold}
                  hint="Flag a closure when the complaint was reopened at least this many times before. Default: 2."
                >
                  <Input id="set-reopen" type="number" min={1} max={20} value={form.suspiciousReopenThreshold} onChange={(e) => setForm({ ...form, suspiciousReopenThreshold: e.target.value })} className="!w-32" />
                </Field>
                <Field
                  label="Repeat flags per officer (30 days)"
                  htmlFor="set-repeat"
                  error={fieldErrors.suspiciousRepeatThreshold}
                  hint="Flag a closure when the officer already has at least this many flags in 30 days. Default: 3."
                >
                  <Input id="set-repeat" type="number" min={1} max={50} value={form.suspiciousRepeatThreshold} onChange={(e) => setForm({ ...form, suspiciousRepeatThreshold: e.target.value })} className="!w-32" />
                </Field>
              </div>
              <label className="flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-600/30"
                  checked={form.publicExplorerEnabled}
                  onChange={(e) => setForm({ ...form, publicExplorerEnabled: e.target.checked })}
                />
                <span>
                  <span className="block text-sm font-medium text-navy-900">Public complaint explorer is enabled</span>
                  <span className="block text-xs leading-relaxed text-slate-600">
                    When this is off, the public explorer and public complaint pages return an access message. The
                    landing page statistics stay available.
                  </span>
                </span>
              </label>
              <div className="flex justify-end">
                <Button type="submit" loading={saving}>
                  <Save className="h-4 w-4" /> Save settings
                </Button>
              </div>
              <p className="text-xs leading-relaxed text-slate-500">
                Detailed rules (always applied, in addition to the thresholds above): no after-repair photograph,
                resolution note missing or under 10 characters. Flags are created once per complaint per verification
                round and are indicators for human review only.
              </p>
            </form>
          </Card>

          <Card className="min-w-0 overflow-hidden">
            <CardHeader title="Integration status" description="What is configured in this environment" icon={ShieldCheck} />
            <div className="space-y-3 p-5 text-sm">
              <div className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <Bot className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
                  <div>
                    <p className="font-medium text-navy-900">AI complaint analysis</p>
                    <p className="text-xs text-slate-600">{sys.aiProvider}</p>
                    <p className="mt-1 text-xs text-slate-500">Set GEMINI_API_KEY in server/.env to enable Google Gemini multimodal analysis.</p>
                  </div>
                </div>
                <Badge className={sys.aiConfigured ? 'bg-brand-50 text-brand-800 ring-brand-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}>
                  {sys.aiConfigured ? 'Gemini active' : 'Fallback active'}
                </Badge>
              </div>
              <div className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <HardDrive className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
                  <div>
                    <p className="font-medium text-navy-900">Image storage</p>
                    <p className="text-xs text-slate-600">
                      {sys.storage === 'cloudinary' ? 'Cloudinary (configured)' : 'Local disk storage (server/uploads) — demo storage'}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET to use Cloudinary.</p>
                  </div>
                </div>
                <Badge className={sys.storage === 'cloudinary' ? 'bg-brand-50 text-brand-800 ring-brand-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}>
                  {sys.storage === 'cloudinary' ? 'Cloudinary' : 'Local demo storage'}
                </Badge>
              </div>
              <div className="flex items-start justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-brand-700" />
                  <div>
                    <p className="font-medium text-navy-900">Database</p>
                    <p className="text-xs text-slate-600">{sys.database}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      Set MONGODB_URI to connect MongoDB Atlas. {sys.database.includes('In-memory') ? 'Data in the in-memory database is lost when the server stops.' : 'Data is stored in MongoDB.'}
                    </p>
                  </div>
                </div>
                <Badge className={sys.database === 'MongoDB' ? 'bg-brand-50 text-brand-800 ring-brand-200' : 'bg-amber-50 text-amber-800 ring-amber-200'}>
                  {sys.database === 'MongoDB' ? 'MongoDB' : 'Dev fallback'}
                </Badge>
              </div>
              <p className="text-xs text-slate-500">
                Environment: {sys.nodeEnv} · Maximum image size: {sys.maxUploadMb} MB · Max 4 images per upload.
              </p>
            </div>
          </Card>
        </div>

        <Card className="h-fit min-w-0 overflow-hidden">
          <CardHeader title="Audit log" description="Recent system and administrator activity" icon={History} />
          {auditLoading ? (
            <PageLoader label="Loading audit log…" />
          ) : auditError ? (
            <div className="p-4">
              <ErrorState message={auditError} onRetry={reloadAudit} />
            </div>
          ) : !audit || audit.items.length === 0 ? (
            <EmptyState icon={History} title="No audit records yet" />
          ) : (
            <>
              <ul className="divide-y divide-slate-100">
                {audit.items.map((a: any) => (
                  <li key={a.id} className="px-5 py-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-navy-900">{a.action}</span>
                      <span className="text-xs text-slate-400">{formatDateTime(a.createdAt)}</span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {a.actorName} ({a.actorRole}) · {a.entityType}
                      {a.entityId ? ` ${a.entityId.slice(0, 12)}` : ''}
                    </p>
                    {a.details && (
                      <p className="mt-1 break-words rounded bg-slate-50 px-2 py-1 font-mono text-[11px] text-slate-600">
                        {JSON.stringify(a.details).slice(0, 220)}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
              <Pagination page={audit.page} pages={audit.pages} total={audit.total} onChange={setAuditPage} />
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
