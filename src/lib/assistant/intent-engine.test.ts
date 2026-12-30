import test from "node:test";
import assert from "node:assert/strict";
import { getIntentRules, resolveIntent, validatePlannedIntent } from "./intent-engine";
import { INTENT_REGISTRY } from "./registry";

test("registry defines 126 unique intents with explicit availability and contract metadata", () => {
  assert.equal(INTENT_REGISTRY.length, 126);
  assert.equal(new Set(INTENT_REGISTRY.map((item) => item.id)).size, 126);
  for (const item of INTENT_REGISTRY) {
    assert.ok(item.category);
    assert.ok(item.action.kind);
    assert.ok(item.permission);
    assert.ok(item.parameterSchema);
    assert.ok(item.validation);
    if (item.testCases.length) assert.ok(item.testCases.every((testCase) => testCase.expected === item.id));
    assert.equal(item.action.kind === "unavailable", !item.available);
  }
});

test("every deterministic multilingual and romanized phrase resolves to its registry intent", () => {
  const phrases = getIntentRules().flatMap((rule) => rule.phrases.map((input) => ({ input, id: rule.id })));
  let passed = 0;
  for (const phrase of phrases) {
    const result = resolveIntent(phrase.input, { language: "en-IN", resultIds: ["hospital-a", "hospital-b"] });
    assert.equal(result.actions[0]?.id, phrase.id, `Expected ${phrase.input} to resolve to ${phrase.id}`);
    passed++;
  }
  assert.ok(passed >= 200);
});

test("compound ICU search and comparison plans both operations and extracts radius", () => {
  const plan = resolveIntent("Find ICU hospitals within 20 km and compare them", { language: "en-IN", resultIds: [] });
  assert.deepEqual(plan.actions.map((action) => action.id), ["filterICU", "compareTwoHospitals"]);
  assert.equal(plan.actions[0].entities.radiusKm, 20);
});

test("unsupported or unauthorized actions fail closed", () => {
  assert.ok(validatePlannedIntent({ id: "filterGovernment", confidence: 0.9, entities: {}, source: "show government hospitals" }, "PUBLIC"));
  assert.ok(validatePlannedIntent({ id: "openHospitalDashboard", confidence: 0.9, entities: {}, source: "open hospital dashboard" }, "REFERRER"));
  assert.equal(validatePlannedIntent({ id: "openHospitalDashboard", confidence: 0.9, entities: {}, source: "open hospital dashboard" }, "HOSPITAL_STAFF"), null);
});

test("low confidence command asks for clarification", () => {
  const result = resolveIntent("please complete the moon alphabet", { language: "en-IN", resultIds: [] });
  assert.equal(result.actions.length, 0);
  assert.ok(result.clarification);
});
