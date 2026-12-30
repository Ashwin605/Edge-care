// ============================================================
// CARE ROUTE — Recommendation Types
// ============================================================

import { HospitalProfile } from './hospital';
import { TotalTimeToCareResult } from './intelligence';

export interface MatchReason {
  description: string;
  met: boolean;
}

export interface Recommendation {
  hospitalId: string;
  hospital: HospitalProfile;
  matchScore: number; // 0 - 100
  distanceKm: number;
  etaMinutes: number;
  reasons: MatchReason[];
  expectedArrivalCapacity?: {
    resourceName: string;
    currentAvailable: number;
    expectedAvailable: number;
    forecastAvailable?: boolean;
  };
  totalTimeToCare?: TotalTimeToCareResult;
  eligibility?: RecommendationEligibility;
  confidence?: HospitalProfile['dataConfidence'];
  explanations?: string[];
  missingRequirements?: string[];
}

export type RecommendationEligibilityStatus = 'ELIGIBLE' | 'CONSTRAINED' | 'INELIGIBLE';

export interface RecommendationEligibility {
  status: RecommendationEligibilityStatus;
  reasons: string[];
  missingRequirements: string[];
}

/** A ranked option together with the eligibility assessment that produced it. */
export interface RecommendationResult extends Recommendation {
  eligibility: RecommendationEligibility;
  confidence: HospitalProfile['dataConfidence'];
  explanations: string[];
  missingRequirements: string[];
}
