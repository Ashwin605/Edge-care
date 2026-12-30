"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, Ambulance, ArrowLeft, Check, CirclePlus, HeartPulse, Mail, MapPin, MessageSquare, Pencil, Phone, ShieldAlert, Trash2, UserRound, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { getActiveJourney } from "@/lib/journeyState";
import { BrowserEmergencyContactStore, validateContact } from "@/lib/emergency/contact-store";
import type { EmergencyContact } from "@/types/emergency";
import { INDIA_EMERGENCY_LINES, OFFICIAL_EMERGENCY_SOURCES } from "@/lib/emergency/directory";

const store = new BrowserEmergencyContactStore();
const LINE_ICONS = { "national-emergency": ShieldAlert, "ambulance-108": Ambulance, "ambulance-102": HeartPulse } as const;

const MESSAGE: Record<string, (info: { location: string; destination: string; journey: string; eta: string; referral: string }) => string> = {
  "en-IN": (d) => `I need urgent assistance. My current location is ${d.location}.${d.destination ? ` My destination is ${d.destination}.` : ""}${d.journey ? ` Journey status: ${d.journey}.` : ""}${d.eta ? ` Estimated arrival: ${d.eta}.` : ""}${d.referral ? ` Referral reference: ${d.referral}.` : ""} Please contact me.`,
  "te-IN": (d) => `నాకు అత్యవసర సహాయం కావాలి. నా ప్రస్తుత స్థానం: ${d.location}.${d.destination ? ` నా గమ్యం: ${d.destination}.` : ""}${d.journey ? ` ప్రయాణ స్థితి: ${d.journey}.` : ""}${d.eta ? ` అంచనా రాక సమయం: ${d.eta}.` : ""}${d.referral ? ` రిఫరల్ సూచన: ${d.referral}.` : ""} దయచేసి నన్ను సంప్రదించండి.`,
  "hi-IN": (d) => `मुझे तुरंत सहायता चाहिए। मेरी वर्तमान जगह: ${d.location}.${d.destination ? ` मेरा गंतव्य: ${d.destination}.` : ""}${d.journey ? ` यात्रा स्थिति: ${d.journey}.` : ""}${d.eta ? ` अनुमानित आगमन: ${d.eta}.` : ""}${d.referral ? ` रेफरल संदर्भ: ${d.referral}.` : ""} कृपया मुझसे संपर्क करें।`,
  "ta-IN": (d) => `எனக்கு அவசர உதவி தேவை. எனது தற்போதைய இடம்: ${d.location}.${d.destination ? ` எனது இலக்கு: ${d.destination}.` : ""}${d.journey ? ` பயண நிலை: ${d.journey}.` : ""}${d.eta ? ` வருகை நேர மதிப்பீடு: ${d.eta}.` : ""}${d.referral ? ` பரிந்துரை குறிப்பு: ${d.referral}.` : ""} தயவுசெய்து என்னை தொடர்பு கொள்ளுங்கள்.`,
  "kn-IN": (d) => `ನನಗೆ ತುರ್ತು ಸಹಾಯ ಬೇಕು. ನನ್ನ ಪ್ರಸ್ತುತ ಸ್ಥಳ: ${d.location}.${d.destination ? ` ನನ್ನ ಗಮ್ಯಸ್ಥಾನ: ${d.destination}.` : ""}${d.journey ? ` ಪ್ರಯಾಣದ ಸ್ಥಿತಿ: ${d.journey}.` : ""}${d.eta ? ` ಅಂದಾಜು ಆಗಮನ: ${d.eta}.` : ""}${d.referral ? ` ರೆಫರಲ್ ಉಲ್ಲೇಖ: ${d.referral}.` : ""} ದಯವಿಟ್ಟು ನನ್ನನ್ನು ಸಂಪರ್ಕಿಸಿ.`,
  "ml-IN": (d) => `എനിക്ക് അടിയന്തര സഹായം വേണം. എന്റെ നിലവിലെ സ്ഥലം: ${d.location}.${d.destination ? ` എന്റെ ലക്ഷ്യസ്ഥാനം: ${d.destination}.` : ""}${d.journey ? ` യാത്രാ നില: ${d.journey}.` : ""}${d.eta ? ` കണക്കാക്കിയ എത്തിച്ചേരൽ: ${d.eta}.` : ""}${d.referral ? ` റഫറൽ വിവരം: ${d.referral}.` : ""} ദയവായി എന്നെ ബന്ധപ്പെടുക.`,
};

type FormState = { name: string; relationship: string; phone: string; email: string; preferences: EmergencyContact["preferences"]; shareJourney: boolean };
const EMPTY_FORM: FormState = { name: "", relationship: "", phone: "", email: "", preferences: ["call", "sms"], shareJourney: false };
const languageNames: Record<string, string> = { "en-IN": "English", "te-IN": "తెలుగు", "hi-IN": "हिन्दी", "ta-IN": "தமிழ்", "kn-IN": "ಕನ್ನಡ", "ml-IN": "മലയാളം" };

export default function EmergencyCenter() {
  const { user, isAuthenticated } = useAuth();
  const searchParams = useSearchParams();
  const [contacts, setContacts] = useState<EmergencyContact[]>([]);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [region, setRegion] = useState("");
  const [country, setCountry] = useState("IN");
  const [language, setLanguage] = useState("en-IN");
  const [includeLocation, setIncludeLocation] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [message, setMessage] = useState("");
  const [shareContact, setShareContact] = useState("");
  const [confirm, setConfirm] = useState<"call" | "share" | null>(null);
  const journey = useMemo(() => typeof window === "undefined" ? null : getActiveJourney(), []);

  useEffect(() => {
    let active = true;
    const pending = user?.id && isAuthenticated ? store.list(user.id) : Promise.resolve([] as EmergencyContact[]);
    void pending.then((items) => { if (active) setContacts(items); });
    return () => { active = false; };
  }, [user, isAuthenticated]);
  useEffect(() => {
    const intent = searchParams.get("intent");
    const timer = window.setTimeout(() => {
      if (intent === "call-primary") {
        if (!isAuthenticated) { setNotice("Sign in to access your saved primary emergency contact. Official emergency numbers are ready above."); return; }
        const primary = contacts.find((contact) => contact.isPrimary);
        if (!primary) { setNotice("No primary emergency contact is saved. Add one first, or call an official emergency number above."); return; }
        setShareContact(primary.id); setConfirm("call"); return;
      }
      if (intent === "share-location") setNotice("Review your contacts, then choose Prepare message to request location and review the draft.");
    }, 0);
    return () => window.clearTimeout(timer);
  }, [searchParams, contacts, isAuthenticated]);

  const saveContacts = async (next: EmergencyContact[]) => {
    if (!user?.id) return;
    setContacts(next);
    try { await store.save(user.id, next); }
    catch { setNotice("Could not save contacts in this browser. No contact was sent."); if (user?.id) setContacts(await store.list(user.id)); }
  };
  const openAdd = () => { setEditingId(null); setForm(EMPTY_FORM); setFormOpen(true); };
  const openEdit = (contact: EmergencyContact) => { setEditingId(contact.id); setForm({ name: contact.name, relationship: contact.relationship, phone: contact.phone, email: contact.email || "", preferences: contact.preferences, shareJourney: contact.shareJourney }); setFormOpen(true); };
  const submitContact = async (event: React.FormEvent) => {
    event.preventDefault();
    const error = validateContact(form);
    if (error) { setNotice(error); return; }
    const contact: EmergencyContact = { ...form, id: editingId || (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `contact-${Date.now()}`), email: form.email.trim() || undefined, isPrimary: editingId ? !!contacts.find((item) => item.id === editingId)?.isPrimary : contacts.length === 0, updatedAt: new Date().toISOString() };
    await saveContacts(editingId ? contacts.map((item) => item.id === editingId ? contact : item) : [...contacts, contact]);
    setFormOpen(false); setNotice("Emergency contact saved on this device.");
  };
  const setPrimary = async (id: string) => { await saveContacts(contacts.map((item) => ({ ...item, isPrimary: item.id === id }))); setNotice("Primary contact updated."); };
  const deleteContact = async (id: string) => { const next = contacts.filter((item) => item.id !== id); if (next.length && !next.some((item) => item.isPrimary)) next[0] = { ...next[0], isPrimary: true }; await saveContacts(next); setNotice("Contact removed from this device."); };

  const prepareShare = () => {
    setNotice("");
    if (!shareContact) { setNotice("Choose a trusted contact first."); return; }
    if (includeLocation && !navigator.geolocation) { setNotice("This browser cannot provide location. You can prepare a message without it."); setIncludeLocation(false); }
    if (includeLocation && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition((position) => {
        const point = { lat: position.coords.latitude, lng: position.coords.longitude };
        setCoords(point); buildMessage(point);
      }, () => { setCoords(null); setIncludeLocation(false); buildMessage(null); setNotice("Location permission was denied or unavailable. The draft was prepared without location."); }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
    } else { setCoords(null); buildMessage(null); }
  };
  const buildMessage = (point: { lat: number; lng: number } | null) => {
    const location = point ? `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : "not included";
    const canShareJourney = contacts.find((contact) => contact.id === shareContact)?.shareJourney === true;
    const info = { location, destination: canShareJourney ? journey?.recommendationSnapshot?.hospital?.name || "" : "", journey: canShareJourney && journey ? `${journey.status} (CARE ROUTE demo journey)` : "", eta: canShareJourney && journey ? `${journey.currentEta} minutes (estimate)` : "", referral: canShareJourney ? journey?.referralId || "" : "" };
    setMessage((MESSAGE[language] || MESSAGE["en-IN"])(info));
    setConfirm("share");
  };
  const selectedContact = contacts.find((contact) => contact.id === shareContact);
  const confirmShare = async () => {
    if (!selectedContact || !message) return;
    setConfirm(null);
    if (navigator.share) {
      try { await navigator.share({ title: "CARE ROUTE emergency message", text: message }); setNotice("The device share sheet opened. CARE ROUTE cannot tell whether the message was sent."); }
      catch (error) { if (error instanceof DOMException && error.name === "AbortError") setNotice("Sharing cancelled. Nothing was sent by CARE ROUTE."); else setNotice("The share sheet was unavailable. You can use the SMS draft option."); }
      return;
    }
    setNotice("Use the SMS draft button. The message is not sent automatically.");
  };

  return <div className="min-h-screen bg-[var(--cr-background)] text-[var(--cr-deep-text)]">
    <header className="border-b border-[var(--cr-border)] bg-white px-4 py-4 sm:px-8"><div className="mx-auto flex max-w-5xl items-center justify-between"><Link href="/care" className="inline-flex items-center gap-2 text-sm text-[var(--cr-muted)] hover:text-[var(--cr-primary)]"><ArrowLeft size={17}/> Patient home</Link><label className="flex items-center gap-2 text-xs text-[var(--cr-muted)]">Response language <select value={language} onChange={(event) => setLanguage(event.target.value)} className="rounded-md border border-[var(--cr-border)] bg-white px-2 py-1.5 text-sm text-[var(--cr-deep-text)]">{Object.entries(languageNames).map(([code, name]) => <option key={code} value={code}>{name}</option>)}</select></label></div></header>
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 pb-24 sm:px-8">
      <Link href="/emergency/guard" className="block rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-semibold text-red-900">CARE GUARD · Experimental foreground crash monitoring and synthetic demo →</Link>
      <section className="rounded-2xl border border-red-200 bg-white p-5 shadow-sm sm:p-7" aria-labelledby="emergency-title"><div className="flex gap-4"><div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-700"><AlertTriangle size={25}/></div><div><p className="text-xs font-bold uppercase tracking-[0.16em] text-red-700">Emergency assistance · {country === "IN" ? "India" : "not configured"}</p><h1 id="emergency-title" className="mt-1 text-2xl font-semibold">Get help now</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-[var(--cr-muted)]">If someone is in immediate danger, contact emergency services directly. CARE ROUTE does not dispatch an ambulance and does not replace official emergency services.</p></div></div>
        {country === "IN" ? <div className="mt-5 grid gap-3 md:grid-cols-3">{INDIA_EMERGENCY_LINES.map((line) => { const Icon = LINE_ICONS[line.id]; return <div key={line.number} className="rounded-xl border border-[var(--cr-border)] p-4"><div className="flex items-center gap-2 text-[var(--cr-primary)]"><Icon size={18}/><h2 className="text-sm font-semibold text-[var(--cr-deep-text)]">{line.title}</h2></div><p className="my-2 text-xs leading-relaxed text-[var(--cr-muted)]">{line.note}</p><a href={`tel:${line.number}`} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-red-700 px-4 font-semibold text-white hover:bg-red-800 focus:outline-none focus:ring-4 focus:ring-red-200" aria-label={`Call ${line.title}, ${line.number}`}><Phone size={17}/> Call {line.number}</a></div>; })}</div> : <p className="mt-5 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">No emergency number has been verified for the selected country. CARE ROUTE will not guess a number. Use your local official emergency service.</p>}
        <details className="mt-4 rounded-xl bg-[var(--cr-background)] px-4 py-3"><summary className="cursor-pointer text-sm font-semibold">Country and region</summary><label className="mt-3 block text-xs font-medium text-[var(--cr-muted)]">Country<select value={country} onChange={(event) => setCountry(event.target.value)} className="mt-1 block min-h-10 w-full rounded-md border border-[var(--cr-border)] bg-white px-3 text-sm text-[var(--cr-deep-text)]"><option value="IN">India (official numbers listed)</option><option value="OTHER">Other country / not configured</option></select></label><label className="mt-3 block text-xs font-medium text-[var(--cr-muted)]">Your state or region (optional)<input value={region} onChange={(event) => setRegion(event.target.value)} placeholder="Enter your state or region" className="mt-1 block min-h-10 w-full rounded-md border border-[var(--cr-border)] bg-white px-3 text-sm text-[var(--cr-deep-text)]"/></label><p className="mt-2 text-xs text-[var(--cr-muted)]">Only national India numbers are listed. Local ambulance availability varies. No regional number or hospital phone number is shown unless it can be verified from an official source.</p></details>
      </section>

      <section className="rounded-2xl border border-[var(--cr-border)] bg-white p-5 shadow-sm sm:p-7" aria-labelledby="contacts-title"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[0.15em] text-[var(--cr-primary)]">Trusted people</p><h2 id="contacts-title" className="mt-1 text-xl font-semibold">Emergency contacts</h2><p className="mt-1 text-sm text-[var(--cr-muted)]">Personal contacts stay on this device in the current demo. They are not sent a message automatically.</p></div>{isAuthenticated && <button onClick={openAdd} className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-[var(--cr-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--cr-primary-hover)]"><CirclePlus size={17}/> Add contact</button>}</div>
        {!isAuthenticated ? <p className="mt-4 rounded-lg bg-[var(--cr-background)] p-4 text-sm">Sign in to manage personal emergency contacts. Official emergency numbers above are available without signing in.</p> : contacts.length === 0 ? <p className="mt-4 rounded-lg bg-[var(--cr-background)] p-4 text-sm text-[var(--cr-muted)]">No contacts saved yet. Add a trusted person or family doctor.</p> : <div className="mt-4 grid gap-3 sm:grid-cols-2">{contacts.map((contact) => <article key={contact.id} className="rounded-xl border border-[var(--cr-border)] p-4"><div className="flex items-start justify-between gap-2"><div className="flex min-w-0 gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--cr-background)] text-[var(--cr-primary)]"><UserRound size={19}/></span><div className="min-w-0"><h3 className="truncate text-sm font-semibold">{contact.name}</h3><p className="text-xs text-[var(--cr-muted)]">{contact.relationship}</p>{contact.isPrimary && <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800"><Check size={12}/> Primary</span>}</div></div><div className="flex gap-1"><button onClick={() => openEdit(contact)} className="rounded p-2 text-[var(--cr-muted)] hover:bg-[var(--cr-background)]" aria-label={`Edit ${contact.name}`}><Pencil size={15}/></button><button onClick={() => void deleteContact(contact.id)} className="rounded p-2 text-red-700 hover:bg-red-50" aria-label={`Remove ${contact.name}`}><Trash2 size={15}/></button></div></div><p className="mt-3 text-sm">{contact.phone}</p>{contact.email && <p className="text-xs text-[var(--cr-muted)]">{contact.email}</p>}<p className="mt-2 text-[11px] text-[var(--cr-muted)]">Preferences: {contact.preferences.length ? contact.preferences.join(", ") : "none"} · Journey sharing {contact.shareJourney ? "enabled by you" : "off"}</p><div className="mt-3 flex flex-wrap gap-2">{!contact.isPrimary && <button onClick={() => void setPrimary(contact.id)} className="min-h-9 rounded-md border border-[var(--cr-border)] px-3 text-xs font-medium">Set primary</button>}<button onClick={() => { setShareContact(contact.id); setConfirm("call"); }} className="inline-flex min-h-9 items-center gap-1.5 rounded-md bg-red-700 px-3 text-xs font-semibold text-white"><Phone size={14}/> Call contact</button></div></article>)}</div>}
        {contacts.some((item) => /doctor|physician|gp|family/i.test(item.relationship)) && <p className="mt-3 text-xs text-[var(--cr-muted)]">A family doctor is listed among your contacts. CARE ROUTE does not provide or verify doctor contact details.</p>}
      </section>

      <section className="rounded-2xl border border-[var(--cr-border)] bg-white p-5 shadow-sm sm:p-7" aria-labelledby="share-title"><p className="text-xs font-bold uppercase tracking-[0.15em] text-[var(--cr-primary)]">SOS coordination</p><h2 id="share-title" className="mt-1 text-xl font-semibold">Prepare a one-time message</h2><p className="mt-1 text-sm text-[var(--cr-muted)]">Review the draft and choose whether to share it. CARE ROUTE does not send SMS or email and does not create a live tracking link.</p>
        {!isAuthenticated || contacts.length === 0 ? <p className="mt-4 rounded-lg bg-[var(--cr-background)] p-4 text-sm">{!isAuthenticated ? "Sign in and add a trusted contact to prepare a personal message." : "Add an emergency contact before preparing a message."}</p> : <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end"><label className="text-xs font-semibold text-[var(--cr-muted)]">Trusted contact<select value={shareContact} onChange={(event) => setShareContact(event.target.value)} className="mt-1 block min-h-11 w-full rounded-md border border-[var(--cr-border)] bg-white px-3 text-sm text-[var(--cr-deep-text)]"><option value="">Choose a contact</option>{contacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.name} {contact.isPrimary ? "(primary)" : ""}</option>)}</select></label><button onClick={prepareShare} className="min-h-11 rounded-lg bg-[var(--cr-deep-text)] px-4 text-sm font-semibold text-white">Prepare message</button></div>}
        {isAuthenticated && contacts.length > 0 && <label className="mt-3 flex cursor-pointer items-start gap-2 text-sm"><input type="checkbox" checked={includeLocation} onChange={(event) => setIncludeLocation(event.target.checked)} className="mt-1 accent-[var(--cr-primary)]"/><span>Request my current location and include its coordinates in the draft. Location is only requested after I press Prepare message.</span></label>}
        {journey && <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950">Journey details are included only for a contact where you enabled journey sharing. They come from this device’s CARE ROUTE journey state and may be demo data: {journey.recommendationSnapshot.hospital.name}, status {journey.status}, ETA estimate {journey.currentEta} min{journey.referralId ? `, referral ${journey.referralId}` : ""}.</p>}
        {message && <div className="mt-4 rounded-xl border border-[var(--cr-border)] bg-[var(--cr-background)] p-4"><p className="mb-2 text-xs font-bold uppercase text-[var(--cr-muted)]">Draft · review before sharing</p><p className="whitespace-pre-wrap text-sm">{message}</p>{coords && <p className="mt-2 flex items-center gap-1 text-xs text-[var(--cr-muted)]"><MapPin size={13}/> One-time precise coordinates included; no tracking link was created.</p>}<div className="mt-3 flex flex-wrap gap-2"><button onClick={() => setConfirm("share")} className="min-h-10 rounded-md bg-[var(--cr-primary)] px-3 text-sm font-semibold text-white">Review and share</button>{selectedContact && <a href={`sms:${selectedContact.phone}?body=${encodeURIComponent(message)}`} className="inline-flex min-h-10 items-center gap-2 rounded-md border border-[var(--cr-border)] bg-white px-3 text-sm font-semibold"><MessageSquare size={15}/> Open SMS draft</a>}{selectedContact?.email && <a href={`mailto:${selectedContact.email}?subject=${encodeURIComponent("Urgent assistance")}&body=${encodeURIComponent(message)}`} className="inline-flex min-h-10 items-center gap-2 rounded-md border border-[var(--cr-border)] bg-white px-3 text-sm font-semibold"><Mail size={15}/> Open email draft</a>}</div><p className="mt-2 text-xs text-[var(--cr-muted)]">Opening a phone, SMS, email, or device share interface does not mean a call connected or a message was sent.</p></div>}
      </section>

      <section className="rounded-xl border border-[var(--cr-border)] bg-white p-4 text-sm"><h2 className="font-semibold">While contacting help</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--cr-muted)]"><li>Call 112 or the locally available ambulance number directly; do not wait for CARE ROUTE matching.</li><li>Tell the dispatcher your location, callback number, and what help is needed.</li><li>If you can, ask someone nearby to stay with the person needing help.</li><li>CARE ROUTE does not diagnose, dispatch responders, or verify live hospital capacity.</li></ul><div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-[var(--cr-border)] pt-3 text-xs">{OFFICIAL_EMERGENCY_SOURCES.map((source) => <a key={source.href} href={source.href} target="_blank" rel="noreferrer" className="text-[var(--cr-primary)] underline">{source.label} (official source)</a>)}</div></section>
      {notice && <div role="status" aria-live="polite" className="fixed bottom-5 left-1/2 z-[100] flex max-w-[calc(100%-2rem)] -translate-x-1/2 items-center gap-2 rounded-lg bg-[var(--cr-deep-text)] px-4 py-3 text-sm text-white shadow-xl"><span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss notice"><X size={16}/></button></div>}
    </main>

    {formOpen && <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/50 p-4" role="presentation"><form onSubmit={submitContact} className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl" aria-labelledby="contact-form-title"><div className="flex items-center justify-between"><h2 id="contact-form-title" className="text-lg font-semibold">{editingId ? "Edit emergency contact" : "Add emergency contact"}</h2><button type="button" onClick={() => setFormOpen(false)} aria-label="Close form" className="rounded p-2 hover:bg-[var(--cr-background)]"><X size={18}/></button></div><div className="mt-4 grid gap-3"><Field label="Name" value={form.name} onChange={(name) => setForm({ ...form, name })} required/><Field label="Relationship (for example: family doctor)" value={form.relationship} onChange={(relationship) => setForm({ ...form, relationship })} required/><Field label="Phone" value={form.phone} onChange={(phone) => setForm({ ...form, phone })} type="tel" required/><Field label="Email (optional)" value={form.email} onChange={(email) => setForm({ ...form, email })} type="email"/><fieldset className="rounded-lg border border-[var(--cr-border)] p-3"><legend className="px-1 text-xs font-semibold">Communication preferences</legend>{(["call", "sms", "email"] as const).map((preference) => <label key={preference} className="mr-4 inline-flex items-center gap-2 text-sm capitalize"><input type="checkbox" checked={form.preferences.includes(preference)} onChange={(event) => setForm({ ...form, preferences: event.target.checked ? [...form.preferences, preference] : form.preferences.filter((item) => item !== preference) })} className="accent-[var(--cr-primary)]"/>{preference}</label>)}</fieldset><label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={form.shareJourney} onChange={(event) => setForm({ ...form, shareJourney: event.target.checked })} className="mt-1 accent-[var(--cr-primary)]"/><span>Allow CARE ROUTE to prepare journey update drafts for this contact. No automatic messages are sent.</span></label></div><p className="mt-3 text-xs text-[var(--cr-muted)]">Demo storage uses this browser’s local storage. It is not encrypted or synchronized and is not suitable for sensitive production contact data.</p><div className="mt-4 flex justify-end gap-2"><button type="button" onClick={() => setFormOpen(false)} className="min-h-10 rounded-md border border-[var(--cr-border)] px-4 text-sm">Cancel</button><button type="submit" className="min-h-10 rounded-md bg-[var(--cr-primary)] px-4 text-sm font-semibold text-white">Save contact</button></div></form></div>}

    {confirm && <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/55 p-4" role="presentation"><section role="dialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl"><div className="flex items-start gap-3"><span className="rounded-full bg-red-50 p-2 text-red-700"><AlertTriangle size={20}/></span><div><h2 id="confirm-title" className="text-lg font-semibold">{confirm === "call" ? "Call this contact?" : "Share this message?"}</h2><p className="mt-1 text-sm text-[var(--cr-muted)]">{confirm === "call" ? `Your device will open its phone app for ${contacts.find((item) => item.id === shareContact)?.name || contacts.find((item) => item.isPrimary)?.name || "the primary contact"}. CARE ROUTE cannot confirm the call connected.` : `The reviewed message will be offered to ${selectedContact?.name || "your selected contact"} through your device share sheet. It will not be sent by CARE ROUTE.`}</p>{confirm === "share" && message && <p className="mt-3 max-h-40 overflow-auto rounded-lg bg-[var(--cr-background)] p-3 text-xs">{message}</p>}</div></div><div className="mt-5 flex justify-end gap-2"><button onClick={() => setConfirm(null)} className="min-h-10 rounded-md border border-[var(--cr-border)] px-4 text-sm">Cancel</button>{confirm === "call" ? <a onClick={() => setConfirm(null)} href={`tel:${(contacts.find((item) => item.id === shareContact) || contacts.find((item) => item.isPrimary))?.phone || ""}`} className="inline-flex min-h-10 items-center gap-2 rounded-md bg-red-700 px-4 text-sm font-semibold text-white"><Phone size={15}/> Open phone</a> : <button onClick={() => void confirmShare()} className="min-h-10 rounded-md bg-[var(--cr-primary)] px-4 text-sm font-semibold text-white">Continue to device sharing</button>}</div><p className="mt-3 text-[11px] text-[var(--cr-muted)]">No call or message is marked as completed by CARE ROUTE.</p></section></div>}
  </div>;
}

function Field({ label, value, onChange, type = "text", required = false }: { label: string; value: string; onChange: (value: string) => void; type?: string; required?: boolean }) {
  return <label className="text-xs font-semibold text-[var(--cr-muted)]">{label}<input type={type} value={value} onChange={(event) => onChange(event.target.value)} required={required} className="mt-1 block min-h-11 w-full rounded-md border border-[var(--cr-border)] px-3 text-sm text-[var(--cr-deep-text)] outline-none focus:border-[var(--cr-primary)]"/></label>;
}
