import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Crosshair, ExternalLink, MapPin } from 'lucide-react';
import { buildQuery, get } from '../../lib/api';
import { deadlineInfo, timeAgo } from '../../lib/format';
import type { Complaint } from '../../lib/types';
import MapView, { DEFAULT_CENTER, statusColor, type MapMarker } from '../../components/MapView';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  ErrorState,
  PageHeader,
  PageLoader,
  PriorityBadge,
  Select,
  StatusBadge,
} from '../../components/ui';

export default function NearbyMap() {
  const [center, setCenter] = useState<[number, number]>(DEFAULT_CENTER);
  const [usingGps, setUsingGps] = useState(false);
  const [radius, setRadius] = useState(5);
  const [items, setItems] = useState<Complaint[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [geoError, setGeoError] = useState('');
  const [locating, setLocating] = useState(false);

  const load = useCallback(
    (lat: number, lng: number, km: number) => {
      setLoading(true);
      setError('');
      get(`/public/complaints${buildQuery({ lat, lng, radiusKm: km, limit: 50 })}`)
        .then((d) => {
          setItems(d.items || []);
          setTotal(d.total || 0);
        })
        .catch((e: any) => setError(e.message || 'Could not load nearby complaints.'))
        .finally(() => setLoading(false));
    },
    []
  );

  useEffect(() => {
    load(center[0], center[1], radius);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center[0], center[1], radius]);

  const locate = () => {
    setGeoError('');
    if (!('geolocation' in navigator)) {
      setGeoError('This browser does not support location detection. Move the map or use the public explorer instead.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        setUsingGps(true);
        setCenter([pos.coords.latitude, pos.coords.longitude]);
      },
      (err) => {
        setLocating(false);
        setGeoError(
          err.code === err.PERMISSION_DENIED
            ? 'Location permission was blocked. Allow location access in your browser, or browse around the default map centre.'
            : 'Your location could not be detected. Check that location services are on, or browse the default area.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  const markers: MapMarker[] = useMemo(
    () =>
      items
        .filter((c) => Number.isFinite(c.location?.lat) && Number.isFinite(c.location?.lng))
        .map((c) => ({
          id: c.id,
          lat: c.location.lat,
          lng: c.location.lng,
          title: `${c.complaintId} · ${c.title}`,
          subtitle: `${c.status.replace(/_/g, ' ')} · ${c.location.area || c.location.district || ''}`,
          color: statusColor(c.status),
          href: `/explore/${c.id}`,
        })),
    [items]
  );

  return (
    <div>
      <PageHeader
        eyebrow="Nearby complaints"
        title="Public complaints around a location"
        description="See public complaints on the map. Use your location or browse around the default map centre. Complaint locations come from citizen reports, not from this page."
      />

      <Card className="mb-5 p-4">
        <div className="flex flex-wrap items-end gap-3">
          <Button variant="secondary" onClick={locate} loading={locating}>
            <Crosshair className="h-4 w-4" /> Use my location
          </Button>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            Radius
            <Select aria-label="Search radius" className="!w-auto" value={String(radius)} onChange={(e) => setRadius(Number(e.target.value))}>
              {[1, 2, 5, 10, 25].map((km) => (
                <option key={km} value={km}>
                  {km} km
                </option>
              ))}
            </Select>
          </label>
          <span className="text-xs text-slate-500">
            Map centre: {center[0].toFixed(4)}, {center[1].toFixed(4)} {usingGps ? '(your location)' : '(default demo city centre)'}
          </span>
        </div>
        {geoError && (
          <Alert tone="warning" className="mt-3">
            {geoError}
          </Alert>
        )}
        {!usingGps && !geoError && (
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            The map starts at Bengaluru city centre because JanTrack does not assume your location. Select "Use my
            location" to see complaints around you. Your coordinates are used only for this search and are not saved.
            The public explorer also shows every complaint.
          </p>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <Card className="overflow-hidden p-2">
          <MapView
            height="560px"
            center={center}
            zoom={usingGps ? 14 : 12}
            recenter
            picked={usingGps ? { lat: center[0], lng: center[1] } : null}
            pickLabel="You"
            radiusKm={usingGps ? radius : undefined}
            markers={markers}
          />
        </Card>

        <div>
          <Card>
            <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
              <h2 className="text-sm font-semibold text-navy-900">
                {loading ? 'Loading…' : `${total} complaint${total === 1 ? '' : 's'} within ${radius} km`}
              </h2>
              <Link to="/explore" className="text-xs font-medium text-brand-700 hover:underline">
                Open explorer
              </Link>
            </div>
            {loading ? (
              <PageLoader label="Searching complaints nearby…" />
            ) : error ? (
              <div className="p-4">
                <ErrorState message={error} onRetry={() => load(center[0], center[1], radius)} />
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                icon={MapPin}
                title="No public complaints in this area"
                description="Try a larger radius, use your current location, or browse the full public explorer."
              />
            ) : (
              <ul className="max-h-[520px] divide-y divide-slate-100 overflow-y-auto">
                {items.map((c) => {
                  const dl = deadlineInfo(c.slaDueAt, c.status);
                  return (
                    <li key={c.id} className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[11px] font-semibold text-brand-700">{c.complaintId}</span>
                        <StatusBadge status={c.status} />
                        <PriorityBadge priority={c.priority} />
                      </div>
                      <p className="mt-1 text-sm font-semibold text-navy-900">{c.title}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {c.category?.name} · {c.location?.area || c.location?.district} · {timeAgo(c.createdAt)}
                        {dl.tone === 'overdue' && <span className="font-medium text-rose-700"> · {dl.text}</span>}
                      </p>
                      <Link to={`/explore/${c.id}`} className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline">
                        View public record <ExternalLink className="h-3 w-3" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            Markers are coloured by status: slate = in review, blue = assigned, indigo = in progress, teal = marked
            resolved or verified, violet = awaiting citizen verification, orange = reopened, red = escalated.
          </p>
        </div>
      </div>
    </div>
  );
}
