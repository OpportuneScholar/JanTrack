import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BadgeCheck, ClipboardList, Clock, MapPin } from 'lucide-react';
import { get } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatDateTime, timeAgo } from '../../lib/format';
import type { Complaint } from '../../lib/types';
import { ComplaintTimeline } from '../../components/ComplaintBits';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  PageLoader,
  PriorityBadge,
  StatusBadge,
} from '../../components/ui';

const ACTIVE_STATUSES = ['submitted', 'under_review', 'assigned', 'in_progress', 'marked_resolved', 'awaiting_verification', 'reopened', 'escalated'];

export default function AreaComplaints() {
  const { user } = useAuth();
  const [area, setArea] = useState('');
  const [items, setItems] = useState<Complaint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    get('/complaints/area')
      .then((d) => {
        setArea(d.area || '');
        setItems(d.items || []);
      })
      .catch((e: any) => setError(e.message || 'Could not load complaints for your area.'))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  if (loading) return <PageLoader label="Loading complaints in your area…" />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const active = items.filter((c) => ACTIVE_STATUSES.includes(c.status)).length;
  const verified = items.filter((c) => c.status === 'citizen_verified').length;
  const missingArea = !area && !user?.address?.area;

  return (
    <div>
      <PageHeader
        eyebrow="My area"
        title={area ? `Complaints in ${area}` : 'Complaints in your area'}
        description="Every complaint registered in your area, with its full progress trace. Your area is the locality you selected at registration. You can change it in Settings."
      />

      {missingArea ? (
        <Card>
          <EmptyState
            icon={MapPin}
            title="No area is set on your account"
            description="Add your area in Settings to see all complaints registered in your locality."
            action={
              <Link to="/app/settings">
                <Button>Open Settings</Button>
              </Link>
            }
          />
        </Card>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-2 text-sm text-slate-600">
            <Badge className="bg-slate-100 text-slate-700 ring-slate-200">{items.length} total</Badge>
            <Badge className="bg-sky-50 text-sky-800 ring-sky-200">{active} active</Badge>
            <Badge className="bg-brand-50 text-brand-800 ring-brand-200">{verified} citizen verified</Badge>
          </div>

          {items.length === 0 ? (
            <Card>
              <EmptyState
                icon={ClipboardList}
                title="No complaints in this area yet"
                description="When a citizen reports a problem in your area, it will appear here with its full trace."
                action={
                  <Link to="/app/citizen/submit">
                    <Button>Report a problem</Button>
                  </Link>
                }
              />
            </Card>
          ) : (
            <div className="space-y-4">
              {items.map((c, index) => {
                const latest = c.timeline[c.timeline.length - 1];
                return (
                  <Card key={c.id} className="overflow-hidden">
                    <div className="flex flex-col gap-4 p-5 sm:flex-row">
                      {c.images?.length > 0 ? (
                        <img src={c.images[0].url} alt="" className="h-28 w-full shrink-0 rounded-lg object-cover sm:w-40" />
                      ) : (
                        <span className="flex h-28 w-full shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400 sm:w-40">
                          <ClipboardList className="h-6 w-6" />
                        </span>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[11px] font-semibold text-brand-700">{c.complaintId}</span>
                          <StatusBadge status={c.status} />
                          <PriorityBadge priority={c.priority} />
                          {c.isDemo && <Badge className="bg-amber-50 text-amber-800 ring-amber-200">Demo record</Badge>}
                        </div>
                        <h3 className="mt-1.5 text-base font-semibold text-navy-900">{c.title}</h3>
                        <p className="mt-1 line-clamp-2 text-sm text-slate-600">{c.description}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" /> {c.location?.address || c.location?.area || 'Location on record'}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3.5 w-3.5" /> Reported {timeAgo(c.createdAt)}
                          </span>
                          {c.department?.name && <span>{c.department.name}</span>}
                          {c.status === 'citizen_verified' && (
                            <span className="inline-flex items-center gap-1 text-brand-700">
                              <BadgeCheck className="h-3.5 w-3.5" /> Verified {c.verifiedAt ? formatDateTime(c.verifiedAt) : ''}
                            </span>
                          )}
                        </div>
                        <div className="mt-3 flex flex-wrap items-center gap-3">
                          <Link to={`/app/complaints/${c.id}`}>
                            <Button size="sm">
                              Open complaint <ArrowRight className="h-3.5 w-3.5" />
                            </Button>
                          </Link>
                          {latest && (
                            <span className="text-xs text-slate-500">
                              Latest update: {timeAgo(latest.createdAt)}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <details className="border-t border-slate-100 bg-slate-50/60" open={index === 0}>
                      <summary className="cursor-pointer px-5 py-3 text-sm font-medium text-navy-900">
                        Trace — {c.timeline.length} update{c.timeline.length === 1 ? '' : 's'} (status, time and note)
                      </summary>
                      <div className="px-5 pb-5 pt-3">
                        <ComplaintTimeline events={c.timeline} />
                      </div>
                    </details>
                  </Card>
                );
              })}
            </div>
          )}

          <Alert tone="info" className="mt-5">
            Citizen identities are hidden in this area list. Open a complaint to see its full details and history.
          </Alert>
        </>
      )}
    </div>
  );
}
