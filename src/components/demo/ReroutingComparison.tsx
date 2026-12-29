"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Activity, AlertTriangle, Clock3, ShieldCheck } from 'lucide-react';
import { MOCK_CAPACITY } from '@/data/mockHospitalCapacity';
import { MOCK_SPECIALISTS } from '@/data/mockSpecialists';
import { CareRequirement } from '@/types/care';
import { HospitalProfile } from '@/types/hospital';
import { calculateTotalTimeToCare } from '@/lib/intelligence/totalTimeToCare';
import { checkEligibility } from '@/lib/intelligence/eligibilityEngine';
import { CandidateEvaluation, evaluateAlternatives, eventRequiresEvaluation, getSimulatedCapacity, getSimulatedSpecialists, getSimulatedTrafficMultiplier, getUnavailableHospitalIds, isSimulatedDataStale, INITIAL_HOSPITAL, REROUTING_DEMO_CONFIG } from '@/lib/demo/reroutingScenario';
import { getRoadRoute, RoadRoute, routePositionAt } from '@/lib/demo/roadRouting';

const SimulationMap = dynamic(() => import('./SimulationMap'), { ssr: false });

interface RerouteDecision {
  candidates: CandidateEvaluation[];
  winner: CandidateEvaluation | null;
  route: RoadRoute | null;
  transferRoute: RoadRoute | null;
  evaluating: boolean;
  finished: boolean;
}

type MapSide = 'conventional' | 'careRoute';
const formatMins = (value: number | null | undefined) => value == null ? '—' : `${Math.max(0, Math.round(value))} min`;
const hospitalLabel = (hospital: HospitalProfile | null | undefined) => hospital?.name || 'No suitable hospital found';

export default function ReroutingComparison() {
  const sectionRef = useRef<HTMLElement | null>(null);
  const animationRef = useRef<number | null>(null);
  const cycleStartRef = useRef(0);
  const elapsedRef = useRef(0);
  const routeCycleRef = useRef(-1);
  const lastDecisionAtRef = useRef(Number.NEGATIVE_INFINITY);
  const [visible, setVisible] = useState(false);
  const [readyMaps, setReadyMaps] = useState<Set<MapSide>>(() => new Set());
  const [initialRoute, setInitialRoute] = useState<RoadRoute | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [cycle, setCycle] = useState(0);
  const [decision, setDecision] = useState<RerouteDecision | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const node = sectionRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.18 });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!INITIAL_HOSPITAL.coordinates) return;
    void getRoadRoute(REROUTING_DEMO_CONFIG.patientStart, INITIAL_HOSPITAL.coordinates, INITIAL_HOSPITAL.id).then(route => {
      if (!cancelled) setInitialRoute(route);
    });
    return () => { cancelled = true; };
  }, []);

  const setMapReady = useCallback((side: MapSide) => {
    setReadyMaps(previous => previous.has(side) ? previous : new Set(previous).add(side));
  }, []);
  const onConventionalReady = useCallback(() => setMapReady('conventional'), [setMapReady]);
  const onCareRouteReady = useCallback(() => setMapReady('careRoute'), [setMapReady]);
  const simulationActive = visible && readyMaps.has('conventional') && readyMaps.has('careRoute') && !!initialRoute;

  useEffect(() => {
    if (!simulationActive) return;
    cycleStartRef.current = performance.now() - elapsedRef.current * 1000;
    let lastReducedUpdate = 0;
    const tick = (now: number) => {
      const next = (now - cycleStartRef.current) / 1000;
      if (next >= REROUTING_DEMO_CONFIG.durationSeconds) {
        elapsedRef.current = 0;
        setElapsed(0);
        setDecision(null);
        routeCycleRef.current = -1;
        lastDecisionAtRef.current = Number.NEGATIVE_INFINITY;
        setCycle(value => value + 1);
        cycleStartRef.current = now;
      } else {
        elapsedRef.current = next;
        if (!reducedMotion || now - lastReducedUpdate > 800) {
          setElapsed(next);
          lastReducedUpdate = now;
        }
      }
      animationRef.current = requestAnimationFrame(tick);
    };
    animationRef.current = requestAnimationFrame(tick);
    return () => {
      if (animationRef.current !== null) cancelAnimationFrame(animationRef.current);
      animationRef.current = null;
    };
  }, [simulationActive, cycle, reducedMotion]);

  const baseCoordinates = useMemo(() => initialRoute?.coordinates ?? [], [initialRoute]);
  const evaluationReady = simulationActive && elapsed >= REROUTING_DEMO_CONFIG.rerouteEvaluationAtSeconds;
  const activeEvent = REROUTING_DEMO_CONFIG.events
    .filter(item => item.atSeconds <= REROUTING_DEMO_CONFIG.rerouteEvaluationAtSeconds && eventRequiresEvaluation(item))
    .at(-1);
  const rerouteCandidates = useMemo(() => {
    if (!evaluationReady || !activeEvent || !initialRoute) return [];
    const current = routePositionAt(initialRoute.coordinates, REROUTING_DEMO_CONFIG.rerouteEvaluationAtSeconds / REROUTING_DEMO_CONFIG.conventionalWindowSeconds);
    return evaluateAlternatives(current, REROUTING_DEMO_CONFIG.rerouteEvaluationAtSeconds);
  }, [activeEvent, evaluationReady, initialRoute]);
  const routeReady = elapsed >= 20;
  useEffect(() => {
    if (!simulationActive || !routeReady || !rerouteCandidates.length || routeCycleRef.current === cycle) return;
    routeCycleRef.current = cycle;
    if (!initialRoute) return;
    const current = routePositionAt(initialRoute.coordinates, 20 / REROUTING_DEMO_CONFIG.conventionalWindowSeconds);
    let cancelled = false;
    const viable = rerouteCandidates.slice(0, 5);
    void Promise.all(viable.map(async candidate => {
      if (!candidate.hospital.coordinates) return null;
      const route = await getRoadRoute(current, candidate.hospital.coordinates, candidate.hospital.id);
      const total = calculateTotalTimeToCare(
        candidate.hospital,
        { ...REROUTING_DEMO_CONFIG.requirements, location: current } as CareRequirement,
        route.durationMinutes,
        candidate.capacity,
        candidate.specialists,
      );
      const score = Math.max(0, Math.min(100, Math.round(100 - route.distanceKm * 0.7 - total.totalEstimatedMinutes * 0.45 + candidate.confidence * 0.12 + (candidate.expectedResourceAvailability ?? 0) * 0.5)));
      return { candidate: { ...candidate, score, distanceKm: route.distanceKm, etaMinutes: route.durationMinutes, totalMinutes: total.totalEstimatedMinutes }, route };
    })).then(async results => {
      if (cancelled) return;
      const ranked = results.filter((result): result is NonNullable<typeof result> => result !== null)
        .sort((a, b) => b.candidate.score - a.candidate.score || a.candidate.totalMinutes - b.candidate.totalMinutes || a.candidate.hospital.id.localeCompare(b.candidate.hospital.id));
      const best = ranked[0];
      if (!best?.candidate.hospital.coordinates || elapsedRef.current < 20) {
        setDecision({ candidates: ranked.map(item => item.candidate), winner: null, route: null, transferRoute: null, evaluating: false, finished: true });
        return;
      }
      const currentCapacities = getSimulatedCapacity(elapsedRef.current)[INITIAL_HOSPITAL.id] || [];
      const currentSpecialists = getSimulatedSpecialists(elapsedRef.current)[INITIAL_HOSPITAL.id] || [];
      const currentEligibility = checkEligibility(INITIAL_HOSPITAL, currentCapacities, currentSpecialists, REROUTING_DEMO_CONFIG.requirements);
      const currentEta = Math.round((initialRoute?.durationMinutes || 0) * getSimulatedTrafficMultiplier(elapsedRef.current));
      const currentTotal = calculateTotalTimeToCare(INITIAL_HOSPITAL, REROUTING_DEMO_CONFIG.requirements, currentEta, currentCapacities, currentSpecialists).totalEstimatedMinutes;
      const meaningfulImprovement = currentTotal - best.candidate.totalMinutes;
      const cooldownPassed = elapsedRef.current - lastDecisionAtRef.current >= REROUTING_DEMO_CONFIG.decisionCooldownSeconds;
      const currentDestinationInvalid = !currentEligibility.eligible
        || getUnavailableHospitalIds(elapsedRef.current).includes(INITIAL_HOSPITAL.id)
        || isSimulatedDataStale(INITIAL_HOSPITAL.id, elapsedRef.current);
      if ((currentDestinationInvalid && !cooldownPassed) || (!currentDestinationInvalid && (meaningfulImprovement < REROUTING_DEMO_CONFIG.meaningfulImprovementMinutes || !cooldownPassed))) {
        setDecision({ candidates: ranked.map(item => item.candidate), winner: null, route: null, transferRoute: null, evaluating: false, finished: true });
        return;
      }
      lastDecisionAtRef.current = elapsedRef.current;
      const transferRoute = INITIAL_HOSPITAL.coordinates
        ? await getRoadRoute(INITIAL_HOSPITAL.coordinates, best.candidate.hospital.coordinates, best.candidate.hospital.id)
        : null;
      if (cancelled) return;
      setDecision({ candidates: ranked.map(item => item.candidate), winner: best.candidate, route: best.route, transferRoute, evaluating: false, finished: true });
    }).catch(() => {
      if (!cancelled) setDecision({ candidates: rerouteCandidates, winner: null, route: null, transferRoute: null, evaluating: false, finished: true });
    });
    return () => { cancelled = true; };
  }, [cycle, initialRoute, rerouteCandidates, routeReady, simulationActive]);

  const chosen = decision?.winner || null;
  const revisedRoute = decision?.route?.coordinates || null;
  const rerouted = !!chosen && !!revisedRoute && elapsed >= 20;
  const conventionalProgress = initialRoute ? Math.min(1, elapsed / REROUTING_DEMO_CONFIG.conventionalWindowSeconds) : 0;
  const careProgress = rerouted && decision?.route
    ? Math.min(1, Math.max(0, (elapsed - 20) / 15))
    : conventionalProgress;
  const conventionalPosition = initialRoute ? routePositionAt(initialRoute.coordinates, conventionalProgress) : REROUTING_DEMO_CONFIG.patientStart;
  const carePosition = rerouted && revisedRoute ? routePositionAt(revisedRoute, careProgress) : conventionalPosition;
  const mapHospitals = useMemo(() => {
    const near = evaluateAlternatives(REROUTING_DEMO_CONFIG.patientStart, 0).slice(0, 5).map(item => item.hospital);
    const unique = new Map<string, HospitalProfile>();
    [INITIAL_HOSPITAL, ...near, ...(chosen ? [chosen.hospital] : [])].forEach(hospital => unique.set(hospital.id, hospital));
    return [...unique.values()];
  }, [chosen]);

  const eventHappened = elapsed >= REROUTING_DEMO_CONFIG.events[0].atSeconds;
  const conventionalHospital = INITIAL_HOSPITAL;
  const dynamicHospital = rerouted ? chosen?.hospital : INITIAL_HOSPITAL;
  const conventionalEta = initialRoute?.durationMinutes ?? null;
  const dynamicEta = rerouted ? decision?.route?.durationMinutes ?? null : conventionalEta;
  const conventionalRemainingDistance = initialRoute ? initialRoute.distanceKm * (1 - conventionalProgress) : null;
  const dynamicRemainingDistance = rerouted && decision?.route ? decision.route.distanceKm * (1 - careProgress) : conventionalRemainingDistance;
  const initialCare = initialRoute && INITIAL_HOSPITAL.coordinates
    ? calculateTotalTimeToCare(INITIAL_HOSPITAL, REROUTING_DEMO_CONFIG.requirements, initialRoute.durationMinutes, getCapacityInitial(), getSpecialistsInitial())
    : null;
  const conventionalTransferMinutes = decision?.transferRoute?.durationMinutes;
  const conventionalTotal = eventHappened && conventionalEta !== null && chosen
    ? conventionalEta + (conventionalTransferMinutes ?? 0) + Math.max(0, (chosen.totalMinutes || 0) - (chosen.etaMinutes || 0))
    : initialCare?.totalEstimatedMinutes ?? conventionalEta;
  const dynamicTotal = rerouted ? chosen?.totalMinutes ?? null : initialCare?.totalEstimatedMinutes ?? dynamicEta;
  const isEvaluating = evaluationReady && !decision && elapsed < 20;
  const noAlternative = routeReady && evaluationReady && rerouteCandidates.length === 0;
  const phase = elapsed < 12 ? 'Both vehicles are en route to Hospital A' : elapsed < 15 ? 'Shared event: required ICU capacity changed' : elapsed < 20 ? isEvaluating ? 'CARE ROUTE is checking eligible alternatives' : 'CARE ROUTE is evaluating alternatives' : elapsed < 35 ? rerouted ? 'CARE ROUTE is following the revised route' : 'Reroute calculation in progress' : elapsed < 45 ? 'Comparing simulated outcomes' : 'Preparing the next replay';
  const atSeconds = Math.floor(elapsed);
  const event = REROUTING_DEMO_CONFIG.events[0];

  return <section ref={sectionRef} className="bg-[var(--cr-background)] px-4 py-16 text-[var(--cr-deep-text)] sm:px-6 lg:px-10">
    <div className="mx-auto max-w-7xl">
      <div className="mb-8 max-w-3xl">
        <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[var(--cr-border)] bg-white px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--cr-primary)]"><Activity size={13} /> Autonomous simulation · seeded data</div>
        <h1 className="text-3xl font-light leading-tight text-[var(--cr-primary)] sm:text-4xl">When availability changes mid-journey</h1>
        <p className="mt-3 text-sm leading-6 text-[var(--cr-muted)]">Both routes start from the same location, destination, and clock. CARE ROUTE reevaluates simulated capacity and specialist coverage while conventional routing stays on its original destination.</p>
      </div>

      <div className="mb-5 flex flex-col gap-3 rounded-xl border border-[var(--cr-border)] bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3"><span className="mt-0.5 rounded-full bg-amber-50 p-2 text-amber-700"><AlertTriangle size={17} /></span><div><div className="text-sm font-semibold">Simulation only · not live hospital availability</div><div className="mt-0.5 text-xs text-[var(--cr-muted)]">Predictions do not guarantee treatment or referral acceptance. Real destination changes require clinical oversight and hospital confirmation.</div></div></div>
        <div className="shrink-0 rounded-lg bg-[var(--cr-background)] px-3 py-2 text-xs font-semibold tabular-nums text-[var(--cr-primary)]">Shared clock · {String(atSeconds).padStart(2, '0')} / 50 sec</div>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <DemoPanel tone="conventional" label="Conventional Routing" description="Static route · no automatic destination change" hospital={conventionalHospital} eta={conventionalEta} remainingDistance={conventionalRemainingDistance} total={conventionalTotal} position={conventionalPosition} initialRoute={baseCoordinates} revisedRoute={null} hospitals={mapHospitals} initialHospital={INITIAL_HOSPITAL} activeHospital={INITIAL_HOSPITAL} eventHappened={eventHappened} phase={phase} source={initialRoute?.source} onReady={onConventionalReady} />
        <DemoPanel tone="careRoute" label="CARE ROUTE — Intelligent Rerouting" description="Capacity and care requirements are reevaluated automatically" hospital={dynamicHospital} eta={dynamicEta} remainingDistance={dynamicRemainingDistance} total={dynamicTotal} position={carePosition} initialRoute={baseCoordinates} revisedRoute={rerouted ? revisedRoute : null} hospitals={mapHospitals} initialHospital={INITIAL_HOSPITAL} activeHospital={dynamicHospital} eventHappened={eventHappened} phase={phase} source={rerouted ? decision?.route?.source : initialRoute?.source} onReady={onCareRouteReady} />
      </div>

      <div className="mt-6 grid gap-5 lg:grid-cols-[1.25fr_0.75fr]">
        <div className="rounded-xl border border-[var(--cr-border)] bg-white p-5">
          <div className="mb-4 flex items-center gap-2 text-sm font-semibold"><Clock3 size={16} className="text-[var(--cr-primary)]" /> Shared event timeline</div>
          <div className="relative grid grid-cols-4 gap-2 sm:grid-cols-6">
            {[
              { at: 0, label: 'Depart', detail: 'Same patient and destination' },
              { at: 12, label: 'ICU event', detail: 'Hospital A: 13 → 0 beds' },
              { at: 15, label: 'Evaluate', detail: 'Eligibility and arrival forecast' },
              { at: 20, label: 'Reroute', detail: chosen ? `Route to ${chosen.hospital.name}` : 'Road route calculation' },
              { at: 35, label: 'Outcome', detail: 'Compare estimated time to care' },
              { at: 45, label: 'Reset', detail: 'Next replay in 5 seconds' },
            ].map(item => <div key={item.at} className={`border-t-2 pt-2 ${elapsed >= item.at ? 'border-[var(--cr-primary)]' : 'border-[var(--cr-border)]'}`}><div className="text-[10px] font-bold uppercase tracking-wide text-[var(--cr-muted)]">{item.at}s</div><div className="mt-1 text-xs font-semibold">{item.label}</div><div className="mt-1 hidden text-[10px] leading-4 text-[var(--cr-muted)] sm:block">{item.detail}</div></div>)}
          </div>
          {eventHappened && <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-950"><strong>{event.title}</strong> — {event.details} Both panels receive this event at the same simulation second.</div>}
        </div>
        <div className="rounded-xl border border-[var(--cr-border)] bg-white p-5">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><ShieldCheck size={16} className="text-[var(--cr-primary)]" /> Automatic recommendation</div>
          {chosen ? <><p className="text-sm leading-6">Hospital A&apos;s simulated ICU capacity became unavailable. {chosen.hospital.name} passes the requested ICU and Emergency Medicine checks, with <strong>{chosen.expectedResourceAvailability ?? 'unreported'} ICU beds forecast at arrival</strong>, an estimated <strong>{formatMins(chosen.etaMinutes)}</strong> road trip and <strong>{formatMins(chosen.totalMinutes)}</strong> total time to care.</p><div className="mt-3 flex flex-wrap gap-2 text-[10px] font-semibold"><span className="rounded-full bg-[var(--cr-background)] px-2.5 py-1">Suitability {chosen.score}/100</span><span className="rounded-full bg-[var(--cr-background)] px-2.5 py-1">Confidence {chosen.confidence}%</span><span className="rounded-full bg-[var(--cr-background)] px-2.5 py-1">Capacity risk {chosen.risk.toLowerCase()}</span></div></> : <p className="text-sm leading-6 text-[var(--cr-muted)]">{noAlternative || (decision?.finished && decision.candidates.length === 0) ? 'No suitable alternative met the simulated resource and specialist requirements.' : isEvaluating || (routeReady && !decision) ? 'Evaluating eligibility, predicted capacity at arrival, distance, and estimated time to care.' : 'Waiting for the shared ICU availability event.'}</p>}
        </div>
      </div>

      <div className="mt-6 overflow-hidden rounded-xl border border-[var(--cr-border)] bg-white">
        <div className="border-b border-[var(--cr-border)] px-5 py-4"><h2 className="text-sm font-semibold">Live comparison · calculated from the same scenario</h2></div>
        <div className="overflow-x-auto"><table className="w-full min-w-[640px] text-left text-xs"><thead className="bg-[var(--cr-background)] text-[10px] uppercase tracking-wide text-[var(--cr-muted)]"><tr><th className="px-5 py-3">Measure</th><th className="px-5 py-3 text-amber-800">Conventional routing</th><th className="px-5 py-3 text-[var(--cr-primary)]">CARE ROUTE</th></tr></thead><tbody className="divide-y divide-[var(--cr-border)]">{[
          ['Current destination', hospitalLabel(conventionalHospital), hospitalLabel(dynamicHospital)],
          ['Estimated road travel', formatMins(conventionalEta), formatMins(dynamicEta)],
          ['Estimated total time to care', formatMins(conventionalTotal), formatMins(dynamicTotal)],
          ['Required ICU availability', eventHappened ? 'Unavailable at destination' : '13 seeded beds' , rerouted ? `${chosen?.expectedResourceAvailability ?? 'Unknown'} forecast at arrival` : eventHappened ? 'Checking eligible alternatives' : '13 seeded beds'],
          ['Capacity risk', eventHappened ? 'High · ICU unavailable' : 'Not triggered', rerouted ? `${chosen?.risk.toLowerCase()} at selected hospital` : decision?.evaluating ? 'Forecasting at arrival' : 'Not triggered'],
          ['Additional transfer', eventHappened ? chosen ? `Potential · ${formatMins(conventionalTransferMinutes)}` : 'Potential; no alternative confirmed' : 'No change yet', rerouted ? 'Not in simulated route' : 'Not selected'],
          ['Recommendation confidence', 'Not calculated', chosen ? `${chosen.confidence}% · simulated` : 'Pending'],
          ['Routing status', eventHappened ? 'Original destination retained' : 'Following initial route', rerouted ? 'Automatically rerouted' : isEvaluating || (routeReady && !decision) ? 'Evaluating alternatives' : decision?.finished ? 'No reroute was selected' : 'Following initial route'],
        ].map(([name, conventional, smart]) => <tr key={name}><th className="px-5 py-3 font-medium text-[var(--cr-deep-text)]">{name}</th><td className="px-5 py-3 text-amber-900">{conventional}</td><td className="px-5 py-3 text-[var(--cr-primary)]">{smart}</td></tr>)}</tbody></table></div>
        {elapsed >= 35 && elapsed < 45 && <div className="border-t border-[var(--cr-border)] bg-[var(--cr-background)] px-5 py-4 text-xs"><strong>Current outcome:</strong> Conventional routing remains committed to {INITIAL_HOSPITAL.name} even though the simulated ICU is unavailable. CARE ROUTE {rerouted && chosen ? `is proceeding toward ${chosen.hospital.name}; the estimated comparison is ${formatMins(dynamicTotal)} to care versus ${formatMins(conventionalTotal)} including the modeled transfer leg.` : 'has no confirmed suitable destination in this simulation.'}</div>}
      </div>
      <p className="mt-4 text-[10px] leading-5 text-[var(--cr-muted)]">Hospitals, capacity, specialist status, route timing, and outcomes are seeded or simulated for demonstration. Road geometry is requested from OSRM when available; clearly labeled illustrative fixtures are used if routing requests fail. This showcase is not a clinical navigation or referral-acceptance service.</p>
    </div>
  </section>;
}

function DemoPanel({ tone, label, description, hospital, eta, remainingDistance, total, position, initialRoute, revisedRoute, hospitals, initialHospital, activeHospital, eventHappened, phase, source, onReady }: {
  tone: 'conventional' | 'careRoute'; label: string; description: string; hospital: HospitalProfile | null | undefined;
  eta: number | null | undefined; remainingDistance: number | null | undefined; total: number | null | undefined; position: { lat: number; lng: number };
  initialRoute: [number, number][]; revisedRoute: [number, number][] | null; hospitals: HospitalProfile[];
  initialHospital: HospitalProfile; activeHospital: HospitalProfile | null | undefined; eventHappened: boolean;
  phase: string; source?: string; onReady: () => void;
}) {
  const careRoute = tone === 'careRoute';
  return <article className={`rounded-2xl border bg-white p-3 shadow-sm ${careRoute ? 'border-[#9dbab4]' : 'border-amber-200'}`}>
    <div className="flex items-start justify-between gap-3 px-2 pb-3 pt-1"><div><h2 className={`text-lg font-semibold ${careRoute ? 'text-[var(--cr-primary)]' : 'text-amber-900'}`}>{label}</h2><p className="mt-1 text-xs text-[var(--cr-muted)]">{description}</p></div><span className={`mt-1 inline-flex h-2.5 w-2.5 shrink-0 rounded-full ${careRoute ? 'bg-[#6F9690]' : 'bg-[#A98245]'}`} aria-hidden="true" /></div>
    <SimulationMap title={label} currentPosition={position} initialRoute={initialRoute} revisedRoute={revisedRoute} hospitals={hospitals} initialHospitalId={initialHospital.id} activeHospitalId={activeHospital?.id || initialHospital.id} unavailableHospitalId={eventHappened ? initialHospital.id : null} routeKey={revisedRoute ? `${activeHospital?.id}-rerouted` : 'initial'} status={phase} onReady={onReady} />
    <div className="grid grid-cols-2 gap-2 px-1 pt-3 text-xs"><div className="rounded-lg bg-[var(--cr-background)] p-3"><div className="text-[10px] uppercase tracking-wide text-[var(--cr-muted)]">Destination</div><div className="mt-1 line-clamp-1 font-semibold">{hospitalLabel(hospital)}</div></div><div className="rounded-lg bg-[var(--cr-background)] p-3"><div className="text-[10px] uppercase tracking-wide text-[var(--cr-muted)]">Est. travel</div><div className="mt-1 font-semibold tabular-nums">{formatMins(eta)}</div></div><div className="rounded-lg bg-[var(--cr-background)] p-3"><div className="text-[10px] uppercase tracking-wide text-[var(--cr-muted)]">Remaining distance</div><div className="mt-1 font-semibold tabular-nums">{remainingDistance == null ? '—' : `${remainingDistance.toFixed(1)} km`}</div></div><div className="rounded-lg bg-[var(--cr-background)] p-3"><div className="text-[10px] uppercase tracking-wide text-[var(--cr-muted)]">Est. time to care</div><div className="mt-1 font-semibold tabular-nums">{formatMins(total)}</div></div><div className="col-span-2 rounded-lg bg-[var(--cr-background)] p-3"><div className="text-[10px] uppercase tracking-wide text-[var(--cr-muted)]">Route source</div><div className="mt-1 line-clamp-1 font-semibold" title={source}>{source || 'Loading road route…'}</div></div></div>
  </article>;
}

function getCapacityInitial() {
  return MOCK_CAPACITY[INITIAL_HOSPITAL.id] || [];
}
function getSpecialistsInitial() {
  return MOCK_SPECIALISTS[INITIAL_HOSPITAL.id] || [];
}
