"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Bot, Mic, MicOff, Send, Volume2, VolumeX, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import type { CareRequirement } from "@/types/care";
import { INTENT_REGISTRY, findIntent, type IntentId } from "@/lib/assistant/registry";
import { resolveIntent, validatePlannedIntent, type AssistantContext, type PlannedIntent } from "@/lib/assistant/intent-engine";

type Language = "en-IN" | "te-IN" | "hi-IN" | "ta-IN" | "kn-IN" | "ml-IN";
type Phase = "idle" | "listening" | "processing" | "speaking" | "error";
type RecognitionResult = { isFinal: boolean; [key: number]: { transcript: string } };
type Recognition = {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: RecognitionResult[] }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null; start: () => void; stop: () => void;
};
type RecognitionConstructor = new () => Recognition;

const LANGUAGES: { code: Language; name: string; native: string }[] = [
  { code: "en-IN", name: "English", native: "English" }, { code: "te-IN", name: "Telugu", native: "తెలుగు" },
  { code: "hi-IN", name: "Hindi", native: "हिन्दी" }, { code: "ta-IN", name: "Tamil", native: "தமிழ்" },
  { code: "kn-IN", name: "Kannada", native: "ಕನ್ನಡ" }, { code: "ml-IN", name: "Malayalam", native: "മലയാളം" },
];

const STRINGS: Record<Language, { greeting: string; placeholder: string; listen: string; listening: string; processing: string; unavailable: string; done: string; typed: string; suggestions: string }> = {
  "en-IN": { greeting: "Hi, I can help you use CARE ROUTE. What would you like to do?", placeholder: "Ask CARE ROUTE…", listen: "Start voice input", listening: "Listening…", processing: "Working…", unavailable: "Speech recognition is unavailable in this browser. You can type a command instead.", done: "Done.", typed: "Type a request", suggestions: "Try a command" },
  "te-IN": { greeting: "నమస్కారం, CARE ROUTE ఉపయోగించడంలో సహాయం చేస్తాను. ఏం చేయాలి?", placeholder: "మీ అభ్యర్థనను టైప్ చేయండి…", listen: "వాయిస్ ప్రారంభించండి", listening: "వింటున్నాను…", processing: "పని చేస్తున్నాను…", unavailable: "ఈ బ్రౌజర్‌లో వాయిస్ గుర్తింపు అందుబాటులో లేదు. టైప్ చేయండి.", done: "పూర్తయింది.", typed: "అభ్యర్థన టైప్ చేయండి", suggestions: "ఇలా అడగండి" },
  "hi-IN": { greeting: "नमस्ते, मैं CARE ROUTE इस्तेमाल करने में मदद कर सकता हूँ। क्या करना है?", placeholder: "अपना अनुरोध लिखें…", listen: "आवाज़ शुरू करें", listening: "सुन रहा हूँ…", processing: "काम हो रहा है…", unavailable: "इस ब्राउज़र में वॉइस पहचान उपलब्ध नहीं है। आप लिख सकते हैं।", done: "हो गया।", typed: "अनुरोध लिखें", suggestions: "यह पूछें" },
  "ta-IN": { greeting: "வணக்கம், CARE ROUTE பயன்படுத்த உதவுகிறேன். என்ன செய்ய வேண்டும்?", placeholder: "உங்கள் கோரிக்கையை எழுதுங்கள்…", listen: "குரலைத் தொடங்கு", listening: "கேட்கிறேன்…", processing: "செயல்படுகிறது…", unavailable: "இந்த உலாவியில் குரல் அறிதல் இல்லை. தட்டச்சு செய்யலாம்.", done: "முடிந்தது.", typed: "கோரிக்கையை எழுதுங்கள்", suggestions: "இதை முயற்சிக்கவும்" },
  "kn-IN": { greeting: "ನಮಸ್ಕಾರ, CARE ROUTE ಬಳಸಲು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ. ಏನು ಮಾಡಬೇಕು?", placeholder: "ನಿಮ್ಮ ವಿನಂತಿಯನ್ನು ಟೈಪ್ ಮಾಡಿ…", listen: "ಧ್ವನಿ ಪ್ರಾರಂಭಿಸಿ", listening: "ಕೇಳುತ್ತಿದ್ದೇನೆ…", processing: "ಕಾರ್ಯನಿರ್ವಹಿಸುತ್ತಿದೆ…", unavailable: "ಈ ಬ್ರೌಸರ್‌ನಲ್ಲಿ ಧ್ವನಿ ಗುರುತಿಸುವಿಕೆ ಲಭ್ಯವಿಲ್ಲ. ಟೈಪ್ ಮಾಡಿ.", done: "ಮುಗಿದಿದೆ.", typed: "ವಿನಂತಿ ಟೈಪ್ ಮಾಡಿ", suggestions: "ಇದನ್ನು ಕೇಳಿ" },
  "ml-IN": { greeting: "നമസ്കാരം, CARE ROUTE ഉപയോഗിക്കാൻ സഹായിക്കാം. എന്താണ് ചെയ്യേണ്ടത്?", placeholder: "അഭ്യർത്ഥന ടൈപ്പ് ചെയ്യൂ…", listen: "ശബ്ദം ആരംഭിക്കുക", listening: "കേൾക്കുന്നു…", processing: "പ്രവർത്തിക്കുന്നു…", unavailable: "ഈ ബ്രൗസറിൽ ശബ്ദ തിരിച്ചറിയൽ ലഭ്യമല്ല. ടൈപ്പ് ചെയ്യാം.", done: "പൂർത്തിയായി.", typed: "അഭ്യർത്ഥന ടൈപ്പ് ചെയ്യുക", suggestions: "ഇത് ചോദിക്കൂ" },
};

export default function CareRouteAssistant() {
  const router = useRouter();
  const pathname = usePathname();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [language, setLanguage] = useState<Language>("en-IN");
  const [phase, setPhase] = useState<Phase>("idle");
  const [muted, setMuted] = useState(false);
  const [draft, setDraft] = useState("");
  const [transcript, setTranscript] = useState("");
  const [messages, setMessages] = useState<{ role: "assistant" | "user"; text: string }[]>([]);
  const contextRef = useRef<AssistantContext>({ language: "en-IN", resultIds: [] });
  const recognitionRef = useRef<Recognition | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const strings = STRINGS[language];
  const suggestions = useMemo(() => language === "te-IN" ? ["ICU ఆసుపత్రి 20 కిమీ లోపు వెతుకు", "రెండవ ఆసుపత్రిని తెరువు", "ఈ రెండు ఆసుపత్రులను పోల్చు"] : language === "hi-IN" ? ["20 km के अंदर ICU अस्पताल खोजें", "दूसरा अस्पताल खोलें", "दो अस्पतालों की तुलना करें"] : ["Find ICU hospitals within 20 km", "Compare the top two hospitals", "Explain this recommendation"], [language]);

  useEffect(() => { scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }); }, [messages, transcript]);
  useEffect(() => () => { recognitionRef.current?.stop(); window.speechSynthesis?.cancel(); }, []);

  const speak = (text: string) => {
    if (muted || typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = language;
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase() === language.toLowerCase() || v.lang.toLowerCase().startsWith(language.slice(0, 2)));
    if (voice) utterance.voice = voice;
    utterance.onstart = () => setPhase("speaking");
    utterance.onend = () => setPhase("idle");
    window.speechSynthesis.speak(utterance);
  };

  const respond = (text: string) => { setMessages((prev) => [...prev, { role: "assistant", text }]); speak(text); };
  const executeIntent = (action: PlannedIntent): string | null => {
    const definition = findIntent(action.id);
    const invalid = validatePlannedIntent(action, user?.role || "PUBLIC");
    if (invalid) return invalid;
    if (definition.action.route) {
      router.push(definition.action.route);
      const emergencyResponses: Record<string, Partial<Record<Language, string>>> = {
        openEmergencyAssistance: { "en-IN": "Emergency assistance is open. Official calling options are available immediately.", "te-IN": "అత్యవసర సహాయం తెరిచాను. అధికారిక కాల్ ఎంపికలు వెంటనే అందుబాటులో ఉన్నాయి.", "hi-IN": "आपातकालीन सहायता खुल गई है। आधिकारिक कॉल विकल्प तुरंत उपलब्ध हैं।", "ta-IN": "அவசர உதவி திறக்கப்பட்டது. அதிகாரப்பூர்வ அழைப்பு விருப்பங்கள் உடனே உள்ளன.", "kn-IN": "ತುರ್ತು ಸಹಾಯ ತೆರೆದಿದೆ. ಅಧಿಕೃತ ಕರೆ ಆಯ್ಕೆಗಳು ತಕ್ಷಣ ಲಭ್ಯವಿವೆ.", "ml-IN": "അടിയന്തര സഹായം തുറന്നു. ഔദ്യോഗിക കോൾ ഓപ്ഷനുകൾ ഉടൻ ലഭ്യമാണ്." },
        showEmergencyContacts: { "en-IN": "Emergency contacts are open. Sign in to view your saved personal contacts.", "te-IN": "ఎమర్జెన్సీ కాంటాక్ట్స్ తెరిచాను. సేవ్ చేసిన వ్యక్తిగత కాంటాక్ట్స్ చూడటానికి సైన్ ఇన్ చేయండి.", "hi-IN": "आपातकालीन संपर्क खुल गए हैं। अपने सहेजे संपर्क देखने के लिए साइन इन करें।", "ta-IN": "அவசர தொடர்புகள் திறக்கப்பட்டன. சேமித்த தனிப்பட்ட தொடர்புகளைக் காண உள்நுழையவும்.", "kn-IN": "ತುರ್ತು ಸಂಪರ್ಕಗಳು ತೆರೆಯಲ್ಪಟ್ಟಿವೆ. ಉಳಿಸಿದ ಸಂಪರ್ಕಗಳನ್ನು ನೋಡಲು ಸೈನ್ ಇನ್ ಮಾಡಿ.", "ml-IN": "അടിയന്തര കോൺടാക്റ്റുകൾ തുറന്നു. സംരക്ഷിച്ച കോൺടാക്റ്റുകൾ കാണാൻ സൈൻ ഇൻ ചെയ്യൂ." },
        callPrimaryEmergencyContact: { "en-IN": "I opened a confirmation for your primary contact. CARE ROUTE will not place the call until you confirm.", "te-IN": "మీ ప్రధాన కాంటాక్ట్ కోసం నిర్ధారణ తెరిచాను. మీరు నిర్ధారించే వరకు CARE ROUTE కాల్ చేయదు.", "hi-IN": "मुख्य संपर्क के लिए पुष्टि खुली है। आपकी पुष्टि के बिना CARE ROUTE कॉल नहीं करेगा।", "ta-IN": "முதன்மை தொடர்புக்கான உறுதிப்படுத்தல் திறக்கப்பட்டது. நீங்கள் ஒப்புக்கொள்ளும் வரை CARE ROUTE அழைக்காது.", "kn-IN": "ಪ್ರಾಥಮಿಕ ಸಂಪರ್ಕಕ್ಕಾಗಿ ದೃಢೀಕರಣ ತೆರೆದಿದೆ. ನೀವು ಒಪ್ಪುವವರೆಗೆ CARE ROUTE ಕರೆ ಮಾಡುವುದಿಲ್ಲ.", "ml-IN": "പ്രാഥമിക കോൺടാക്റ്റിനുള്ള സ്ഥിരീകരണം തുറന്നു. നിങ്ങൾ സമ്മതിക്കാതെ CARE ROUTE വിളിക്കില്ല." },
        prepareEmergencyLocationShare: { "en-IN": "The one-time sharing page is open. Review the draft and confirm before sharing any location.", "te-IN": "ఒకసారి మాత్రమే షేర్ చేసే పేజీ తెరిచాను. లొకేషన్ షేర్ చేసే ముందు డ్రాఫ్ట్ చూసి నిర్ధారించండి.", "hi-IN": "एक बार साझा करने वाला पृष्ठ खुला है। जगह साझा करने से पहले ड्राफ्ट देखें और पुष्टि करें।", "ta-IN": "ஒருமுறை பகிரும் பக்கம் திறந்தது. இடத்தைப் பகிர்வதற்கு முன் வரைவைப் பார்த்து உறுதிப்படுத்தவும்.", "kn-IN": "ಒಮ್ಮೆ ಮಾತ್ರ ಹಂಚುವ ಪುಟ ತೆರೆದಿದೆ. ಸ್ಥಳ ಹಂಚುವ ಮೊದಲು ಕರಡನ್ನು ಪರಿಶೀಲಿಸಿ ದೃಢೀಕರಿಸಿ.", "ml-IN": "ഒറ്റത്തവണ പങ്കിടൽ പേജ് തുറന്നു. സ്ഥലം പങ്കിടുന്നതിന് മുമ്പ് കരട് പരിശോധിച്ച് സ്ഥിരീകരിക്കൂ." },
      };
      return emergencyResponses[action.id]?.[language] || `${definition.label} opened.`;
    }
    if (action.id === "navigateBack") { router.back(); return "Went back."; }
    if (action.id === "changeAssistantLanguage") {
      const next = String(action.entities.language || "en-IN") as Language;
      setLanguage(next); contextRef.current.language = next;
      return STRINGS[next].done;
    }
    if (action.id === "stopSpeaking") { window.speechSynthesis?.cancel(); setPhase("idle"); return "Speech stopped."; }
    if (action.id === "muteVoice") { setMuted(true); window.speechSynthesis?.cancel(); return "Voice responses muted."; }
    if (action.id === "unmuteVoice") { setMuted(false); return "Voice responses unmuted."; }
    if (action.id === "repeatResponse") return contextRef.current.lastResponse || "There is no previous response to repeat.";
    if (action.id === "newConversation") { contextRef.current = { language, resultIds: [] }; setMessages([]); return "Started a new assistant conversation."; }
    if (action.id === "cancelTask") { recognitionRef.current?.stop(); window.speechSynthesis?.cancel(); setPhase("idle"); return "Cancelled the current assistant task."; }
    if (action.id === "showSupportedCommands") return `There are ${INTENT_REGISTRY.filter((item) => item.available).length} connected actions in the registry. Try navigation, hospital search and filtering, comparison, referral form opening, or role-authorized hospital and admin dashboards. Other catalog actions are explicitly marked unavailable.`;
    if (["compareTwoHospitals", "compareMultipleHospitals"].includes(action.id)) {
      if (pathname !== "/find-care/results") {
        if (localStorage.getItem("careRouteAssistantCompare") === "true") return "Comparison will open when the hospital results load.";
        return "Find hospitals first, then ask me to compare the current results.";
      }
      window.dispatchEvent(new CustomEvent("care-route-assistant", { detail: { type: "compareHospitals" } })); return "Opened the comparison for current results.";
    }
    if (["openFirstHospital", "openHospitalPosition", "openHospitalName"].includes(action.id)) {
      const ids = JSON.parse(localStorage.getItem("careRouteAssistantResultIds") || "[]") as string[];
      const position = Number(action.entities.position || 1);
      const hospitalId = ids[Math.max(0, Math.min(ids.length - 1, position - 1))];
      if (!hospitalId) return "I don’t have current hospital results. Find care first.";
      router.push(`/hospitals/${hospitalId}`); return `Opened result ${position}.`;
    }
    if (action.id === "explainRecommendation") {
      if (pathname !== "/find-care/results") return "Find care first so I can explain an actual recommendation.";
      window.dispatchEvent(new CustomEvent("care-route-assistant", { detail: { type: "explainRecommendation" } })); return "Opened the explanation for the current recommendation.";
    }
    if (action.id === "clearHospitalFilters") { localStorage.removeItem("careRequirements"); router.push("/find-care"); return "Cleared care filters."; }
    if (["findNearbyHospitals", "filterRadius", "filterEmergency", "filterICU", "filterCardiology", "filterNeurology", "runHospitalMatching"].includes(action.id)) {
      const old = (() => { try { return JSON.parse(localStorage.getItem("careRequirements") || "{}"); } catch { return {}; } })() as Partial<CareRequirement>;
      const next: CareRequirement = { careType: old.careType || "UNKNOWN", urgency: old.urgency || "UNKNOWN", resources: [...(old.resources || [])], specialists: [...(old.specialists || [])], location: old.location || null, radiusKm: old.radiusKm || 100, accessibilityNeeds: old.accessibilityNeeds || [] };
      const resourceByIntent: Partial<Record<IntentId, string>> = { filterEmergency: "Emergency", filterICU: "ICU", filterCardiology: "Cardiology", filterNeurology: "Neurology" };
      const resource = resourceByIntent[action.id];
      if (resource && !next.resources.some((item) => item.toLowerCase() === resource.toLowerCase())) next.resources.push(resource);
      if (action.id === "filterCardiology" && !next.specialists.includes("Cardiology")) next.specialists.push("Cardiology");
      if (action.id === "filterNeurology" && !next.specialists.includes("Neurology")) next.specialists.push("Neurology");
      if (typeof action.entities.radiusKm === "number") next.radiusKm = action.entities.radiusKm;
      localStorage.setItem("careRequirements", JSON.stringify(next));
      router.push("/find-care/results");
      return `Ran hospital matching with ${[resource, typeof action.entities.radiusKm === "number" ? `${action.entities.radiusKm} km` : undefined].filter(Boolean).join(" and ") || "current requirements"}. Hospital capacity shown by this demo is simulated.`;
    }
    return null;
  };

  const submit = (text: string) => {
    const trimmed = text.trim(); if (!trimmed) return;
    setMessages((prev) => [...prev, { role: "user", text: trimmed }]); setTranscript(""); setPhase("processing");
    if (/\b(emergency|can't breathe|cannot breathe|chest pain|unconscious)\b|అత్యవసర|శ్వాస తీసుకోలేను|ఛాతి నొప్పి|आपातकाल|सांस नहीं|மூச்சு|ಉಸಿರಾಡಲು|ശ്വാസം/i.test(trimmed)) {
      const emergencyText = language === "te-IN" ? "ఇది అత్యవసర పరిస్థితి కావచ్చు. వెంటనే స్థానిక అత్యవసర సేవలకు కాల్ చేయండి లేదా సమీప అత్యవసర విభాగానికి వెళ్లండి. CARE ROUTE అత్యవసర సహాయాన్ని ఆలస్యం చేయకూడదు." : language === "hi-IN" ? "यह आपात स्थिति हो सकती है। तुरंत स्थानीय आपातकालीन सेवाओं को कॉल करें या नज़दीकी आपातकालीन विभाग जाएँ। CARE ROUTE से मदद लेने में देरी न करें।" : "This may be an emergency. Contact local emergency services now or go to the nearest emergency department. Do not delay urgent care to use CARE ROUTE.";
      respond(emergencyText); return;
    }
    window.setTimeout(() => { void (async () => {
      contextRef.current.lastQuery = trimmed;
      contextRef.current.resultIds = JSON.parse(localStorage.getItem("careRouteAssistantResultIds") || "[]") as string[];
      let actions: PlannedIntent[] = [];
      let responseLanguage = language;
      let clarification: string | undefined;
      try {
        const response = await fetch("/api/assistant/plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: trimmed, language, pathname }) });
        if (response.ok) {
          const planned = await response.json() as { enabled?: boolean; actions?: PlannedIntent[]; language?: Language; clarification?: string };
          if (planned.enabled && planned.actions?.length) { actions = planned.actions; responseLanguage = planned.language || language; }
          else clarification = planned.clarification;
        }
      } catch { /* deterministic resolver is the offline fallback */ }
      if (!actions.length && !clarification) {
        const plan = resolveIntent(trimmed, contextRef.current);
        actions = plan.actions;
        clarification = plan.clarification;
        responseLanguage = plan.detectedLanguage as Language;
      }
      if (clarification) { respond(clarification); return; }
      if (pathname !== "/find-care/results" && actions.length > 1 && actions.some((action) => ["compareTwoHospitals", "compareMultipleHospitals"].includes(action.id)) && actions.some((action) => ["findNearbyHospitals", "filterRadius", "filterEmergency", "filterICU", "filterCardiology", "filterNeurology", "runHospitalMatching"].includes(action.id))) localStorage.setItem("careRouteAssistantCompare", "true");
      const outputs = actions.map(executeIntent).filter(Boolean);
      const response = outputs.join(" ") || "I could not complete that action.";
      contextRef.current.lastResponse = response;
      contextRef.current.language = responseLanguage;
      if (responseLanguage !== language) setLanguage(responseLanguage);
      respond(response);
    })(); }, 0);
  };

  const startListening = () => {
    const host = window as Window & { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
    const Constructor = host.SpeechRecognition || host.webkitSpeechRecognition;
    if (!Constructor) { setPhase("error"); respond(strings.unavailable); return; }
    try {
      const recognition = new Constructor(); recognition.lang = language; recognition.continuous = false; recognition.interimResults = true;
      recognition.onresult = (event) => {
        let finalText = ""; let live = "";
        for (let i = event.resultIndex; i < event.results.length; i++) { const part = event.results[i][0].transcript; if (event.results[i].isFinal) finalText += part; else live += part; }
        setTranscript(finalText || live);
        if (finalText.trim()) submit(finalText);
      };
      recognition.onerror = () => { setPhase("error"); setTranscript(""); };
      recognition.onend = () => { recognitionRef.current = null; setPhase((current) => current === "listening" ? "idle" : current); };
      recognitionRef.current = recognition; setPhase("listening"); recognition.start();
    } catch { setPhase("error"); respond(strings.unavailable); }
  };

  return <div className="fixed bottom-5 right-5 z-[90] font-sans">
    {open && <section className="mb-3 flex h-[min(590px,78vh)] w-[min(390px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-[var(--cr-border)] bg-white shadow-2xl" aria-label="CARE ROUTE voice assistant">
      <header className="flex items-center justify-between border-b border-[var(--cr-border)] bg-[var(--cr-background)] px-4 py-3">
        <div className="flex items-center gap-2"><span className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--cr-primary)] text-white"><Bot size={18}/></span><div><p className="text-sm font-semibold text-[var(--cr-deep-text)]">CARE ROUTE assistant</p><p className="text-[11px] text-[var(--cr-muted)]">{phase === "listening" ? strings.listening : phase === "processing" ? strings.processing : phase === "error" ? "Voice unavailable" : "Ready when you are"}</p></div></div>
        <button type="button" onClick={() => setOpen(false)} className="rounded p-1 text-[var(--cr-muted)] hover:bg-white" aria-label="Close assistant"><X size={18}/></button>
      </header>
      <div className="flex items-center gap-2 border-b border-[var(--cr-border)] px-4 py-2"><label htmlFor="assistant-language" className="text-xs text-[var(--cr-muted)]">Language</label><select id="assistant-language" value={language} onChange={(e) => { const next = e.target.value as Language; setLanguage(next); contextRef.current.language = next; }} className="rounded border border-[var(--cr-border)] bg-white px-2 py-1 text-xs text-[var(--cr-deep-text)]">{LANGUAGES.map((item) => <option key={item.code} value={item.code}>{item.native} · {item.name}</option>)}</select><button type="button" onClick={() => { setMuted(!muted); if (!muted) window.speechSynthesis?.cancel(); }} className="ml-auto rounded p-1.5 text-[var(--cr-muted)] hover:bg-[var(--cr-background)]" aria-label={muted ? "Unmute speech" : "Mute speech"}>{muted ? <VolumeX size={16}/> : <Volume2 size={16}/>}</button></div>
      <p className="border-b border-[var(--cr-border)] px-4 py-1.5 text-[10px] text-[var(--cr-muted)]">Browser speech support varies by language · Demo network capacity is simulated</p>
      <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-white p-4" aria-live="polite">{messages.map((message, i) => <p key={`${i}-${message.role}`} className={`max-w-[88%] whitespace-pre-wrap rounded-xl px-3 py-2 text-sm ${message.role === "assistant" ? "bg-[var(--cr-background)] text-[var(--cr-deep-text)]" : "ml-auto bg-[var(--cr-primary)] text-white"}`}>{message.text}</p>)}{transcript && <p className="ml-auto max-w-[88%] rounded-xl border border-dashed border-[var(--cr-primary)] px-3 py-2 text-sm text-[var(--cr-deep-text)]">{transcript}<span className="ml-1 animate-pulse">▍</span></p>}{phase === "listening" && <div className="flex h-7 items-center justify-center gap-1" aria-label="Listening waveform">{[0,1,2,3,4,5,6,7,8].map((n) => <span key={n} className="w-1 rounded-full bg-[var(--cr-primary)] animate-pulse" style={{ height: `${8 + (n % 4) * 4}px`, animationDelay: `${n * 80}ms` }}/>)}</div>}</div>
      <div className="border-t border-[var(--cr-border)] p-3"><p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--cr-muted)]">{strings.suggestions}</p><div className="mb-3 flex gap-1.5 overflow-x-auto pb-1">{suggestions.map((suggestion) => <button key={suggestion} type="button" onClick={() => submit(suggestion)} className="shrink-0 rounded-full border border-[var(--cr-border)] px-2.5 py-1.5 text-[10px] text-[var(--cr-deep-text)] hover:border-[var(--cr-primary)]">{suggestion}</button>)}</div><form onSubmit={(e) => { e.preventDefault(); submit(draft); setDraft(""); }} className="flex items-center gap-2"><input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={strings.placeholder} aria-label={strings.typed} className="min-w-0 flex-1 rounded-lg border border-[var(--cr-border)] px-3 py-2 text-sm outline-none focus:border-[var(--cr-primary)]"/><button type="submit" disabled={!draft.trim()} className="rounded-lg bg-[var(--cr-primary)] p-2 text-white disabled:opacity-50" aria-label="Send request"><Send size={16}/></button><button type="button" onClick={() => phase === "listening" ? recognitionRef.current?.stop() : startListening()} className={`rounded-lg p-2 text-white ${phase === "listening" ? "bg-red-600" : "bg-[var(--cr-deep-text)]"}`} aria-label={phase === "listening" ? "Stop listening" : strings.listen}>{phase === "listening" ? <MicOff size={16}/> : <Mic size={16}/>}</button></form></div>
    </section>}
    <button type="button" onClick={() => setOpen((value) => !value)} className="ml-auto flex h-14 w-14 items-center justify-center rounded-full border border-white/30 bg-[var(--cr-primary)] text-white shadow-lg transition-transform hover:scale-105 focus:outline-none focus:ring-4 focus:ring-[var(--cr-primary)]/25" aria-label={open ? "Close CARE ROUTE assistant" : "Open CARE ROUTE assistant"}>{open ? <X size={21}/> : phase === "listening" ? <span className="relative"><Mic size={21}/><span className="absolute -inset-2 animate-ping rounded-full border border-white/60"/></span> : <Mic size={21}/>}</button>
  </div>;
}
