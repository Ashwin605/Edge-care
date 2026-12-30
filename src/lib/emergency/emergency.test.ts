import test from "node:test";
import assert from "node:assert/strict";
import { BrowserEmergencyContactStore, validateContact } from "./contact-store";
import { INDIA_EMERGENCY_LINES } from "./directory";
import type { EmergencyContact } from "../../types/emergency";

test("only the verified India national emergency and ambulance numbers are listed", () => {
  assert.deepEqual(INDIA_EMERGENCY_LINES.map((line) => line.number), ["112", "108", "102"]);
  assert.ok(INDIA_EMERGENCY_LINES.every((line) => line.note.length > 20));
});

test("contact validation accepts a phone and optional email and rejects invalid values", () => {
  assert.equal(validateContact({ name: "Asha Rao", relationship: "Family", phone: "+91 98765 43210", email: "asha@example.org" }), null);
  assert.match(validateContact({ name: "A", relationship: "Family", phone: "123", email: "bad" }) || "", /name/i);
  assert.match(validateContact({ name: "Asha Rao", relationship: "Family", phone: "call me", email: "" }) || "", /phone/i);
  assert.match(validateContact({ name: "Asha Rao", relationship: "Family", phone: "+91 98765 43210", email: "not-email" }) || "", /email/i);
});

test("browser storage separates user contact lists and supports list/save/remove", async () => {
  const values = new Map<string, string>();
  const storage = { getItem: (key: string) => values.get(key) || null, setItem: (key: string, value: string) => { values.set(key, value); } };
  Object.defineProperty(globalThis, "window", { value: { localStorage: storage }, configurable: true });
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  const repository = new BrowserEmergencyContactStore();
  const contact: EmergencyContact = { id: "c1", name: "Asha", relationship: "Family", phone: "+919876543210", isPrimary: true, preferences: ["call", "sms"], shareJourney: false, updatedAt: new Date(0).toISOString() };
  await repository.save("patient-a", [contact]);
  assert.deepEqual(await repository.list("patient-a"), [contact]);
  const edited = { ...contact, phone: "+919000000000", isPrimary: false };
  await repository.save("patient-a", [edited]);
  assert.equal((await repository.list("patient-a"))[0]?.phone, "+919000000000");
  assert.equal((await repository.list("patient-a"))[0]?.isPrimary, false);
  assert.deepEqual(await repository.list("patient-b"), []);
  await repository.save("patient-a", []);
  assert.deepEqual(await repository.list("patient-a"), []);
});
