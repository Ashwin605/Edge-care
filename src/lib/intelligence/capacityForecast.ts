// ============================================================
// CARE ROUTE — Evidence-based capacity trend projection
// ============================================================

import type { CapacityMetric } from '../../types/hospital';
import type {
  CapacityTrajectoryPoint,
  ForecastConfidence,
  HospitalLoadIntelligence,
  CapacityPressure,
} from '../../types/intelligence';

/** A dated observation from a trusted hospital capacity feed. */
export interface CapacityObservation {
  timestamp: string;
  available: number;
}

export interface CapacityForecastResult {
  currentAvailable: number;
  expectedAvailable: number;
  forecastAvailable: boolean;
  confidence: ForecastConfidence;
  trend: CapacityTrajectoryPoint['trend'];
  explanation: string;
}

const MIN_OBSERVATIONS = 3;
const MIN_HISTORY_MINUTES = 30;
const MAX_LATEST_AGE_MINUTES = 15;

function validObservations(capacity: CapacityMetric, observations: CapacityObservation[]) {
  const now = Date.now();
  return observations
    .map((observation) => ({
      time: Date.parse(observation.timestamp),
      available: observation.available,
    }))
    .filter(({ time, available }) =>
      Number.isFinite(time) && time <= now && Number.isFinite(available) &&
      available >= 0 && available <= capacity.total
    )
    .sort((a, b) => a.time - b.time);
}

/**
 * Projects capacity from a least-squares trend over dated observations. If a
 * real history is unavailable, this returns the current snapshot and clearly
 * marks the result as non-predictive instead of inventing a trend.
 */
export function forecastCapacity(
  capacity: CapacityMetric,
  etaMinutes: number,
  observations: CapacityObservation[] = [],
): CapacityForecastResult {
  const currentAvailable = Math.max(0, Math.min(capacity.total, capacity.available));
  const samples = validObservations(capacity, observations);
  const spanMinutes = samples.length > 1
    ? (samples[samples.length - 1].time - samples[0].time) / 60_000
    : 0;
  const latestAgeMinutes = samples.length
    ? (Date.now() - samples[samples.length - 1].time) / 60_000
    : Number.POSITIVE_INFINITY;

  if (
    samples.length < MIN_OBSERVATIONS ||
    spanMinutes < MIN_HISTORY_MINUTES ||
    latestAgeMinutes > MAX_LATEST_AGE_MINUTES
  ) {
    return {
      currentAvailable,
      expectedAvailable: currentAvailable,
      forecastAvailable: false,
      confidence: 'LOW',
      trend: 'UNKNOWN',
      explanation: 'Insufficient recent dated capacity history; showing the latest reported count.',
    };
  }

  // OLS slope in units/minute, using the first observation as the time origin.
  const origin = samples[0].time;
  const points = samples.map(({ time, available }) => ({ x: (time - origin) / 60_000, y: available }));
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / points.length;
  const denominator = points.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0);
  const slope = denominator === 0
    ? 0
    : points.reduce((sum, point) => sum + (point.x - meanX) * (point.y - meanY), 0) / denominator;
  const expectedAvailable = Math.max(0, Math.min(capacity.total, Math.round(currentAvailable + slope * Math.max(0, etaMinutes))));
  const horizonRatio = Math.max(0, etaMinutes) / spanMinutes;
  const confidence: ForecastConfidence = samples.length >= 6 && spanMinutes >= 60 && horizonRatio <= 1
    ? 'HIGH'
    : horizonRatio <= 2
      ? 'MEDIUM'
      : 'LOW';
  const trend: CapacityTrajectoryPoint['trend'] = slope < -0.02
    ? 'DECLINING'
    : slope > 0.02
      ? 'INCREASING'
      : 'STABLE';

  return {
    currentAvailable,
    expectedAvailable,
    forecastAvailable: true,
    confidence,
    trend,
    explanation: `Linear trend from ${samples.length} dated observations spanning ${Math.round(spanMinutes)} minutes.`,
  };
}

export function generateCapacityTrajectory(
  capacity: CapacityMetric,
  etaMinutes: number,
  observations: CapacityObservation[] = [],
): CapacityTrajectoryPoint[] {
  const forecast = forecastCapacity(capacity, etaMinutes, observations);
  return [
    {
      timeLabel: 'NOW',
      expectedAvailable: forecast.currentAvailable,
      trend: forecast.forecastAvailable ? 'STABLE' : 'UNKNOWN',
      isHistorical: true,
    },
    {
      timeLabel: `ARRIVAL (+${Math.max(0, Math.round(etaMinutes))}m)`,
      expectedAvailable: forecast.expectedAvailable,
      trend: forecast.trend,
    },
  ];
}

export function analyzeHospitalLoad(
  capacity: CapacityMetric,
  etaMinutes: number,
  observations: CapacityObservation[] = [],
): HospitalLoadIntelligence {
  const forecast = forecastCapacity(capacity, etaMinutes, observations);
  const availableRatio = capacity.total > 0 ? forecast.currentAvailable / capacity.total : 0;

  let pressure: CapacityPressure = 'LOW';
  if (forecast.currentAvailable === 0 || availableRatio < 0.1) pressure = 'CRITICAL';
  else if (availableRatio < 0.25) pressure = 'HIGH';
  else if (availableRatio < 0.5) pressure = 'MODERATE';

  const trendDescription = forecast.forecastAvailable
    ? `${forecast.trend.toLowerCase()} capacity trend`
    : 'Insufficient history; current capacity shown';

  const trajectory = generateCapacityTrajectory(capacity, etaMinutes, observations);
  return {
    pressure,
    trendDescription,
    forecastAvailable: forecast.forecastAvailable,
    forecastConfidence: forecast.confidence,
    historicalData: trajectory.slice(0, 1),
    forecastData: trajectory.slice(1),
  };
}
