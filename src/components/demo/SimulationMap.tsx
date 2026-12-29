"use client";

import { useEffect, useMemo, useState } from 'react';
import L from 'leaflet';
import { MapContainer, Marker, Popup, Polyline, TileLayer, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import { HospitalProfile } from '@/types/hospital';
import { Location } from '@/types/patient';
import { MAP_TILE_ATTRIBUTION, MAP_TILE_URL } from '@/lib/mapTiles';

const vehicleIcon = L.divIcon({
  className: 'cr-sim-vehicle',
  html: '<div style="width:32px;height:28px;border-radius:8px;background:#123B4A;border:2px solid white;box-shadow:0 2px 8px #123b4a66;color:white;display:grid;place-items:center"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v6M14 2v6M4 10h16v9H4zM8 19v2M16 19v2M4 14h16"/><path d="M12 12v4M10 14h4"/></svg></div>',
  iconSize: [32, 28], iconAnchor: [16, 14],
});

function hospitalIcon(color: string, selected: boolean) {
  const size = selected ? 30 : 25;
  return L.divIcon({
    className: 'cr-sim-hospital',
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid white;box-shadow:0 2px 7px #123b4a55;color:white;display:grid;place-items:center"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><path d="M12 3v18M3 12h18"/></svg></div>`,
    iconSize: [size, size], iconAnchor: [size / 2, size / 2],
  });
}

function MapEffects({ routeKey, coordinates }: { routeKey: string; coordinates: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    const resize = new ResizeObserver(() => map.invalidateSize({ pan: false, debounceMoveend: true }));
    resize.observe(map.getContainer());
    map.invalidateSize({ pan: false });
    return () => resize.disconnect();
  }, [map]);
  useEffect(() => {
    if (coordinates.length > 1) map.fitBounds(L.latLngBounds(coordinates), { padding: [34, 34], maxZoom: 13, animate: true });
  }, [map, routeKey, coordinates]);
  return null;
}

export interface SimulationMapProps {
  title: string;
  currentPosition: Location;
  initialRoute: [number, number][];
  revisedRoute?: [number, number][] | null;
  hospitals: HospitalProfile[];
  initialHospitalId: string;
  activeHospitalId: string;
  unavailableHospitalId?: string | null;
  routeKey: string;
  status: string;
  onReady: () => void;
}

export default function SimulationMap({ title, currentPosition, initialRoute, revisedRoute, hospitals, initialHospitalId, activeHospitalId, unavailableHospitalId, routeKey, status, onReady }: SimulationMapProps) {
  const [tileFailed, setTileFailed] = useState(false);
  const route = revisedRoute && revisedRoute.length > 1 ? revisedRoute : initialRoute;
  const routeBoundsKey = `${routeKey}-${route.length}`;
  const points = useMemo(() => (revisedRoute ? [...initialRoute, ...revisedRoute] : route)
    .map(point => [point[0], point[1]] as [number, number]), [initialRoute, revisedRoute, route]);

  return <div className="relative h-[300px] overflow-hidden rounded-xl border border-[var(--cr-border)] bg-[#edf1ef] sm:h-[360px] xl:h-[420px]">
    <MapContainer center={[currentPosition.lat, currentPosition.lng]} zoom={12} scrollWheelZoom className="h-full w-full" zoomControl>
      <MapEffects routeKey={routeBoundsKey} coordinates={points} />
      <ReadySignal onReady={onReady} />
      <TileLayer url={MAP_TILE_URL} attribution={MAP_TILE_ATTRIBUTION} eventHandlers={{ tileerror: () => setTileFailed(true), tileload: () => setTileFailed(false) }} />
      <Polyline positions={initialRoute} color={revisedRoute ? '#98A2A3' : '#A98245'} weight={revisedRoute ? 3 : 4} opacity={revisedRoute ? 0.72 : 0.92} dashArray={revisedRoute ? '8 8' : undefined} />
      {revisedRoute && <Polyline positions={revisedRoute} color="#6F9690" weight={5} opacity={0.95} />}
      {hospitals.map(hospital => {
        if (!hospital.coordinates) return null;
        const unavailable = hospital.id === unavailableHospitalId;
        const selected = hospital.id === activeHospitalId;
        const color = selected ? '#123B4A' : unavailable ? '#B85C55' : hospital.id === initialHospitalId ? '#A98245' : '#6F9690';
        return <Marker key={hospital.id} position={[hospital.coordinates.lat, hospital.coordinates.lng]} icon={hospitalIcon(color, selected)}>
          <Popup><div className="min-w-40"><strong>{hospital.name}</strong><div className="mt-1 text-xs">{unavailable ? 'Simulated ICU unavailable' : selected ? 'Current destination' : 'Potential alternative'}</div><div className="mt-1 text-[10px] text-gray-500">Seeded demo data · not live confirmed</div></div></Popup>
        </Marker>;
      })}
      <Marker position={[currentPosition.lat, currentPosition.lng]} icon={vehicleIcon} zIndexOffset={1000}>
        <Popup><strong>Simulated patient vehicle</strong></Popup>
      </Marker>
    </MapContainer>
    <div className="pointer-events-none absolute left-3 top-3 z-[900] rounded-lg border border-[var(--cr-border)] bg-white/95 px-3 py-2 text-xs font-semibold text-[var(--cr-deep-text)] shadow-sm">{title}</div>
    <div className="pointer-events-none absolute bottom-3 left-3 z-[900] max-w-[calc(100%-1.5rem)] rounded-lg border border-[var(--cr-border)] bg-white/95 px-3 py-2 text-[11px] font-medium text-[var(--cr-deep-text)] shadow-sm">{status}</div>
    {tileFailed && <div role="alert" className="absolute right-3 top-3 z-[1100] rounded-lg bg-white px-3 py-2 text-xs shadow-md">Map tile service is temporarily unavailable.</div>}
  </div>;
}

function ReadySignal({ onReady }: { onReady: () => void }) {
  const map = useMap();
  useEffect(() => { onReady(); }, [map, onReady]);
  return null;
}
