import { useEffect, useState } from 'react';
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export const DEFAULT_CENTER: [number, number] = [22.9734, 78.6569];

export interface MapMarker {
  id: string;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  color?: string;
  href?: string;
}

export function statusColor(status?: string): string {
  switch (status) {
    case 'citizen_verified':
      return '#0f766e';
    case 'awaiting_verification':
      return '#7c3aed';
    case 'reopened':
      return '#ea580c';
    case 'escalated':
      return '#e11d48';
    case 'in_progress':
      return '#4f46e5';
    case 'assigned':
      return '#0284c7';
    case 'under_review':
      return '#d97706';
    case 'marked_resolved':
      return '#0d9488';
    default:
      return '#475569';
  }
}

function pinIcon(color: string, label = '', size = 30) {
  return L.divIcon({
    className: '',
    html: `<div class="jt-marker-pin" style="background:${color};width:${size}px;height:${size}px">${label}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

function ClickPicker({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click(e) {
      onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

function InvalidateSize() {
  const map = useMap();
  useEffect(() => {
    const invalidate = () => {
      try {
        map.invalidateSize();
      } catch {
        // Ignore if the map is not ready yet.
      }
    };
    const timer = window.setTimeout(invalidate, 100);
    const onResize = () => invalidate();
    window.addEventListener('resize', onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, [map]);
  return null;
}

function Recenter({ center, zoom }: { center: [number, number]; zoom?: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView(center, zoom ?? map.getZoom(), { animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center[0], center[1], zoom]);
  return null;
}

export default function MapView({
  markers = [],
  center = DEFAULT_CENTER,
  zoom = 12,
  height = '420px',
  onPick,
  picked,
  radiusKm,
  pickLabel,
  recenter = false,
  className,
}: {
  markers?: MapMarker[];
  center?: [number, number];
  zoom?: number;
  height?: string;
  onPick?: (lat: number, lng: number) => void;
  picked?: { lat: number; lng: number } | null;
  radiusKm?: number;
  pickLabel?: string;
  recenter?: boolean;
  className?: string;
}) {
  const [tilesFailed, setTilesFailed] = useState(false);
  useEffect(() => {
    setTilesFailed(false);
  }, [center[0], center[1], zoom]);

  const focus =
    picked ||
    (markers.length ? { lat: markers[0].lat, lng: markers[0].lng } : null) ||
    { lat: center[0], lng: center[1] };


  return (
    <div
      className={className}
      style={{ height, borderRadius: '0.75rem', overflow: 'hidden', position: 'relative' }}
    >
      <MapContainer
        center={center}
        zoom={zoom}
        style={{ height: '100%', width: '100%' }}
        scrollWheelZoom={true}
        attributionControl={true}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a> &middot; <a href="https://www.openstreetmap.org/fixthemap">Report a map issue</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{
            tileerror: () => setTilesFailed(true),
          }}
        />
        {tilesFailed && (
          <div className="pointer-events-none absolute left-3 right-3 top-3 z-[1000] rounded-lg border border-amber-200 bg-white/95 px-3 py-2 text-xs text-amber-900 shadow-sm">
            Map background is temporarily unavailable. You can still use GPS or click this map to select the exact point.
            {picked && <span className="ml-1 font-mono">{picked.lat.toFixed(5)}, {picked.lng.toFixed(5)}</span>}
          </div>
        )}
        <InvalidateSize />
        {recenter && <Recenter center={center} zoom={zoom} />}
        {onPick && <ClickPicker onPick={onPick} />}

        {radiusKm && picked && (
          <Circle
            center={[picked.lat, picked.lng]}
            radius={radiusKm * 1000}
            pathOptions={{ color: '#0f766e', fillColor: '#14b8a6', fillOpacity: 0.08, weight: 1.5 }}
          />
        )}

        {markers.map((m) => (
          <Marker key={m.id} position={[m.lat, m.lng]} icon={pinIcon(m.color || statusColor(), '', 26)}>
            <Popup>
              <div style={{ minWidth: 180, maxWidth: 240 }}>
                <strong>{m.title}</strong>
                {m.subtitle && <div style={{ color: '#475569', marginTop: 2 }}>{m.subtitle}</div>}
                {m.href && (
                  <div style={{ marginTop: 6 }}>
                    <a href={m.href} style={{ color: '#0f766e', fontWeight: 600 }}>
                      Open complaint
                    </a>
                  </div>
                )}
              </div>
            </Popup>
          </Marker>
        ))}

        {picked && (
          <Marker position={[picked.lat, picked.lng]} icon={pinIcon('#0f766e', pickLabel || '!', 32)}>
            <Popup>
              <div>
                <strong>Selected location</strong>
                <div style={{ color: '#475569', marginTop: 2 }}>
                  {picked.lat.toFixed(5)}, {picked.lng.toFixed(5)}
                </div>
              </div>
            </Popup>
          </Marker>
        )}
      </MapContainer>

    </div>
  );
}
