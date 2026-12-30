export interface EmergencyLine {
  id: "national-emergency" | "ambulance-108" | "ambulance-102";
  title: string;
  number: string;
  note: string;
}

/** Verified official India entries; no local hospital numbers are inferred. */
export const INDIA_EMERGENCY_LINES: readonly EmergencyLine[] = [
  { id: "national-emergency", title: "National emergency response", number: "112", note: "Police, fire and emergency medical assistance. India-wide integrated emergency number." },
  { id: "ambulance-108", title: "Ambulance service", number: "108", note: "Emergency ambulance service. Availability and dispatch arrangements vary by state." },
  { id: "ambulance-102", title: "National ambulance service", number: "102", note: "National ambulance service number; local service scope varies by state." },
];

export const OFFICIAL_EMERGENCY_SOURCES = [
  { label: "Government of India helpline directory", href: "https://www.india.gov.in/directory/helpline" },
  { label: "Ministry of Health and Family Welfare ambulance-service report", href: "https://mohfw.gov.in/sites/default/files/Annual%20Report%202023%2024%20DoHFW%20English_0.pdf" },
] as const;
