"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, MapPin, ShieldCheck, Smartphone, X } from "lucide-react";
import { assessCrash, type CrashSample } from "@/lib/emergency/crash-detection";

type Incident = { id: string; createdAt: string; location: CrashSample["location"]; confidence: number; reasons: string[] };
const localeMessages: Record<string, string> = {
  "en-IN": "Possible collision detected. An emergency alert will be initiated in 10 seconds. Cancel if you are safe.",
  "te-IN": "ఢీకొన్నట్లు అనుమానం. 10 సెకన్లలో అత్యవసర హెచ్చరిక ప్రారంభమవుతుంది. మీరు సురక్షితంగా ఉంటే రద్దు చేయండి.",
  "hi-IN": "संभावित टक्कर का पता चला। 10 सेकंड में आपातकालीन सूचना शुरू होगी। सुरक्षित हों तो रद्द करें।",
  "ta-IN": "மோதல் ஏற்பட்டிருக்கலாம். 10 விநாடிகளில் அவசர எச்சரிக்கை தொடங்கும். பாதுகாப்பாக இருந்தால் ரத்து செய்யவும்.",
  "kn-IN": "ಅಪಘಾತವಾಗಿರುವ ಸಾಧ್ಯತೆ ಇದೆ. 10 ಸೆಕೆಂಡುಗಳಲ್ಲಿ ತುರ್ತು ಎಚ್ಚರಿಕೆ ಆರಂಭವಾಗುತ್ತದೆ. ಸುರಕ್ಷಿತವಾಗಿದ್ದರೆ ರದ್ದುಮಾಡಿ.",
  "ml-IN": "കൂട്ടിയിടി ഉണ്ടായിരിക്കാമെന്ന് സംശയിക്കുന്നു. 10 സെക്കൻഡിനുള്ളിൽ അടിയന്തര അറിയിപ്പ് ആരംഭിക്കും. സുരക്ഷിതമാണെങ്കിൽ റദ്ദാക്കുക.",
};

export default function CareGuard() {
  const [consent, setConsent] = useState(false);
  const [monitoring, setMonitoring] = useState(false);
  const [status, setStatus] = useState("Monitoring is off");
  const [language, setLanguage] = useState("en-IN");
  const [countdownEndsAt, setCountdownEndsAt] = useState<number | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [assessment, setAssessment] = useState<ReturnType<typeof assessCrash> | null>(null);
  const [incident, setIncident] = useState<Incident | null>(null);
  const [simulated, setSimulated] = useState(false);
  const [location, setLocation] = useState<CrashSample["location"]>();
  const [sensorReady, setSensorReady] = useState(false);
  const samples = useRef<CrashSample[]>([]);
  const incidentCreated = useRef(false);
  const countdownPending = useRef(false);
  const geoWatch = useRef<number | null>(null);

  const start = async () => {
    if (!consent) { setStatus("Review and accept the monitoring consent first."); return; }
    if (!("DeviceMotionEvent" in window)) { setStatus("Sensors unavailable: this browser does not expose DeviceMotion."); return; }
    const motion = window as Window & { DeviceMotionEvent: typeof DeviceMotionEvent & { requestPermission?: () => Promise<string> } };
    try {
      if (motion.DeviceMotionEvent.requestPermission && await motion.DeviceMotionEvent.requestPermission() !== "granted") {
        setStatus("Motion permission required. Monitoring remains off."); return;
      }
    } catch { setStatus("Motion permission required. Monitoring remains off."); return; }
    const onMotion = (event: DeviceMotionEvent) => {
      const a = event.accelerationIncludingGravity;
      const g = a ? Math.hypot(a.x || 0, a.y || 0, a.z || 0) / 9.80665 : undefined;
      const sample: CrashSample = { timestamp: Date.now(), accelerationG: g, rotationRateDps: event.rotationRate ? Math.max(Math.abs(event.rotationRate.alpha || 0), Math.abs(event.rotationRate.beta || 0), Math.abs(event.rotationRate.gamma || 0)) : undefined, location: location };
      samples.current = [...samples.current.filter((item) => Date.now() - item.timestamp < 5_000), sample].slice(-100);
      const result = assessCrash(samples.current);
      if (result.suspected && !incidentCreated.current) beginCountdown(result, false);
    };
    window.addEventListener("devicemotion", onMotion);
    if (navigator.geolocation) geoWatch.current = navigator.geolocation.watchPosition((position) => {
      const point = { lat: position.coords.latitude, lng: position.coords.longitude, accuracyM: position.coords.accuracy, timestamp: position.timestamp };
      setLocation(point);
      samples.current.push({ timestamp: Date.now(), speedMps: position.coords.speed ?? undefined, location: point });
    }, () => setStatus("Monitoring active; location permission is unavailable."), { enableHighAccuracy: true, maximumAge: 3_000 });
    setSensorReady(true); setMonitoring(true); setStatus("Monitoring active in foreground. Keep this screen open and unlocked.");
    cleanup.current = () => { window.removeEventListener("devicemotion", onMotion); if (geoWatch.current !== null) navigator.geolocation?.clearWatch(geoWatch.current); };
  };
  const cleanup = useRef<() => void>(() => undefined);
  const stop = () => { cleanup.current(); setMonitoring(false); setSensorReady(false); setStatus("Monitoring interrupted because sensor listeners were stopped."); };
  const beginCountdown = (result: ReturnType<typeof assessCrash>, isSimulation: boolean) => {
    if (incidentCreated.current || countdownPending.current) return;
    countdownPending.current = true;
    setAssessment(result); setSimulated(isSimulation); setCountdownEndsAt(Date.now() + 10_000); setStatus("Potential impact detected. Cancel SOS if safe.");
    if ("vibrate" in navigator) navigator.vibrate([500, 250, 500]);
    window.speechSynthesis?.speak(new SpeechSynthesisUtterance(localeMessages[language] || localeMessages["en-IN"]));
  };
  useEffect(() => () => cleanup.current(), []);
  useEffect(() => {
    if (!countdownEndsAt) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((countdownEndsAt - Date.now()) / 1_000)); setSeconds(remaining);
      if (remaining === 0 && !incidentCreated.current) {
        incidentCreated.current = true;
        countdownPending.current = false;
        setIncident({ id: `CG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, createdAt: new Date().toISOString(), location, confidence: assessment?.confidence ?? 0, reasons: assessment?.reasons ?? [] });
        setCountdownEndsAt(null); setStatus(simulated ? "Simulation only: response requests prepared; no external alerts were sent." : "Incident recorded locally. External emergency dispatch is unavailable in this prototype.");
      }
    };
    tick(); const timer = window.setInterval(tick, 200); return () => window.clearInterval(timer);
  }, [countdownEndsAt, location, assessment, simulated]);
  const cancel = () => { countdownPending.current = false; setCountdownEndsAt(null); setSeconds(0); setAssessment(null); incidentCreated.current = false; setStatus("SOS cancelled. No response requests were created."); window.speechSynthesis?.cancel(); navigator.vibrate?.(0); };
  const manualSOS = () => {
    if (incidentCreated.current) return;
    incidentCreated.current = true;
    setIncident({ id: `CG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`, createdAt: new Date().toISOString(), location, confidence: 1, reasons: ["user requested manual SOS"] });
    setStatus("Manual SOS incident recorded locally. External emergency dispatch is unavailable in this prototype.");
  };

  return <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-8">
    <Link href="/emergency" className="inline-flex rounded-full border border-[var(--cr-border)] bg-white px-4 py-2 text-sm font-medium text-[var(--cr-primary)] shadow-sm">← Emergency center</Link>
    <header className="rounded-3xl border border-[var(--cr-border)] bg-white p-8 shadow-sm sm:p-10"><p className="inline-flex rounded-full border border-[var(--cr-sage)]/30 bg-[var(--cr-sage)]/10 px-3 py-1 text-xs font-bold tracking-widest text-[var(--cr-primary)]">EXPERIMENTAL · FOREGROUND ONLY</p><h1 className="mt-5 text-4xl font-bold tracking-tight text-[var(--cr-deep-text)] sm:text-5xl">CARE GUARD</h1><p className="mt-3 max-w-2xl text-base leading-relaxed text-[var(--cr-muted)]">Crash monitoring prototype with explicit consent, a cancellable alert timer, and a safe synthetic demo.</p><p className="mt-5 max-w-3xl rounded-xl border border-[var(--cr-border)] bg-[var(--cr-background)] p-3 text-sm text-[var(--cr-muted)]">Detection rules are unvalidated and cannot reliably distinguish collisions from false alarms.</p></header>
    <section className="rounded-2xl border border-[var(--cr-border)] bg-white p-5">
      <h2 className="flex items-center gap-2 font-semibold"><ShieldCheck size={18}/> Consent and setup</h2>
      <p className="mt-2 text-sm text-[var(--cr-muted)]">When you enroll, this open page reads motion and location in the foreground. A suspected incident stores a local incident reference, timestamp, sensor confidence and available GPS coordinates. This prototype sends no automatic messages or dispatch requests. It does not monitor while closed, suspended or locked.</p>
      <label className="mt-4 flex gap-2 text-sm"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)}/> I understand the permissions, local data use, false-alarm risk and foreground-only limitation.</label>
      <div className="mt-4 flex flex-wrap gap-3"><button onClick={() => void start()} disabled={monitoring} className="rounded-lg bg-[var(--cr-primary)] px-4 py-2 font-semibold text-white">Enable monitoring</button>{monitoring && <button onClick={stop} className="rounded-lg border px-4 py-2 font-semibold">Stop monitoring</button>}<button onClick={manualSOS} className="rounded-lg bg-red-700 px-4 py-2 font-semibold text-white">Manual SOS</button><label className="flex items-center gap-2 text-sm">Voice language<select value={language} onChange={(e) => setLanguage(e.target.value)} className="rounded border p-2">{Object.keys(localeMessages).map((code) => <option key={code}>{code}</option>)}</select></label></div>
      <p role="status" className="mt-3 text-sm">{status}</p><p className="mt-1 flex items-center gap-2 text-xs text-[var(--cr-muted)]"><Smartphone size={14}/>{sensorReady ? "Motion events available" : "Sensor capability is checked when monitoring starts"}; {location ? `GPS accuracy ±${Math.round(location.accuracyM)} m` : "GPS location unavailable"}</p>
    </section>
    <section className="rounded-2xl border border-amber-300 bg-amber-50 p-5"><h2 className="font-semibold">Synthetic demonstration</h2><p className="mt-1 text-sm">Does not use real sensors or contact anyone. Use this to inspect the prototype detection and countdown.</p><div className="mt-3 flex gap-2"><button onClick={() => beginCountdown({ suspected: true, confidence: .64, reasons: ["synthetic acceleration", "synthetic rotation"], signals: { acceleration: true, rotation: true, speedChange: false, location: Boolean(location) } }, true)} className="rounded border border-amber-700 px-3 py-2 text-sm">Simulate suspected impact</button><button onClick={() => { setAssessment({ suspected: false, confidence: .28, reasons: ["single synthetic spike rejected"], signals: { acceleration: true, rotation: false, speedChange: false, location: false } }); setStatus("Phone-drop-like single spike rejected; no countdown started."); }} className="rounded border px-3 py-2 text-sm">Simulate phone drop</button></div>{assessment && <p className="mt-2 text-sm">Assessment confidence {Math.round(assessment.confidence * 100)}% · {assessment.reasons.join(", ") || "no corroborating signals"}</p>}</section>
    {countdownEndsAt && <section role="alertdialog" aria-modal="true" aria-label="Potential collision alert" className="fixed inset-0 z-[200] grid place-items-center bg-red-950/90 p-5 text-center text-white"><div><AlertTriangle className="mx-auto" size={48}/><h2 className="mt-4 text-3xl font-bold">Possible collision detected</h2><p className="mt-2">Emergency incident starts in</p><p className="my-3 text-7xl font-black tabular-nums">{seconds}</p><button autoFocus onClick={cancel} className="min-h-16 rounded-2xl bg-white px-10 text-xl font-bold text-red-900"><X className="mr-2 inline"/>Cancel SOS — I’m safe</button><button onClick={() => { setCountdownEndsAt(Date.now()); }} className="mt-4 block mx-auto underline">Start SOS now</button></div></section>}
    {incident && <section className="rounded-2xl border border-green-300 bg-green-50 p-5"><h2 className="flex items-center gap-2 font-semibold"><CheckCircle2/> Incident {incident.id}</h2><p className="mt-2 text-sm">{new Date(incident.createdAt).toLocaleString()} · {incident.location ? <><MapPin className="inline" size={14}/> {incident.location.lat.toFixed(5)}, {incident.location.lng.toFixed(5)} (accuracy ±{Math.round(incident.location.accuracyM)} m)</> : "Location unavailable; no coordinates recorded."}</p><p className="mt-1 text-sm">Confidence {Math.round(incident.confidence * 100)}%. {simulated ? "Simulation only. Ambulance, hospital, ERSS 112 and contact workflows are not connected." : "Local incident only. No ambulance dispatch or external notifications were sent."}</p></section>}
  </main>;
}
