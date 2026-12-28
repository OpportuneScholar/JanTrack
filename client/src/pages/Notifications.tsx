import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BadgeCheck, Bell, BellRing, CheckCheck, FileWarning, ShieldAlert } from 'lucide-react';
import { buildQuery, get, post } from '../lib/api';
import { timeAgo } from '../lib/format';
import type { NotificationItem } from '../lib/types';
import { useToast } from '../lib/toast';
import { Button, Card, EmptyState, ErrorState, PageHeader, PageLoader, Pagination } from '../components/ui';

function iconFor(type: string) {
  if (type.includes('verification') || type.includes('verified')) return BadgeCheck;
  if (type.includes('suspicious')) return FileWarning;
  if (type.includes('escalation')) return ShieldAlert;
  return Bell;
}

export default function Notifications() {
  const toast = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [markingAll, setMarkingAll] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const d = await get(`/notifications${buildQuery({ unreadOnly: tab === 'unread', page, limit: 12 })}`);
      setData(d);
    } catch (err: any) {
      setError(err?.message || 'Could not load notifications.');
    } finally {
      setLoading(false);
    }
  }, [tab, page]);

  useEffect(() => {
    load();
  }, [load]);

  const openNotification = async (n: NotificationItem) => {
    if (!n.read) {
      try {
        await post(`/notifications/${n.id}/read`);
      } catch {
        // The notification still opens even if marking it read failed.
      }
    }
    if (n.link) navigate(n.link);
    else load();
  };

  const markAll = async () => {
    setMarkingAll(true);
    try {
      await post('/notifications/read-all');
      toast.success('All notifications marked as read.');
      await load();
    } catch (err: any) {
      toast.error(err?.message || 'Could not mark notifications as read.');
    } finally {
      setMarkingAll(false);
    }
  };

  const items: NotificationItem[] = data?.items || [];

  return (
    <div className="jt-page-enter mx-auto w-full max-w-4xl">
      <PageHeader
        eyebrow="Notifications"
        title="Your notifications"
        description="Updates about complaints, assignments, verification requests, escalations and review flags."
        actions={
          <Button variant="secondary" onClick={markAll} loading={markingAll} disabled={!data?.unreadCount}>
            <CheckCheck className="h-4 w-4" /> Mark all as read
          </Button>
        }
      />

      <div className="mb-5 inline-flex items-center gap-1 rounded-xl border border-slate-200/90 bg-white p-1 shadow-sm" role="tablist" aria-label="Notification filter">
        <button role="tab" aria-selected={tab === 'all'} onClick={() => { setTab('all'); setPage(1); }} className={tab === 'all' ? 'rounded-lg bg-brand-700 px-4 py-2 text-[13px] font-semibold text-white shadow-sm' : 'rounded-lg px-4 py-2 text-[13px] font-semibold text-slate-600 hover:bg-slate-50'}>
          All
        </button>
        <button role="tab" aria-selected={tab === 'unread'} onClick={() => { setTab('unread'); setPage(1); }} className={tab === 'unread' ? 'inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-[13px] font-semibold text-white shadow-sm' : 'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-[13px] font-semibold text-slate-600 hover:bg-slate-50'}>
          Unread {data && <span className={tab === 'unread' ? 'min-w-5 rounded-full bg-white/20 px-1.5 py-0.5 text-[11px] text-white' : 'min-w-5 rounded-full bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600'}>{data.unreadCount}</span>}
        </button>
      </div>
      {loading ? (
        <PageLoader label="Loading notifications…" />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={tab === 'unread' ? CheckCheck : BellRing}
            title={tab === 'unread' ? 'You are all caught up' : 'No notifications yet'}
            description={
              tab === 'unread'
                ? 'You have read every notification.'
                : 'You will get notifications when a complaint is submitted, assigned, updated, submitted for verification or reopened.'
            }
          />
        </Card>
      ) : (
        <>
          <Card className="overflow-hidden">
            <ul className="divide-y divide-slate-100">
              {items.map((n) => {
                const Icon = iconFor(n.type);
                return (
                  <li key={n.id}>
                    <button
                      onClick={() => openNotification(n)}
                      className={n.read ? "group flex w-full items-start gap-4 bg-white px-4 py-5 text-left transition-colors duration-150 hover:bg-slate-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 sm:px-6" : "group flex w-full items-start gap-4 bg-brand-50/45 px-4 py-5 text-left transition-colors duration-150 hover:bg-brand-50/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-600 sm:px-6"}
                    >
                      <span className={n.read ? "mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-200" : "mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-100 text-brand-800 ring-1 ring-inset ring-brand-200/70"}>
                        <Icon className="h-[18px] w-[18px]" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className={n.read ? "text-[13px] font-medium leading-5 text-navy-800 sm:text-sm" : "text-[13px] font-semibold leading-5 text-navy-950 sm:text-sm"}>{n.title}</span>
                          {!n.read && <span className="h-2 w-2 shrink-0 rounded-full bg-brand-600" aria-label="Unread" />}
                        </span>
                        <span className="mt-1 block text-[13px] leading-relaxed text-slate-600 sm:text-sm">{n.message}</span>
                        <span className="mt-2 block text-[11px] font-medium tracking-wide text-slate-400">{timeAgo(n.createdAt)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <Pagination page={data.page} pages={data.pages} total={data.total} onChange={setPage} />
          </Card>
        </>
      )}
    </div>
  );
}
