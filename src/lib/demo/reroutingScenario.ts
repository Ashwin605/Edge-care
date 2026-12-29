import { MOCK_HOSPITALS } from '@/data/mockHospitals';
import { MOCK_CAPACITY } from '@/data/mockHospitalCapacity';
import { MOCK_SPECIALISTS } from '@/data/mockSpecialists';
import { CareRequirement } from '@/types/care';
import { CapacityMetric, HospitalProfile, SpecialistMetric } from '@/types/hospital';
import { checkEligibility } from '@/lib/intelligence/eligibilityEngine';
import { calculateDistance, calculateETA } from '@/lib/intelligence/etaService';
import { forecastCapacity } from '@/lib/intelligence/capacityForecast';
import { calculateTotalTimeToCare } from '@/lib/intelligence/totalTimeToCare';

export type DemoTrigger = 'RESOURCE_UNAVAILABLE' | 'SPECIALIST_UNAVAILABLE' | 'REFERRALS_PAUSED' | 'ETA_DETERIORATION' | 'ARRIVAL_CAPACITY_RISK' | 'DATA_STALE';

export interface ScenarioEvent {
  atSeconds: number;
  type: DemoTrigger;
  title: string;
  details: string;
  hospitalId: string;
  resource?: string;
  specialist?: string;
}

export const REROUTING_DEMO_CONFIG = {
  durationSeconds: 50,
  conventionalWindowSeconds: 45,
  rerouteEvaluationAtSeconds: 15,
  decisionCooldownSeconds: 8,
  meaningfulImprovementMinutes: 2,
  routeRequestTimeoutMs: 2800,
  routeServiceUrl: process.env.NEXT_PUBLIC_ROUTING_URL || 'https://router.project-osrm.org/route/v1/driving',
  initialHospitalId: 'hosp-1',
  alternativeHospitalId: 'hosp-9',
  patientStart: { lat: 13.688, lng: 79.43 },
  requirements: {
    careType: 'EMERGENCY',
    urgency: 'URGENT',
    resources: ['ICU'],
    specialists: ['Emergency Medicine'],
    location: { lat: 13.688, lng: 79.43 },
    radiusKm: 100,
    accessibilityNeeds: [],
  } satisfies CareRequirement,
  events: [
    {
      atSeconds: 12,
      type: 'RESOURCE_UNAVAILABLE',
      title: 'Hospital A · ICU unavailable',
      details: 'Simulated ICU availability changed from 13 beds to 0.',
      hospitalId: 'hosp-1',
      resource: 'ICU',
    },
  ] as ScenarioEvent[],
} as const;

export interface CandidateEvaluation {
  hospital: HospitalProfile;
  capacity: CapacityMetric[];
  specialists: SpecialistMetric[];
  distanceKm: number;
  etaMinutes: number;
  totalMinutes: number;
  expectedResourceAvailability: number | null;
  risk: 'LOW' | 'MODERATE' | 'HIGH';
  confidence: number;
  score: number;
  explanation: string;
}

export const INITIAL_HOSPITAL = MOCK_HOSPITALS.find(h => h.id === REROUTING_DEMO_CONFIG.initialHospitalId)!;
export const ALTERNATIVE_HOSPITAL = MOCK_HOSPITALS.find(h => h.id === REROUTING_DEMO_CONFIG.alternativeHospitalId)!;

export function getSimulatedCapacity(elapsedSeconds: number): Record<string, CapacityMetric[]> {
  const snapshot = Object.fromEntries(Object.entries(MOCK_CAPACITY).map(([id, metrics]) => [id, metrics.map(metric => ({ ...metric }))]));
  for (const event of REROUTING_DEMO_CONFIG.events.filter(item => item.atSeconds <= elapsedSeconds)) {
    if (event.type === 'RESOURCE_UNAVAILABLE' && event.resource) {
      snapshot[event.hospitalId] = (snapshot[event.hospitalId] || []).map(metric => metric.name.toLowerCase() === event.resource?.toLowerCase()
        ? { ...metric, available: 0, occupied: metric.total, status: 'UNAVAILABLE' }
        : metric);
    }
    if (event.type === 'ARRIVAL_CAPACITY_RISK' && event.resource) {
      snapshot[event.hospitalId] = (snapshot[event.hospitalId] || []).map(metric => metric.name.toLowerCase() === event.resource?.toLowerCase()
        ? { ...metric, available: Math.min(1, metric.available), status: 'LIMITED' }
        : metric);
    }
  }
  return snapshot;
}

export function getSimulatedSpecialists(elapsedSeconds: number): Record<string, SpecialistMetric[]> {
  const snapshot = Object.fromEntries(Object.entries(MOCK_SPECIALISTS).map(([id, metrics]) => [id, metrics.map(metric => ({ ...metric }))]));
  for (const event of REROUTING_DEMO_CONFIG.events.filter(item => item.atSeconds <= elapsedSeconds && item.type === 'SPECIALIST_UNAVAILABLE' && item.specialist)) {
    snapshot[event.hospitalId] = (snapshot[event.hospitalId] || []).map(metric => metric.specialty.toLowerCase() === event.specialist?.toLowerCase()
      ? { ...metric, availableCount: 0, status: 'UNAVAILABLE' }
      : metric);
  }
  return snapshot;
}

export function getUnavailableHospitalIds(elapsedSeconds: number): string[] {
  return REROUTING_DEMO_CONFIG.events.filter(event => event.atSeconds <= elapsedSeconds && event.type === 'REFERRALS_PAUSED').map(event => event.hospitalId);
}

export function getSimulatedTrafficMultiplier(elapsedSeconds: number): number {
  return REROUTING_DEMO_CONFIG.events.some(event => event.atSeconds <= elapsedSeconds && event.type === 'ETA_DETERIORATION') ? 1.6 : 1;
}

export function isSimulatedDataStale(hospitalId: string, elapsedSeconds: number): boolean {
  return REROUTING_DEMO_CONFIG.events.some(event => event.atSeconds <= elapsedSeconds && event.type === 'DATA_STALE' && event.hospitalId === hospitalId);
}

export function evaluateAlternatives(origin: { lat: number; lng: number }, elapsedSeconds: number): CandidateEvaluation[] {
  const requirements: CareRequirement = { ...REROUTING_DEMO_CONFIG.requirements, location: origin };
  const capacities = getSimulatedCapacity(elapsedSeconds);
  const specialistSnapshot = getSimulatedSpecialists(elapsedSeconds);
  const unavailableHospitals = getUnavailableHospitalIds(elapsedSeconds);
  const trafficMultiplier = getSimulatedTrafficMultiplier(elapsedSeconds);
  const candidates: CandidateEvaluation[] = [];

  for (const hospital of MOCK_HOSPITALS) {
    if (!hospital.coordinates || hospital.id === INITIAL_HOSPITAL.id || unavailableHospitals.includes(hospital.id)) continue;
    const capacity = capacities[hospital.id] || [];
    const specialists = specialistSnapshot[hospital.id] || [];
    const eligibility = checkEligibility(hospital, capacity, specialists, requirements);
    if (!eligibility.eligible) continue;

    const distanceKm = calculateDistance(origin, hospital.coordinates);
    const etaMinutes = Math.round(calculateETA(distanceKm) * trafficMultiplier);
    const needed = requirements.resources[0];
    const capacityMetric = capacity.find(item => item.name.toLowerCase() === needed.toLowerCase());
    const forecast = capacityMetric ? forecastCapacity(capacityMetric, etaMinutes) : null;
    if (forecast && forecast.expectedAvailable <= 0) continue;
    const total = calculateTotalTimeToCare(hospital, requirements, etaMinutes, capacity, specialists);
    const confidence = isSimulatedDataStale(hospital.id, elapsedSeconds) ? 28 : hospital.dataConfidence === 'HIGH' ? 88 : hospital.dataConfidence === 'MEDIUM' ? 72 : 48;
    const expected = forecast?.expectedAvailable ?? null;
    const risk = confidence < 40 || expected === null || expected <= 1 ? 'HIGH' : expected <= 3 ? 'MODERATE' : 'LOW';
    const score = Math.max(0, Math.min(100, Math.round(
      100 - distanceKm * 0.7 - total.totalEstimatedMinutes * 0.45 + confidence * 0.12 + (expected ?? 0) * 0.5,
    )));
    candidates.push({
      hospital,
      capacity,
      specialists,
      distanceKm,
      etaMinutes,
      totalMinutes: total.totalEstimatedMinutes,
      expectedResourceAvailability: expected,
      risk,
      confidence,
      score,
      explanation: `${hospital.name} passes ICU and Emergency Medicine checks; forecast is ${expected ?? 'unreported'} ICU beds at arrival, with an estimated ${etaMinutes} minute trip and ${total.totalEstimatedMinutes} minute total time to care.`,
    });
  }

  return candidates.sort((a, b) => b.score - a.score || a.totalMinutes - b.totalMinutes || a.distanceKm - b.distanceKm || a.hospital.id.localeCompare(b.hospital.id));
}

export function eventRequiresEvaluation(event: ScenarioEvent): boolean {
  return ['RESOURCE_UNAVAILABLE', 'SPECIALIST_UNAVAILABLE', 'REFERRALS_PAUSED', 'ETA_DETERIORATION', 'ARRIVAL_CAPACITY_RISK', 'DATA_STALE'].includes(event.type);
}
