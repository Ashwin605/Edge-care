# CARE ROUTE assistant configuration and evaluation

## Providers

The assistant uses the browser SpeechRecognition/WebKitSpeechRecognition API and browser SpeechSynthesis API when available. These APIs do not provide a reliable per-language support probe, so a locale selector is not a guarantee of voice recognition or synthesis support. Typed input is always available.

The optional server-side intent planner uses OpenAI chat completions with a forced structured tool call. Configure:

```env
OPENAI_API_KEY=...
ASSISTANT_LLM_MODEL=gpt-4o-mini
```

`ASSISTANT_LLM_MODEL` is optional. The API key must stay server-side. With no `OPENAI_API_KEY`, the endpoint returns unavailable and the deterministic resolver runs locally. Commands, not audio recordings, are sent to the planner. There is no current LLM key configured in this workspace.

BHASHINI is not connected. Its current developer docs require an approved inference API key, a language/task service configuration, and server-side inference requests. Do not add a browser-side BHASHINI key. The current app has no BHASHINI environment configuration.

## Registry and current coverage

`src/lib/assistant/registry.ts` contains the 120 core intent IDs plus six emergency intents, permission metadata, parameter schemas, confirmation flags, and explicit `available` status. `src/lib/assistant/intent-engine.ts` provides 44 deterministic intent rules with 363 phrase examples, including Indic-script and romanized variants. Some of the 54 marked connected require the optional LLM planner to classify their requests; the current no-key fallback does not recognize all 54.

Registry phrases are not a held-out evaluation set. The 363 phrase test measures exact resolution of the curated deterministic examples only. It does not measure open-ended paraphrase accuracy, voice transcription accuracy, language-by-language accuracy, or end-to-end workflow success. No 95% held-out or speech accuracy claim is made.

## Local automated checks

The focused assistant test file is `src/lib/assistant/intent-engine.test.ts`. It verifies the 126 unique registry entries, all curated deterministic phrase examples, a multi-action ICU/radius/comparison plan, permission and unavailable-action rejection, and low-confidence clarification. The emergency store has a separate test file. The tests can be run in this repository by compiling the TypeScript modules to a temporary directory and using Node's test runner.

Current application data is demo data. Hospital capacity is simulated; the assistant does not assert live availability, diagnose, or submit referrals.
