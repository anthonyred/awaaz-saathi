# Technical Notes

## Runtime

Vite builds the React single-page app. Docker uses a pinned Node build stage and serves only the compiled static files from the Nginx final stage on port 8080, mapped to `localhost:4173` by Compose. There is no application server, backend, key, or startup API request.

## Data and language

`src/data/hospital.json`, `keywordTables.json`, and `prescription.json` are local demo assets. Startup validation checks localized prompt references, route instructions, department aliases, and prescription fields before showing the journey. `src/content/messages.json` holds the Telugu, Hindi, and English strings keyed by prompt id. The matching engine normalizes Unicode, detects Telugu/Devanagari/Latin/mixed scripts, scores configured aliases deterministically, asks for clarification on close ties, defaults unmatched problems to General Medicine, and checks emergency terms first.

## Journey and voice

`flowDefinition.js` declares the FSM state prompts, expected input, validators, transitions, timeout rules, and reprompt behavior. `flowMachine.js` owns transitions for language, problem, department confirmation, name, sample token, directions, pharmacy items, ointment teach-back, pharmacist help, completion, and the global emergency screen. `speechInputAdapter.js` starts browser recognition only after a mic tap, sets `te-IN`, `hi-IN`, or `en-IN`, times out after eight seconds, and rejects confidence below 0.5. It preserves browser error codes and logs recognition lifecycle events. Typed input passes through the simulated-voice adapter. Text remains visible; replay starts only on a patient click and follows recorded clip, selected/fallback browser voice, then text. Telugu output falls back to Hindi and English with a visible notice. The mic-test page displays recognition events and per-language playback voice inventory; see [VOICE_DIAGNOSTICS.md](VOICE_DIAGNOSTICS.md).

## Prescription and pharmacist inbox

All three sample prescription items are explicitly fictional. The UI reads each item's own place, amount, and frequency fields without deriving or editing them. Ointment teach-back checks those three fields against configured synonyms. It re-explains only missing fields once, then advises asking a pharmacist and stores a minimal help category and timestamp. Names and transcripts are not written to storage. Local storage plus storage events and BroadcastChannel synchronize the same-origin inbox across tabs; there is no server delivery.

## Verification

Run `npm test` for deterministic Node acceptance and scenario tests. Run `docker compose up --build` to build and start the static app; the container health check requests its local root page. Automated tests inject typed transcripts and never open a microphone. All route and prescription content is sample-only; the prototype does not diagnose or alter medication instructions.
