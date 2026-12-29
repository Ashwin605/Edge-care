"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents, Circle } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { HospitalProfile } from '../../types/hospital';
import { Location } from '../../types/patient';
import { HospitalCandidateState } from '../../types/intelligence';
import HospitalPreview from './HospitalPreview';
import { MAP_TILE_ATTRIBUTION, MAP_TILE_URL } from '../../lib/mapTiles';

const COLORS = {
  teal: '#6F9690',
  amber: '#A98245',
  red: '#B85C55',
  grey: '#68757A',
  navy: '#123B4A',
};

const makePin = (color: string, selected = false, label?: string) => {
  const size = selected ? 36 : label ? 34 : 28;
  const html = label
    ? `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid white;box-shadow:0 2px 8px #123b4a55;color:white;display:grid;place-items:center;font:600 12px system-ui">${label}</div>`
    : `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid white;box-shadow:0 2px 8px #123b4a55;display:grid;place-items:center;color:white"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2v20M2 12h20"/></svg></div>`;
  return L.divIcon({ html, className: 'cr-map-marker', iconSize: [size, size], iconAnchor: [size / 2, size / 2], popupAnchor: [0, -size / 2] });
};

const patientIcon = L.divIcon({
  html: '<div style="width:18px;height:18px;border-radius:50%;background:#6F9690;border:3px solid white;box-shadow:0 1px 6px #123b4a88"></div>',
  className: 'cr-patient-marker', iconSize: [18, 18], iconAnchor: [9, 9],
});

function statusColor(hospital: HospitalProfile, state?: HospitalCandidateState) {
  if (state === 'INELIGIBLE' || state === 'UNAVAILABLE' || hospital.networkStatus === 'MAINTENANCE') return COLORS.red;
  if (state === 'AT_RISK' || hospital.networkStatus === 'DEGRADED') return COLORS.amber;
  if (state === 'STALE_DATA' || hospital.dataConfidence === 'LOW') return COLORS.grey;
  return COLORS.teal;
}

function MapViewport({ hospitals, selected, userLocation }: {
  hospitals: HospitalProfile[]; selected: HospitalProfile | undefined; userLocation: Location | null;
}) {
  const map = useMap();
  const lastSelection = useRef<string | null>(null);
  const points = useMemo(() => hospitals.flatMap(h => h.coordinates ? [[h.coordinates.lat, h.coordinates.lng] as [number, number]] : []), [hospitals]);

  useEffect(() => {
    if (selected?.coordinates) {
      const key = selected.id;
      if (key !== lastSelection.current) {
        map.flyTo([selected.coordinates.lat, selected.coordinates.lng], Math.max(map.getZoom(), 14), { duration: 0.35 });
        lastSelection.current = key;
      }
      return;
    }
    lastSelection.current = null;
    const bounds = L.latLngBounds(points);
    if (userLocation) bounds.extend([userLocation.lat, userLocation.lng]);
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13 });
    else if (userLocation) map.setView([userLocation.lat, userLocation.lng], 12);
  }, [map, points, selected, userLocation]);

  useEffect(() => {
    const container = map.getContainer();
    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false, debounceMoveend: true }));
    observer.observe(container);
    map.invalidateSize({ pan: false });
    return () => observer.disconnect();
  }, [map]);
  return null;
}

function HospitalMarkers({ hospitals, selectedHospitalId, onSelectHospital, intelligenceStates }: {
  hospitals: HospitalProfile[]; selectedHospitalId: string | null; onSelectHospital: (id: string) => void;
  intelligenceStates?: Record<string, HospitalCandidateState>;
}) {
  const map = useMap();
  const [zoom, setZoom] = useState(map.getZoom());
  useMapEvents({ zoomend: () => setZoom(map.getZoom()) });
  const groups = useMemo(() => {
    const byCell = new Map<string, HospitalProfile[]>();
    for (const hospital of hospitals) {
      if (!hospital.coordinates) continue;
      const projected = map.project([hospital.coordinates.lat, hospital.coordinates.lng], zoom);
      const key = zoom >= 14 ? hospital.id : `${Math.floor(projected.x / 42)}:${Math.floor(projected.y / 42)}`;
      byCell.set(key, [...(byCell.get(key) || []), hospital]);
    }
    return [...byCell.values()];
  }, [hospitals, map, zoom]);

  return <>{groups.map(group => {
    if (group.length === 1) {
      const hospital = group[0];
      const isSelected = selectedHospitalId === hospital.id;
      const color = isSelected ? COLORS.navy : statusColor(hospital, intelligenceStates?.[hospital.id]);
      return <Marker key={hospital.id} position={[hospital.coordinates!.lat, hospital.coordinates!.lng]} icon={makePin(color, isSelected)} eventHandlers={{ click: () => onSelectHospital(hospital.id) }}>
        <Popup><HospitalPreview hospital={hospital} /></Popup>
      </Marker>;
    }
    const bounds = L.latLngBounds(group.map(h => [h.coordinates!.lat, h.coordinates!.lng]));
    const center = bounds.getCenter();
    const clusterIcon = makePin(COLORS.navy, false, String(group.length));
    return <Marker key={`cluster-${group.map(h => h.id).join('-')}`} position={center} icon={clusterIcon} eventHandlers={{ click: () => map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 }) }}>
      <Popup><div className="min-w-40"><strong>{group.length} nearby hospitals</strong><ul className="mt-2 space-y-1">{group.map(h => <li key={h.id}><button type="button" className="text-left text-sm text-[var(--cr-primary)] underline" onClick={() => onSelectHospital(h.id)}>{h.name}</button></li>)}</ul></div></Popup>
    </Marker>;
  })}</>;
}

interface HospitalMapProps {
  userLocation: Location | null;
  hospitals: HospitalProfile[];
  selectedHospitalId: string | null;
  onSelectHospital: (id: string) => void;
  radiusKm?: number;
  intelligenceStates?: Record<string, HospitalCandidateState>;
}

export default function HospitalMap({ userLocation, hospitals, selectedHospitalId, onSelectHospital, radiusKm, intelligenceStates }: HospitalMapProps) {
  const [tileAttempt, setTileAttempt] = useState(0);
  const [tilesFailed, setTilesFailed] = useState(false);
  const selected = hospitals.find(h => h.id === selectedHospitalId);
  const center: [number, number] = selected?.coordinates
    ? [selected.coordinates.lat, selected.coordinates.lng]
    : userLocation ? [userLocation.lat, userLocation.lng] : [13.62, 79.42];
  const retryTiles = useCallback(() => { setTilesFailed(false); setTileAttempt(n => n + 1); }, []);

  return <div className="w-full h-full relative bg-[var(--cr-background)] z-0 rounded-xl overflow-hidden shadow-inner">
    <MapContainer center={center} zoom={11} scrollWheelZoom className="w-full h-full" zoomControl>
      <MapViewport hospitals={hospitals} selected={selected} userLocation={userLocation} />
      <TileLayer key={tileAttempt} attribution={MAP_TILE_ATTRIBUTION} url={MAP_TILE_URL} eventHandlers={{
        tileerror: () => setTilesFailed(true),
        tileload: () => setTilesFailed(false),
      }} />
      {userLocation && <>
        {radiusKm ? <Circle center={[userLocation.lat, userLocation.lng]} radius={radiusKm * 1000} pathOptions={{ color: COLORS.teal, fillColor: COLORS.teal, fillOpacity: 0.05, weight: 1, dashArray: '4 4' }} /> : null}
        <Marker position={[userLocation.lat, userLocation.lng]} icon={patientIcon}><Popup><span className="text-sm font-medium">Your location</span></Popup></Marker>
      </>}
      <HospitalMarkers hospitals={hospitals} selectedHospitalId={selectedHospitalId} onSelectHospital={onSelectHospital} intelligenceStates={intelligenceStates} />
    </MapContainer>
    <div className="absolute left-3 bottom-3 z-[1000] rounded-lg border border-[var(--cr-border)] bg-white/95 px-3 py-2 shadow-sm" aria-label="Map marker legend">
      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--cr-muted)]">Availability (simulated)</div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-[var(--cr-deep-text)]">
        {[['Eligible', COLORS.teal], ['Limited / uncertain', COLORS.amber], ['Unavailable', COLORS.red], ['Unknown', COLORS.grey], ['Selected', COLORS.navy]].map(([label, color]) => <span key={label} className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full" style={{ backgroundColor: color }} />{label}</span>)}
      </div>
    </div>
    {tilesFailed && <div role="alert" className="absolute top-3 left-1/2 z-[1100] -translate-x-1/2 rounded-lg border border-[var(--cr-border)] bg-white px-4 py-3 text-sm text-[var(--cr-deep-text)] shadow-lg">
      <span>Map tiles could not be loaded.</span>{' '}<button type="button" onClick={retryTiles} className="font-semibold text-[var(--cr-primary)] underline">Retry</button>
    </div>}
  </div>;
}
