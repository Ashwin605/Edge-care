export interface CrashSample {
  timestamp: number;
  accelerationG?: number;
  rotationRateDps?: number;
  speedMps?: number;
  location?: { lat: number; lng: number; accuracyM: number; timestamp: number };
}

export interface CrashAssessment {
  suspected: boolean;
  confidence: number;
  reasons: string[];
  signals: { acceleration: boolean; rotation: boolean; speedChange: boolean; location: boolean };
}

const IMPACT_G = 3.2;
const ROTATION_DPS = 180;
const SPEED_DROP_MPS = 5;

/** Experimental, unvalidated rule set. One signal alone never triggers a crash assessment. */
export function assessCrash(samples: readonly CrashSample[]): CrashAssessment {
  const recent = samples.filter((sample) => Date.now() - sample.timestamp <= 5_000);
  const acceleration = recent.some((sample) => (sample.accelerationG ?? 0) >= IMPACT_G);
  const rotation = recent.some((sample) => (sample.rotationRateDps ?? 0) >= ROTATION_DPS);
  const speeds = recent.map((sample) => sample.speedMps).filter((value): value is number => value !== undefined && Number.isFinite(value));
  const speedChange = speeds.length >= 2 && Math.max(...speeds) - Math.min(...speeds) >= SPEED_DROP_MPS;
  const location = recent.some((sample) => Boolean(sample.location && sample.location.accuracyM <= 100));
  const reasons = [acceleration && 'high acceleration', rotation && 'rapid device rotation', speedChange && 'rapid GPS speed change'].filter((value): value is string => Boolean(value));
  const independentSignals = Number(acceleration) + Number(rotation) + Number(speedChange);
  return { suspected: independentSignals >= 2, confidence: Math.min(0.95, independentSignals * 0.28 + (location ? 0.08 : 0)), reasons, signals: { acceleration, rotation, speedChange, location } };
}

export type GuardMode = 'foreground-only';
export interface SensorAdapter {
  readonly mode: GuardMode;
  start(onSample: (sample: CrashSample) => void, onUnavailable: (reason: string) => void): Promise<() => void>;
}
