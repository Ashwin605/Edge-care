export type ContactPreference = "call" | "sms" | "email";

export interface EmergencyContact {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  email?: string;
  isPrimary: boolean;
  preferences: ContactPreference[];
  shareJourney: boolean;
  updatedAt: string;
}
