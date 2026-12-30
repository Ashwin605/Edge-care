import { findIntent, type IntentId } from "./registry";

export interface AssistantContext {
  language: string;
  lastIntent?: IntentId;
  resultIds: string[];
  lastResponse?: string;
  lastQuery?: string;
}
export interface PlannedIntent { id: IntentId; confidence: number; entities: Record<string, string | number | boolean>; source: string }
export interface IntentPlan { actions: PlannedIntent[]; clarification?: string; detectedLanguage: string }

type Rule = { id: IntentId; phrases: readonly string[]; entities?: (text: string) => Record<string, string | number | boolean> };
const radiusEntity = (text: string): Record<string, string | number | boolean> => {
  const match = text.match(/(?:within|under|less than|లోపు|దూరం|के अंदर|से कम|கிமீ|ಕಿಮೀ|കിമീ)?\s*(\d{1,3})\s*(?:km|kilomet(?:er|re)s?|కిమీ|కిలోమీటర్ల?|किमी|किलोमीटर|கிலோமீட்டர்|கிமீ|ಕಿಲೋಮೀಟರ್|ಕಿಮೀ|കിലോമീറ്റർ|കിമീ)/i);
  return match ? { radiusKm: Number(match[1]) } : {};
};
const rules: Rule[] = [
  { id: "openHome", phrases: ["home page", "open home", "go home", "మొదటి పేజీ", "మొదటి పేజీకి వెళ్లు", "ghar jao", "मुख्य पृष्ठ", "முகப்பு", "ಮುಖಪುಟ", "ഹോം പേജ്"] },
  { id: "openExplore", phrases: ["explore page", "open explore", "explore care", "explore page chupinchu", "देखभाल देखें", "ஆராயுங்கள்", "ಅನ್ವೇಷಿಸಿ", "പര്യവേക്ഷിക്കുക"] },
  { id: "openFindCare", phrases: ["find care page", "open find care", "find care", "care vetuku", "చికిత్స వెతుకు", "देखभाल खोजो", "தேடல்", "ಆರೈಕೆ ಹುಡುಕಿ", "പരിചരണം തിരയുക"] },
  { id: "openHospitalNetwork", phrases: ["hospital network", "referrer network", "ఆసుపత్రి నెట్‌వర్క్", "hospital network open chey", "अस्पताल नेटवर्क", "மருத்துவமனை வலையமைப்பு", "ಆಸ್ಪತ್ರೆ ಜಾಲ", "ആശുപത്രി ശൃംഖല"] },
  { id: "openReferrals", phrases: ["open referrals", "my referrals", "referrals page", "naa referrals", "నా రిఫరల్స్", "मेरे रेफरल", "பரிந்துரைகள்", "ರೆಫರಲ್‌ಗಳು", "റഫറലുകൾ"] },
  { id: "openReferralHistory", phrases: ["referral history", "past referrals", "రిఫరల్ చరిత్ర", "పాత రిఫరల్స్", "रेफरल इतिहास", "பரிந்துரை வரலாறு", "ರೆಫರಲ್ ಇತಿಹಾಸ", "റഫറൽ ചരിത്രം"] },
  { id: "openProfile", phrases: ["open profile", "my profile", "profile chupinchu", "నా ప్రొఫైల్", "मेरी प्रोफ़ाइल", "சுயவிவரம்", "ನನ್ನ ಪ್ರೊಫೈಲ್", "എന്റെ പ്രൊഫൈൽ"] },
  { id: "openSettings", phrases: ["open settings", "settings page", "సెట్టింగ్స్ తెరువు", "सेटिंग खोलो", "அமைப்புகள்", "ಸೆಟ್ಟಿಂಗ್ ತೆರೆಯಿರಿ", "ക്രമീകരണങ്ങൾ"] },
  { id: "openHelp", phrases: ["open help", "help page", "సహాయం", "मदद", "உதவி", "ಸಹಾಯ", "സഹായം"] },
  { id: "navigateBack", phrases: ["go back", "back page", "వెనక్కి వెళ్లు", "వెనక్కి", "वापस जाओ", "பின்னால் செல்", "ಹಿಂದಕ್ಕೆ ಹೋಗಿ", "തിരികെ പോകുക"] },
  { id: "clearHospitalFilters", phrases: ["clear filters", "reset filters", "filters clear chey", "ఫిల్టర్లు తీసేయి", "फ़िल्टर हटाओ", "வடிகட்டிகளை அழி", "ಫಿಲ್ಟರ್ ತೆರವು", "ഫിൽട്ടർ മായ്ക്കുക"] },
  { id: "findNearbyHospitals", phrases: ["nearby hospitals", "hospitals near me", "find hospitals near", "near lo hospitals chupinchu", "naaku daggaralo hospitals chupinchu", "నా దగ్గర ఆసుపత్రులు చూపించు", "मेरे पास के अस्पताल दिखाओ", "அருகிலுள்ள மருத்துவமனைகள்", "ಹತ್ತಿರದ ಆಸ್ಪತ್ರೆಗಳು", "അടുത്തുള്ള ആശുപത്രികൾ"] },
  { id: "filterRadius", phrases: ["within", "only within", "within a radius", "within radius", "within 20 km", "distance filter", "కిలోమీటర్ల లోపు", "కిమీ లోపు", "इतने किलोमीटर के अंदर", "கிலோமீட்டருக்குள்", "ಕಿಲೋಮೀಟರ್ ಒಳಗೆ", "കിലോമീറ്ററിനുള്ളിൽ"], entities: radiusEntity },
  { id: "filterICU", phrases: ["icu hospitals", "hospital with icu", "icu kavali", "icu unna hospitals", "ఐసియు ఉన్న ఆసుపత్రులు", "आईसीयू अस्पताल", "தீவிர சிகிச்சை மருத்துவமனை", "ಐಸಿಯು ಆಸ್ಪತ್ರೆ", "ഐസിയു ആശുപത്രി"] },
  { id: "filterCardiology", phrases: ["cardiology hospitals", "cardiologist", "heart hospital", "cardiology kavali", "హృదయ వైద్యశాల", "दिल के अस्पताल", "இதய மருத்துவமனை", "ಹೃದ್ರೋಗ ಆಸ್ಪತ್ರೆ", "ഹൃദ്രോഗ ആശുപത്രി"] },
  { id: "filterNeurology", phrases: ["neurology hospitals", "neurologist", "న్యూరాలజీ ఆసుపత్రి", "न्यूरोलॉजी अस्पताल", "நரம்பியல் மருத்துவமனை", "ನರರೋಗ ಆಸ್ಪತ್ರೆ", "ന്യൂറോളജി ആശുപത്രി"] },
  { id: "filterEmergency", phrases: ["emergency hospitals", "emergency facility", "అత్యవసర ఆసుపత్రి", "आपातकालीन अस्पताल", "அவசர மருத்துவமனை", "ತುರ್ತು ಆಸ್ಪತ್ರೆ", "അടിയന്തര ആശുപത്രി"] },
  { id: "compareTwoHospitals", phrases: ["compare hospitals", "compare options", "పోల్చు", "తులన చేయి", "तुलना करो", "ஒப்பிடு", "ಹೋಲಿಸಿ", "താരതമ്യം ചെയ്യൂ"] },
  { id: "openFirstHospital", phrases: ["first hospital", "open first result", "మొదటి ఆసుపత్రి", "మొదటిది తెరువు", "पहला अस्पताल", "முதல் மருத்துவமனை", "ಮೊದಲ ಆಸ್ಪತ್ರೆ", "ആദ്യത്തെ ആശുപത്രി"] },
  { id: "openHospitalPosition", phrases: ["second hospital", "second result", "third hospital", "third result", "రెండవ ఆసుపత్రి", "రెండోది తెరువు", "మూడవ ఆసుపత్రి", "दूसरा अस्पताल", "तीसरा अस्पताल", "இரண்டாவது மருத்துவமனை", "மூன்றாவது மருத்துவமனை", "ಎರಡನೇ ಆಸ್ಪತ್ರೆ", "ಮೂರನೇ ಆಸ್ಪತ್ರೆ", "രണ്ടാമത്തെ ആശുപത്രി", "മൂന്നാമത്തെ ആശുപത്രി"], entities: (text) => ({ position: /third|మూడవ|तीसरा|மூன்றாவது|ಮೂರನೇ|മൂന്നാമത്തെ/.test(text) ? 3 : 2 }) },
  { id: "explainRecommendation", phrases: ["why recommended", "explain recommendation", "why this hospital", "ఎందుకు సిఫారసు", "ఎందుకు సూచించారు", "क्यों सुझाया", "ஏன் பரிந்துரை", "ಏಕೆ ಶಿಫಾರಸು", "എന്തുകൊണ്ട് ശുപാർശ"] },
  { id: "showAlternatives", phrases: ["show alternatives", "other hospitals", "ఇతర ఆసుపత్రులు", "వేరే ఆసుపత్రులు", "विकल्प दिखाओ", "மாற்று மருத்துவமனைகள்", "ಪರ್ಯಾಯ ಆಸ್ಪತ್ರೆಗಳು", "മറ്റ് ആശുപത്രികൾ"] },
  { id: "openReferralCreation", phrases: ["new referral", "open referral form", "referral create", "రిఫరల్ ఫారమ్", "रेफरल बनाओ", "பரிந்துரை உருவாக்கு", "ರೆಫರಲ್ ರಚಿಸಿ", "റഫറൽ തയ്യാറാക്കൂ"] },
  { id: "showCapacitySummary", phrases: ["capacity summary", "hospital capacity", "available capacity", "సామర్థ్యం చూపించు", "क्षमता दिखाओ", "திறன் விவரம்", "ಸಾಮರ್ಥ್ಯ ತೋರಿಸಿ", "ശേഷി കാണിക്കുക"] },
  { id: "showIncomingReferrals", phrases: ["incoming referrals", "referrals received", "వచ్చిన రిఫరల్స్", "आए हुए रेफरल", "பெறப்பட்ட பரிந்துரைகள்", "ಬಂದ ರೆಫರಲ್", "ലഭിച്ച റഫറലുകൾ"] },
  { id: "showNetworkAlerts", phrases: ["network alerts", "show alerts", "నెట్‌వర్క్ హెచ్చరికలు", "नेटवर्क अलर्ट", "எச்சரிக்கைகள்", "ನೆಟ್‌ವರ್ಕ್ ಎಚ್ಚರಿಕೆ", "നെറ്റ്‌വർക്ക് മുന്നറിയിപ്പുകൾ"] },
  { id: "showNetworkAnalytics", phrases: ["network analytics", "network overview", "నెట్‌వర్క్ విశ్లేషణ", "नेटवर्क विश्लेषण", "வலையமைப்பு பகுப்பாய்வு", "ನೆಟ್‌ವರ್ಕ್ ವಿಶ್ಲೇಷಣೆ", "ശൃംഖല വിശകലനം"] },
  { id: "showCapacityRisk", phrases: ["capacity risk", "at risk hospitals", "రిస్క్ ఆసుపత్రులు", "जोखिम वाले अस्पताल", "ஆபத்து மருத்துவமனைகள்", "ಅಪಾಯದ ಆಸ್ಪತ್ರೆಗಳು", "അപകടസാധ്യതയുള്ള ആശുപത്രികൾ"] },
  { id: "prepareJourney", phrases: ["prepare journey", "start journey", "ప్రయాణం సిద్ధం", "यात्रा तैयार", "பயணத்தை தயார்", "ಪ್ರಯಾಣ ಸಿದ್ಧ", "യാത്ര തയ്യാറാക്കുക"] },
  { id: "returnHospitalSearch", phrases: ["back to hospital search", "return to search", "ఆసుపత్రి వెతుకులాటకు తిరిగి", "अस्पताल खोज पर वापस", "மருத்துவமனை தேடலுக்கு", "ಆಸ್ಪತ್ರೆ ಹುಡುಕಾಟಕ್ಕೆ", "ആശുപത്രി തിരച്ചിലിലേക്ക്"] },
  { id: "showSupportedCommands", phrases: ["what can you do", "supported commands", "help commands", "ఏం చేయగలవు", "क्या कर सकते हो", "என்ன செய்ய முடியும்", "ಏನು ಮಾಡಬಹುದು", "എന്തൊക്കെ ചെയ്യാം"] },
  { id: "repeatResponse", phrases: ["repeat that", "say again", "మళ్ళీ చెప్పు", "दोहराओ", "மீண்டும் சொல்", "ಮತ್ತೆ ಹೇಳಿ", "വീണ്ടും പറയൂ"] },
  { id: "stopSpeaking", phrases: ["stop speaking", "stop talking", "ఆపు", "बोलना बंद", "பேசுவதை நிறுத்து", "ಮಾತು ನಿಲ್ಲಿಸಿ", "സംസാരം നിർത്തൂ"] },
  { id: "muteVoice", phrases: ["mute", "mute voice", "voice off", "వాయిస్ ఆపు", "आवाज़ बंद", "குரலை அணை", "ಧ್ವನಿ ಆಫ್", "ശബ്ദം ഓഫ്"] },
  { id: "unmuteVoice", phrases: ["unmute", "voice on", "వాయిస్ ఆన్", "आवाज़ चालू", "குரலை இயக்கு", "ಧ್ವನಿ ಆನ್", "ശബ്ദം ഓൺ"] },
  { id: "cancelTask", phrases: ["cancel task", "cancel that", "పని రద్దు", "रद्द करो", "ரத்து செய்", "ರದ್ದುಮಾಡಿ", "റദ്ദാക്കുക"] },
  { id: "newConversation", phrases: ["new conversation", "start over", "కొత్త సంభాషణ", "नई बातचीत", "புதிய உரையாடல்", "ಹೊಸ ಸಂಭಾಷಣೆ", "പുതിയ സംഭാഷണം"] },
  { id: "changeAssistantLanguage", phrases: ["switch to telugu", "speak telugu", "తెలుగులో మాట్లాడు", "తెలుగు భాష", "हिंदी में बोलो", "தமிழில் பேசு", "ಕನ್ನಡದಲ್ಲಿ ಮಾತಾಡು", "മലയാളത്തിൽ സംസാരിക്കൂ"] },
  { id: "openEmergencyAssistance", phrases: ["open emergency assistance", "open emergency page", "emergency help", " అత్యవసర సహాయం తెరువు", "emergency assistance open chey", "naaku emergency help kavali", "आपातकालीन सहायता खोलो", "मुझे इमरजेंसी मदद चाहिए", "அவசர உதவி திற", "அவசர உதவி வேண்டும்", "ತುರ್ತು ಸಹಾಯ ತೆರೆಯಿರಿ", "ತುರ್ತು ಸಹಾಯ ಬೇಕು", "അടിയന്തര സഹായം തുറക്കൂ", "എനിക്ക് അടിയന്തര സഹായം വേണം"] },
  { id: "showEmergencyContacts", phrases: ["show emergency contacts", "my emergency contacts", "na emergency contacts chupinchu", "నా ఎమర్జెన్సీ కాంటాక్ట్స్ చూపించు", "आपातकालीन संपर्क दिखाओ", "मेरे इमरजेंसी संपर्क", "அவசர தொடர்புகளைக் காட்டு", "ತುರ್ತು ಸಂಪರ್ಕಗಳನ್ನು ತೋರಿಸಿ", "അടിയന്തര കോൺടാക്റ്റുകൾ കാണിക്കൂ"] },
  { id: "callPrimaryEmergencyContact", phrases: ["call my primary emergency contact", "call primary contact", "నా ప్రైమరీ ఎమర్జెన్సీ కాంటాక్ట్‌కు కాల్ చేయి", "నా ముఖ్యమైన ఎమర్జెన్సీ కాంటాక్ట్‌కు ఫోన్ చేయి", "मेरे मुख्य आपातकालीन संपर्क को कॉल करो", "പ്രധാന അടിയന്തര ബന്ധപ്പെടേണ്ടയാളെ വിളിക്കൂ", "ಮುಖ್ಯ ತುರ್ತು ಸಂಪರ್ಕಕ್ಕೆ ಕರೆ ಮಾಡಿ", "முதன்மை அவசர தொடர்புக்கு அழை"] },
  { id: "showAmbulanceNumber", phrases: ["show ambulance number", "ambulance number", "ambulance number chupinchu", "అంబులెన్స్ నంబర్ చూపించు", "एम्बुलेंस नंबर दिखाओ", "ஆம்புலன்ஸ் எண்ணைக் காட்டு", "ಆಂಬುಲೆನ್ಸ್ ಸಂಖ್ಯೆ ತೋರಿಸಿ", "ആംബുലൻസ് നമ്പർ കാണിക്കൂ"] },
  { id: "prepareEmergencyLocationShare", phrases: ["share my location with my family", "share my location with family", "na location family ki share chey", "నా లొకేషన్ ఫ్యామిలీకి షేర్ చేయి", "परिवार के साथ मेरी जगह साझा करो", "குடும்பத்துடன் எனது இடத்தைப் பகிர்", "ನನ್ನ ಸ್ಥಳವನ್ನು ಕುಟುಂಬದೊಂದಿಗೆ ಹಂಚಿಕೊಳ್ಳಿ", "എന്റെ സ്ഥലം കുടുംബവുമായി പങ്കിടൂ"] },
  { id: "showEmergencyInstructions", phrases: ["emergency instructions", "what should i do in an emergency", "అత్యవసర సూచనలు", "आपातकाल में क्या करें", "அவசர வழிமுறைகள்", "ತುರ್ತು ಸೂಚನೆಗಳು", "അടിയന്തര നിർദ്ദേശങ്ങൾ"] },
];

const normalize = (value: string) => value.toLocaleLowerCase().normalize("NFKC").replace(/[.,!?;:]/g, " ").replace(/\s+/g, " ").trim();
function similarity(a: string, b: string): number {
  const x = normalize(a); const y = normalize(b); if (!x || !y) return 0;
  const row = Array.from({ length: y.length + 1 }, (_, i) => i);
  for (let i = 1; i <= x.length; i++) { let prev = row[0]; row[0] = i; for (let j = 1; j <= y.length; j++) { const old = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (x[i - 1] === y[j - 1] ? 0 : 1)); prev = old; } }
  return 1 - row[y.length] / Math.max(x.length, y.length);
}
const langHints: [string, RegExp][] = [["te-IN", /[\u0C00-\u0C7F]|chupinchu|chey|naaku|kavali|unna|vetuku/i], ["hi-IN", /[\u0900-\u097F]|dikhao|karo|mere|chahiye/i], ["ta-IN", /[\u0B80-\u0BFF]|kaattu|seyy|enakku/i], ["kn-IN", /[\u0C80-\u0CFF]|torisi|maadi|nanage/i], ["ml-IN", /[\u0D00-\u0D7F]|kaanikku|cheyyu|enikku/i]];

export function resolveIntent(input: string, context: AssistantContext): IntentPlan {
  const text = normalize(input); const detectedLanguage = langHints.find(([, pattern]) => pattern.test(text))?.[0] || context.language || "en-IN";
  const candidates = rules.map((rule) => {
    const phrase = rule.phrases.reduce((best, item) => text.includes(normalize(item)) && item.length > best.length ? item : best, "");
    const score = phrase ? 1 : Math.max(...rule.phrases.map((item) => similarity(text, item)));
    return { rule, score, phraseLength: phrase.length };
  }).filter(({ score }) => score >= 0.72).sort((a, b) => b.score - a.score || b.phraseLength - a.phraseLength);
  const rule = candidates[0];
  if (!rule) {
    if (/\b(first one|second one|third one)\b/.test(text) && context.resultIds.length) return { detectedLanguage, actions: [{ id: "openHospitalPosition", confidence: 0.92, entities: { position: /third/.test(text) ? 3 : /second/.test(text) ? 2 : 1 }, source: input }] };
    if (/\b(it|this one|that one|same hospital)\b/.test(text) && context.resultIds.length) return { detectedLanguage, actions: [], clarification: "Which displayed hospital do you mean? Say first, second, or give its name." };
    return { detectedLanguage, actions: [], clarification: "I couldn’t identify a supported action. Tell me what you want to do, or ask to see supported commands." };
  }
  const entities: Record<string, string | number | boolean> = { ...radiusEntity(text), ...(rule.rule.entities?.(text) || {}) };
  if (rule.rule.id === "changeAssistantLanguage") {
    const language = /telugu|తెలుగు/.test(text) ? "te-IN" : /hindi|हिंदी/.test(text) ? "hi-IN" : /tamil|தமிழ்/.test(text) ? "ta-IN" : /kannada|ಕನ್ನಡ/.test(text) ? "kn-IN" : /malayalam|മലയാളം/.test(text) ? "ml-IN" : "en-IN";
    entities.language = language;
  }
  const actions: PlannedIntent[] = [{ id: rule.rule.id, confidence: rule.score, entities, source: input }];
  const compare = /\bcompare\b|comparison|పోల్చ|తులన|तुलना|ஒப்பிடு|ಹೋಲಿಸು|താരതമ്യം/.test(text) ? rules.find((candidate) => candidate.id === "compareTwoHospitals") : undefined;
  if (compare && rule.rule.id !== compare.id) actions.push({ id: "compareTwoHospitals", confidence: 0.95, entities: {}, source: input });
  if (rule.score < 0.82) return { detectedLanguage, actions: [], clarification: `Did you mean “${findIntent(rule.rule.id).label}”?` };
  return { detectedLanguage, actions };
}

export function validatePlannedIntent(action: PlannedIntent, role?: string): string | null {
  const def = findIntent(action.id);
  if (!def.available) return `${def.label} is not connected to an available CARE ROUTE function yet.`;
  if (def.permission !== "PUBLIC" && role !== def.permission) return `This action requires the ${def.permission.replace("_", " ").toLowerCase()} role.`;
  for (const [key, type] of Object.entries(def.parameterSchema)) if (action.entities[key] !== undefined && typeof action.entities[key] !== type) return `Invalid ${key} value.`;
  if ("radiusKm" in action.entities && (Number(action.entities.radiusKm) < 1 || Number(action.entities.radiusKm) > 500)) return "Search radius must be between 1 and 500 km.";
  return null;
}

export const getIntentRules = () => rules;
