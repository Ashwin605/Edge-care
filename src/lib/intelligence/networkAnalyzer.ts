// ============================================================
// CARE ROUTE — Network Analyzer Engine
// ============================================================

import { HospitalProfile, CapacityMetric, SpecialistMetric } from '../../types/hospital';
import { CareRequirement } from '../../types/care';
import { 
  IntelligenceResult, 
  WhatIfOverrides, 
  HospitalCandidateState, 
  DecisionTraceEvent,
  NetworkSummary
} from '../../types/intelligence';
import { calculateDistance, calculateETA } from './etaService';
import { checkEligibility } from './eligibilityEngine';
import { analyzeHospitalLoad } from './capacityForecast';
import { generateExplanation } from './decisionExplanation';
import { MatchReason, RecommendationResult } from '../../types/recommendation';
import { calculateTotalTimeToCare } from './totalTimeToCare';

export function analyzeHealthcareNetwork(
  hospitals: HospitalProfile[],
  allCapacity: Record<string, CapacityMetric[]>,
  allSpecialists: Record<string, SpecialistMetric[]>,
  requirements: CareRequirement,
  overrides?: WhatIfOverrides
): IntelligenceResult {
  const trace: DecisionTraceEvent[] = [];
  const now = new Date();
  
  const addTrace = (desc: string) => {
    trace.push({
      timestamp: `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`,
      description: desc
    });
  };

  addTrace('Patient location detected');
  addTrace(`${hospitals.length} hospitals identified in regional network`);

  const eligibleHospitals: HospitalProfile[] = [];
  const atRiskHospitals: HospitalProfile[] = [];
  const ineligibleHospitals: HospitalProfile[] = [];
  const candidateStates: Record<string, HospitalCandidateState> = {};
  const loadIntelligence: IntelligenceResult['loadIntelligence'] = {};
  const recommendations: RecommendationResult[] = [];
  const allReasons: Record<string, MatchReason[]> = {};

  let specialtyMatchedCount = 0;
  let resourceMatchedCount = 0;
  let highConfidenceCount = 0;

  for (const hospital of hospitals) {
    if (!hospital.coordinates || !requirements.location) {
      candidateStates[hospital.id] = 'INELIGIBLE';
      continue;
    }

    const baseCapacity = allCapacity[hospital.id] || [];
    const baseSpecialists = allSpecialists[hospital.id] || [];

    // --- APPLY WHAT-IF OVERRIDES ---
    if (overrides?.disabledHospitals?.includes(hospital.id)) {
      candidateStates[hospital.id] = 'UNAVAILABLE';
      continue;
    }

    const capacity = baseCapacity.map(c => {
      const delta = overrides?.capacityDeltas?.[hospital.id]?.[c.name] || 0;
      return { ...c, available: Math.max(0, c.available + delta) };
    });

    const specialists = baseSpecialists.map(s => {
      if (overrides?.specialistUnavailability?.includes(s.specialty)) {
        return { ...s, status: 'UNAVAILABLE' as const };
      }
      return s;
    });

    const trafficMult = overrides?.trafficMultiplier || 1.0;

    // --- ETA ---
    const distanceKm = calculateDistance(requirements.location, hospital.coordinates);
    const baseEta = calculateETA(distanceKm);
    const etaMinutes = Math.round(baseEta * trafficMult);

    // --- ELIGIBILITY ---
    const { eligible, reasons, failedSpecialty, failedResource } = checkEligibility(hospital, capacity, specialists, requirements);
    allReasons[hospital.id] = reasons;

    if (!failedSpecialty) specialtyMatchedCount++;
    if (!failedSpecialty && !failedResource) resourceMatchedCount++;

    if (!eligible) {
      candidateStates[hospital.id] = 'INELIGIBLE';
      ineligibleHospitals.push(hospital);
      continue;
    }

    // --- 4. ACCESSIBILITY COMPATIBILITY ---
    if (requirements.accessibilityNeeds && requirements.accessibilityNeeds.length > 0) {
      const hospitalFeatures = hospital.accessibilityFeatures || [];
      const hasAllNeeds = requirements.accessibilityNeeds.every(need => hospitalFeatures.includes(need));
      
      if (!hasAllNeeds) {
        candidateStates[hospital.id] = 'INELIGIBLE';
        reasons.push({ description: 'Required accessibility feature is unavailable', met: false });
        ineligibleHospitals.push(hospital);
        // Fail early
        continue;
      } else {
        reasons.push({ description: 'All required accessibility features available', met: true });
      }
    }

    // --- 5. CURRENT CAPACITY VERIFICATION ---
    let expectedArrivalCapacity;
    let isAtRisk = false;
    loadIntelligence[hospital.id] = {};

    // Analyze load for ALL capacities
    for (const c of capacity) {
      const delta = overrides?.capacityDeltas?.[hospital.id]?.[c.name] || 0;
      loadIntelligence[hospital.id][c.name] = analyzeHospitalLoad(c, etaMinutes);
    }

    const coreResource = requirements.resources?.find(r => ['icu', 'ventilator', 'general beds'].includes(r.toLowerCase()));
    if (coreResource) {
      const resMatch = capacity.find(c => c.name.toLowerCase() === coreResource.toLowerCase());
      if (resMatch) {
        const intel = loadIntelligence[hospital.id][resMatch.name];
        
        // Find the arrival point from forecastData
        const arrivalPoint = intel.forecastData[intel.forecastData.length - 1];
        
        expectedArrivalCapacity = {
          resourceName: resMatch.name,
          currentAvailable: resMatch.available,
          expectedAvailable: arrivalPoint.expectedAvailable,
          forecastAvailable: intel.forecastAvailable,
        };

        if (intel.forecastAvailable && (arrivalPoint.expectedAvailable <= 0 || intel.pressure === 'CRITICAL')) {
          isAtRisk = true;
          reasons.push({ description: `Capacity trend projects no ${resMatch.name} availability at arrival (${etaMinutes}m ETA)`, met: false });
        } else if (intel.forecastAvailable) {
          reasons.push({ description: `Capacity trend projects availability at arrival (${etaMinutes}m ETA)`, met: true });
        } else {
          reasons.push({ description: `Current reported ${resMatch.name} capacity is ${resMatch.available}; no dated history is available to project changes before arrival`, met: true });
        }
      }
    }

    // --- STATE ASSIGNMENT ---
    if (hospital.dataConfidence === 'LOW') {
      candidateStates[hospital.id] = 'STALE_DATA';
    } else if (isAtRisk) {
      candidateStates[hospital.id] = 'AT_RISK';
      atRiskHospitals.push(hospital);
    } else {
      candidateStates[hospital.id] = 'ELIGIBLE';
      eligibleHospitals.push(hospital);
      if (hospital.dataConfidence === 'HIGH') highConfidenceCount++;
    }

    // --- SCORING ---
    let matchScore = 100 - (distanceKm * 0.5);
    if (hospital.dataConfidence === 'MEDIUM') matchScore -= 5;
    if (hospital.dataConfidence === 'LOW') matchScore -= 15;
    if (isAtRisk) matchScore -= 40;

    // --- GUIDED CARE DISCOVERY ("I'm not sure") ---
    if (requirements.careType === 'UNKNOWN') {
      const hasEmergency = capacity.some(c => c.name.toLowerCase().includes('emergency') && c.available > 0);
      const hasGeneralMed = capacity.some(c => c.name.toLowerCase().includes('general') && c.available > 0);
      const specialistCount = specialists.filter(s => s.status !== 'UNAVAILABLE').length;

      if (hasEmergency) matchScore += 10;
      if (hasGeneralMed) matchScore += 10;
      matchScore += Math.min(10, specialistCount * 2); // Up to 10 points for having many specialists

      if (hasEmergency || hasGeneralMed) {
        reasons.push({ description: 'Capable of broad general and emergency assessment', met: true });
      }
    }

    const totalTimeToCare = calculateTotalTimeToCare(
      hospital,
      requirements,
      etaMinutes,
      capacity,
      specialists
    );
    matchScore -= (totalTimeToCare.totalEstimatedMinutes * 0.5);

    recommendations.push({
      hospitalId: hospital.id,
      hospital,
      matchScore: Math.max(0, Math.min(100, Math.round(matchScore))),
      distanceKm: parseFloat(distanceKm.toFixed(1)),
      etaMinutes,
      reasons,
      eligibility: {
        status: isAtRisk || hospital.dataConfidence === 'LOW' ? 'CONSTRAINED' : 'ELIGIBLE',
        reasons: reasons.filter(reason => !reason.met).map(reason => reason.description),
        missingRequirements: reasons.filter(reason => !reason.met).map(reason => reason.description),
      },
      confidence: hospital.dataConfidence,
      explanations: reasons.filter(reason => reason.met).map(reason => reason.description),
      missingRequirements: reasons.filter(reason => !reason.met).map(reason => reason.description),
      expectedArrivalCapacity,
      totalTimeToCare
    });
  }

  // --- RANKING ---
  recommendations.sort((a, b) => {
    if (b.matchScore !== a.matchScore) return b.matchScore - a.matchScore;
    return a.distanceKm - b.distanceKm;
  });

  // --- FALLBACK: If strict matching found fewer than 2 results, add nearest hospitals ---
  if (recommendations.length < 2 && requirements.location) {
    const MIN_RESULTS = 2;
    const existingIds = new Set(recommendations.map(r => r.hospitalId));
    
    // Sort all hospitals by distance and add the closest ones as fallbacks
    const disabledHospitalIds = new Set(overrides?.disabledHospitals || []);
    const sortedByDistance = hospitals
      .filter(h => h.coordinates && !existingIds.has(h.id) && !disabledHospitalIds.has(h.id))
      .map(h => ({
        hospital: h,
        distance: calculateDistance(requirements.location!, h.coordinates!),
      }))
      .sort((a, b) => a.distance - b.distance);

    for (const { hospital, distance } of sortedByDistance) {
      if (recommendations.length >= MIN_RESULTS) break;
      
      const etaMinutes = Math.round(calculateETA(distance) * (overrides?.trafficMultiplier || 1.0));
      const fallbackReasons = [
        ...(allReasons[hospital.id] || []),
        { description: 'Shown as a nearest fallback; strict care requirements were not met', met: false },
      ];
      allReasons[hospital.id] = fallbackReasons;
      candidateStates[hospital.id] = candidateStates[hospital.id] || 'INELIGIBLE';

      recommendations.push({
        hospitalId: hospital.id,
        hospital,
        matchScore: Math.max(10, 50 - distance),
        distanceKm: parseFloat(distance.toFixed(1)),
        etaMinutes,
        reasons: fallbackReasons,
        eligibility: {
          status: 'INELIGIBLE',
          reasons: fallbackReasons.filter(reason => !reason.met).map(reason => reason.description),
          missingRequirements: fallbackReasons.filter(reason => !reason.met).map(reason => reason.description),
        },
        confidence: hospital.dataConfidence,
        explanations: fallbackReasons.filter(reason => reason.met).map(reason => reason.description),
        missingRequirements: fallbackReasons.filter(reason => !reason.met).map(reason => reason.description),
      });
    }
    
    if (recommendations.length > 1) {
      addTrace(`Added ${recommendations.length - existingIds.size} nearest hospitals as fallback options`);
    }
  }

  addTrace(`${specialtyMatchedCount} hospitals matched specialty requirements`);
  addTrace(`${resourceMatchedCount} hospitals matched required resources`);
  if (overrides && overrides.trafficMultiplier !== 1) {
    addTrace(`Simulated traffic applied (${overrides.trafficMultiplier}x)`);
  }
  addTrace('Capacity forecast calculated for ETA');

  // Always recommend the top-scoring hospital if any exist
  const recommendedRec = recommendations.find(rec => rec.eligibility.status !== 'INELIGIBLE') || null;
  const alternatives = recommendedRec ? recommendations.filter(rec => rec !== recommendedRec) : recommendations;

  if (recommendedRec) {
    if (candidateStates[recommendedRec.hospitalId] === 'ELIGIBLE') {
      candidateStates[recommendedRec.hospitalId] = 'RECOMMENDED';
    }
    addTrace(`${recommendedRec.hospital.name} selected as best match`);
  }

  const explanations: Record<string, string> = {};
  for (const rec of recommendations) {
    explanations[rec.hospitalId] = generateExplanation(rec, requirements);
  }

  // --- RESILIENCE SCORING ---
  let resilienceScore: 'HIGH' | 'MEDIUM' | 'LOW' = 'LOW';
  const suitableAlternativeCount = alternatives.filter(rec => rec.eligibility.status === 'ELIGIBLE').length;
  if (suitableAlternativeCount >= 3) {
    resilienceScore = 'HIGH';
  } else if (suitableAlternativeCount >= 1) {
    resilienceScore = 'MEDIUM';
  }

  const networkSummary: NetworkSummary = {
    totalHospitals: hospitals.length,
    specialtyMatched: specialtyMatchedCount,
    resourceMatched: resourceMatchedCount,
    capacityMatched: eligibleHospitals.length,
    highConfidenceMatches: highConfidenceCount,
    resilienceScore,
    lastUpdated: new Date().toISOString()
  };

  return {
    nearbyHospitals: hospitals,
    eligibleHospitals,
    atRiskHospitals,
    ineligibleHospitals,
    recommendedHospital: recommendedRec,
    alternatives,
    recommendations,
    decisionTrace: trace,
    networkSummary,
    candidateStates,
    capacityTrajectories: {}, // deprecated
    loadIntelligence,
    explanations,
    allReasons
  };
}
