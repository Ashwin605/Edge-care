import { Location } from '@/types/patient';
import { calculateDistance, calculateETA } from '@/lib/intelligence/etaService';
import { REROUTING_DEMO_CONFIG } from './reroutingScenario';

export type RouteSource = 'OSRM road route' | 'illustrative road-route fixture';
export interface RoadRoute {
  coordinates: [number, number][];
  distanceKm: number;
  durationMinutes: number;
  source: RouteSource;
}

const routeCache = new Map<string, Promise<RoadRoute>>();
const toKey = (point: Location) => `${point.lat.toFixed(4)},${point.lng.toFixed(4)}`;

// Precomputed, labeled fallback fixtures along the Tirupati road corridor.
// Live OSRM geometry is preferred; these are only used when that service fails.
const INITIAL_A_FIXTURE: [number, number][] = [
  [13.688, 79.43], [13.700, 79.438], [13.706, 79.451], [13.718, 79.464],
  [13.728, 79.480], [13.743, 79.490], [13.758, 79.501], [13.773, 79.516],
  [13.788, 79.532], [13.802, 79.550], [13.820, 79.571], [13.839, 79.590],
  [13.857, 79.616], [13.879, 79.638], [13.897608, 79.660117],
];
const ALTERNATIVE_B_FIXTURE: [number, number][] = [
  [13.688, 79.43], [13.684, 79.439], [13.676, 79.447], [13.661, 79.450],
  [13.645, 79.451], [13.632, 79.452], [13.618436, 79.452978],
];
const REROUTE_B_FIXTURE: [number, number][] = [
  [13.741, 79.489], [13.735, 79.474], [13.723, 79.461], [13.707, 79.453],
  [13.690, 79.449], [13.673, 79.450], [13.652, 79.451], [13.633, 79.452],
  [13.618436, 79.452978],
];
const TRANSFER_A_TO_B_FIXTURE: [number, number][] = [
  [13.897608, 79.660117], [13.882, 79.638], [13.857, 79.616], [13.839, 79.590],
  [13.820, 79.571], [13.802, 79.550], [13.788, 79.532], [13.773, 79.516],
  [13.758, 79.501], [13.743, 79.490], [13.728, 79.480], [13.718, 79.464],
  [13.706, 79.451], [13.690, 79.449], [13.673, 79.450], [13.652, 79.451],
  [13.633, 79.452], [13.618436, 79.452978],
];

function distanceAlongRoute(coordinates: [number, number][]) {
  return coordinates.slice(1).reduce((sum, point, index) => sum + calculateDistance(
    { lat: coordinates[index][0], lng: coordinates[index][1] }, { lat: point[0], lng: point[1] },
  ), 0);
}

function nearestPathTail(path: [number, number][], start: Location): [number, number][] {
  let closestIndex = 0;
  let closestDistance = Number.POSITIVE_INFINITY;
  path.forEach(([lat, lng], index) => {
    const distance = calculateDistance(start, { lat, lng });
    if (distance < closestDistance) { closestDistance = distance; closestIndex = index; }
  });
  return [[start.lat, start.lng], ...path.slice(closestIndex + 1)];
}

function fixture(from: Location, to: Location, destinationId?: string): RoadRoute {
  let coordinates: [number, number][];
  if (destinationId === REROUTING_DEMO_CONFIG.initialHospitalId && calculateDistance(from, REROUTING_DEMO_CONFIG.patientStart) < 0.5) {
    coordinates = INITIAL_A_FIXTURE;
  } else if (destinationId === REROUTING_DEMO_CONFIG.alternativeHospitalId) {
    coordinates = calculateDistance(from, REROUTING_DEMO_CONFIG.patientStart) < 0.5
      ? ALTERNATIVE_B_FIXTURE
      : calculateDistance(from, { lat: INITIAL_A_FIXTURE[INITIAL_A_FIXTURE.length - 1][0], lng: INITIAL_A_FIXTURE[INITIAL_A_FIXTURE.length - 1][1] }) < 0.5
        ? TRANSFER_A_TO_B_FIXTURE
        : nearestPathTail(REROUTE_B_FIXTURE, from);
  } else {
    const midLat = (from.lat + to.lat) / 2;
    const midLng = (from.lng + to.lng) / 2;
    coordinates = [
      [from.lat, from.lng],
      [from.lat, midLng - 0.018],
      [midLat + 0.012, midLng - 0.009],
      [midLat, midLng + 0.012],
      [to.lat - 0.009, to.lng],
      [to.lat, to.lng],
    ];
  }
  const distanceKm = distanceAlongRoute(coordinates);
  return { coordinates, distanceKm, durationMinutes: calculateETA(distanceKm), source: 'illustrative road-route fixture' };
}

async function requestOsrm(from: Location, to: Location): Promise<RoadRoute> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REROUTING_DEMO_CONFIG.routeRequestTimeoutMs);
  try {
    const url = `${REROUTING_DEMO_CONFIG.routeServiceUrl}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson&steps=false`;
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error(`Routing service returned ${response.status}`);
    const payload = await response.json() as { routes?: Array<{ distance: number; duration: number; geometry?: { coordinates?: [number, number][] } }> };
    const route = payload.routes?.[0];
    if (!route?.geometry?.coordinates || route.geometry.coordinates.length < 2) throw new Error('Routing service returned no road geometry');
    return {
      coordinates: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      distanceKm: route.distance / 1000,
      durationMinutes: Math.max(1, Math.round(route.duration / 60)),
      source: 'OSRM road route',
    };
  } finally {
    clearTimeout(timeout);
  }
}

export function getRoadRoute(from: Location, to: Location, destinationId?: string): Promise<RoadRoute> {
  const key = `${toKey(from)}>${toKey(to)}`;
  const cached = routeCache.get(key);
  if (cached) return cached;
  const result = requestOsrm(from, to).catch(() => fixture(from, to, destinationId));
  routeCache.set(key, result);
  return result;
}

export function routePositionAt(coordinates: [number, number][], progress: number): Location {
  if (!coordinates.length) return REROUTING_DEMO_CONFIG.patientStart;
  if (coordinates.length === 1 || progress <= 0) return { lat: coordinates[0][0], lng: coordinates[0][1] };
  if (progress >= 1) {
    const last = coordinates[coordinates.length - 1];
    return { lat: last[0], lng: last[1] };
  }
  const segmentLengths = coordinates.slice(1).map((point, index) => calculateDistance(
    { lat: coordinates[index][0], lng: coordinates[index][1] }, { lat: point[0], lng: point[1] },
  ));
  const total = segmentLengths.reduce((sum, value) => sum + value, 0);
  let remaining = total * progress;
  for (let index = 0; index < segmentLengths.length; index += 1) {
    const length = segmentLengths[index];
    if (remaining <= length || index === segmentLengths.length - 1) {
      const fraction = length ? remaining / length : 0;
      return {
        lat: coordinates[index][0] + (coordinates[index + 1][0] - coordinates[index][0]) * fraction,
        lng: coordinates[index][1] + (coordinates[index + 1][1] - coordinates[index][1]) * fraction,
      };
    }
    remaining -= length;
  }
  const last = coordinates[coordinates.length - 1];
  return { lat: last[0], lng: last[1] };
}
