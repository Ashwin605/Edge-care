import type { EmergencyContact } from "../../types/emergency";

export interface EmergencyContactStore {
  list(userId: string): Promise<EmergencyContact[]>;
  save(userId: string, contacts: EmergencyContact[]): Promise<void>;
}

/** Local demo store. Replace with an authenticated server implementation before production. */
export class BrowserEmergencyContactStore implements EmergencyContactStore {
  private key(userId: string) { return `care_route_emergency_contacts:${encodeURIComponent(userId)}`; }
  async list(userId: string): Promise<EmergencyContact[]> {
    if (typeof window === "undefined") return [];
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(this.key(userId)) || "[]");
      return Array.isArray(parsed) ? parsed.filter(isEmergencyContact) : [];
    } catch { return []; }
  }
  async save(userId: string, contacts: EmergencyContact[]): Promise<void> {
    if (typeof window === "undefined") throw new Error("Contact storage is unavailable in this environment.");
    localStorage.setItem(this.key(userId), JSON.stringify(contacts));
  }
}

function isEmergencyContact(value: unknown): value is EmergencyContact {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<EmergencyContact>;
  return typeof item.id === "string" && typeof item.name === "string" && typeof item.relationship === "string" && typeof item.phone === "string" && Array.isArray(item.preferences) && typeof item.shareJourney === "boolean";
}

export function validateContact(contact: Pick<EmergencyContact, "name" | "relationship" | "phone" | "email">): string | null {
  if (contact.name.trim().length < 2) return "Enter the contact’s name.";
  if (!contact.relationship.trim()) return "Enter the relationship.";
  const digits = contact.phone.replace(/\D/g, "");
  if (!/^\+?[\d()\s.-]+$/.test(contact.phone) || digits.length < 7 || digits.length > 15) return "Enter a valid phone number with 7 to 15 digits.";
  if (contact.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email)) return "Enter a valid email address or leave it blank.";
  return null;
}
