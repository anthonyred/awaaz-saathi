# Architecture

## Purpose and boundaries

This is a hackathon prototype for a voice-first guide that helps a patient navigate one core journey in an Indian government hospital, from the gate to the pharmacy. It supports Telugu and Hindi, including ordinary English words mixed into either language. It is a single-page browser application built with Vite and React, packaged as static files and served by a minimal web server in Docker.

There is no application backend. Hospital information, keywords, prompts, flow definitions, and optional recorded clips ship as local assets. Cross-tab pharmacist flags use browser storage; doctor instructions travel only as validated messages between active same-origin tabs and stay in page memory. The application does not collect real patient data, diagnose, recommend treatment, or change prescription doses. Users may complete every voice step by tapping an equivalent control.

At startup, the app makes no third-party request, requests no microphone, and requires no keys. The browser loads the static app and self-hosted font assets from the same origin. Capability checks are local feature checks. A capability or optional-feature status banner explains availability. If an optional feature requires a key that is not configured, show **“key not set”** and continue with deterministic local rules. The core flow must work without that feature. User-triggered browser speech recognition may contact the browser vendor's online service.

## Runtime outline

```text
Static files (Docker web server)
  └─ React single-page UI
      ├─ Capability detector ── status banner
      ├─ Flow engine ── Language engine ── validated local data
      │                    ├─ Speech input adapter (only after user action)
      │                    └─ Teach-back evaluator
      ├─ Content layer ── optional local audio clips
      ├─ Speech output adapter ── browser synthesis / text
      └─ Pharmacist inbox ── browser storage events
```

The UI calls typed module interfaces and renders their results; it does not own matching rules, flow transitions, or user-facing copy. The flow engine is the authority for which step is active. Adapters return structured outcomes rather than navigating the flow themselves. All interfaces below describe logical contracts; implementation may use TypeScript types or equivalent runtime-validated JavaScript structures.

## Modules

### 1. Capability detection and status banner

- **Responsibilities:** Check browser support for speech recognition and synthesis, audio playback, storage, and required browser APIs. Detect capability only; do not ask for microphone permission during startup. Present current availability and optional-feature status in a persistent, readable banner.
- **Inputs:** Browser feature availability, storage availability, local configuration, and subsequent runtime errors from adapters.
- **Outputs:** A capability snapshot such as `{speechInput, speechOutput, audioPlayback, storage, optionalFeature}` and banner status entries with content keys.
- **Failure modes:** Feature probes may be incomplete or a feature may fail only when invoked. Mark unknown or failed capabilities unavailable, preserve tap and text paths, and update the banner from the actual adapter error. Never treat a successful feature probe as permission to start capture.

### 2. Speech input adapter

- **Responsibilities:** Start recognition only following an explicit user action. Set recognition language from the user's selected language. Adapt the browser recognition API behind one contract and support an injected simulated-voice source for tests.
- **Inputs:** `{language, source?}` where language comes from the user's Telugu or Hindi choice and source is browser or simulated voice. Browser capture and the audio meter start only after an explicit user click.
- **Outputs:** Transcript, confidence, detected script, and an exact reason code such as `no-speech`, `timeout`, `not-allowed`, `audio-capture`, `language-not-supported`, `network`, or `aborted`.
- **Failure modes:** Keep one recognition object until its `end` event. Arm the 12-second silence timer only after `audiostart`; clear it once speech begins. Timeout reports a result but never calls recognition `abort()` or `stop()`. The meter samples input level only during the user-started session and releases its media tracks after `end`.

### 3. Speech output adapter

- **Responsibilities:** Speak a prompt and provide replay. Resolve audio in this order: recorded clip for the exact prompt id and selected language; browser speech synthesis for that same language; text-only presentation. Never substitute Hindi or English synthesis for Telugu.
- **Inputs:** `{promptId, language, replay?, cancelPrevious?}`, content lookup, clip manifest, and current browser synthesis capability.
- **Outputs:** `{mode:"clip"|"synthesis"|"text", completed, reason?}`. Text-only mode leaves the prompt visible and accessible. Replay requests use the same resolution order.
- **Failure modes:** Missing or unplayable clips fall through to synthesis. Missing voice, synthesis error, or unsupported synthesis falls through to text-only and updates the status banner. Do not block progression on audio playback.

### 4. Content layer

- **Responsibilities:** Own every user-facing string, including labels, prompts, validation hints, errors, status messages, emergency guidance, accessibility labels, and picture-button captions. Keep content in files keyed by language and stable prompt id. Include English words mixed into Telugu and Hindi copy where useful to the intended audience.
- **Inputs:** `{language, promptId, interpolationValues?}`.
- **Outputs:** A localized string or a startup validation error. Content lookup must not invent a fallback string at runtime.
- **Failure modes:** Missing key, duplicate id, or malformed interpolation is caught during data validation. Render the readable data error screen instead of showing an untranslated identifier to the patient. English may be used for developer diagnostics only, not silently substituted as patient-facing copy.

### 5. Data layer and startup validation

- **Responsibilities:** Load the bundled hospital, keyword, recording-list, doctor-note schema, flow, and content files; validate shape, references, supported languages, and prompt keys before the journey can start. No medical instructions are bundled. Doctor-entered note data stays in page memory and is passed between active tabs only by validated messages.
- **Inputs:** Bundled local files and schemas.
- **Outputs:** A validated immutable data bundle available to the flow, language, content, and output modules.
- **Failure modes:** Any invalid required file or cross-reference produces a readable error screen that identifies the file or field and explains that the guide cannot start. Do not make network requests to repair or replace invalid data. Optional audio-file absence is handled by speech output fallback, not as fatal data corruption.

### 6. Language engine

- **Responsibilities:** Normalize Unicode and punctuation, detect the script, generate comparison forms, match department input against configured aliases, score candidates, resolve or report ties, and detect exact emergency phrases before all other matching or flow handling. Emergency phrase groups are limited to chest pain, inability to breathe, heavy bleeding, fainting, and unconsciousness in Telugu, Hindi, romanized, English, and reviewed mixed forms. Emergency detection has no fuzzy threshold and no single common-word aliases.
- **Inputs:** Transcript text, selected language, keyword/alias data, and configured thresholds.
- **Outputs:** `{kind:"match", intent, score, normalized, script}`, `{kind:"tie", candidates, score}`, `{kind:"no_match", normalized, script}`, or `{kind:"emergency", matchedPhrase}`. The emergency screen displays the exact matched phrase and offers a “this is not an emergency” return action.
- **Failure modes:** Empty or unrecognized text becomes `no_match`; a close score or equal best score becomes `tie`, never an arbitrary choice. Unsupported scripts are surfaced as low-confidence/no-match outcomes. Emergency matching uses a conservative configured lexicon and runs before intent matching, validation, or global commands; when detected it immediately raises the emergency event.

Scoring and threshold policy must be deterministic and versioned with the keyword data. Candidate ordering is stable for display, but ordering must not turn an ambiguous tie into an automatic selection. Fuzzy matching proposes an intent; the flow step's validators still decide whether that intent is acceptable.

### 7. Flow engine and finite state machine

- **Responsibilities:** Own the explicit finite state machine (FSM), current state, answer context, transition rules, retries, and global commands. Define a declarative record for every state with: state id, prompt id, expected input, validators, success transition, failure transitions, timeout policy, and reprompt policy. Support the commands `repeat`, `back`, `next`, language switch, and emergency. `next` is permitted only where the state definition allows it.
- **Inputs:** Validated flow definition, current state/context, recognized language-engine result or tap-equivalent intent, and command events.
- **Outputs:** A transition event with next state, prompt id, expected input, and UI effects; or a structured rejection/retry event. The engine exposes a snapshot for rendering and test assertions.
- **Failure modes:** Invalid state or transition is an internal flow error that stops progression and shows a safe recoverable error. Invalid user answers follow the state's declared failure path. Timeout uses the state's configured policy. `back` at the first state and `next` where disallowed are explained without corrupting state. Language switch updates future prompts and recognition language while retaining only safe, language-neutral progress.

The flow is the one core gate-to-pharmacy journey. It is intentionally not a general hospital-management system. An exact emergency phrase is a global interrupt from every state. The app shows the matched words and a false-trigger return control; emergency detection never relies on broad fuzzy matching.

### 8. Teach-back evaluator

- **Responsibilities:** Evaluate ointment **place**, **amount**, and **frequency**, then tablet timing and days only when those values exist in the doctor's token-matched note. Missing fields are shown as “Ask your doctor” and are not graded.
- **Inputs:** Structured expected values from the saved doctor note and the language-engine's parsed answer candidates.
- **Outputs:** Per-field `correct`, `uncertain`, or `incorrect` results plus the prompt ids for focused clarification.
- **Failure modes:** Missing or ambiguous fields are uncertain and lead to clarification or pharmacist help. The evaluator cannot infer a dose, alter source instructions, or declare a mismatch safe. It must preserve the source instruction as supplied and route unresolved cases to the pharmacist inbox or a clear human-help path.

### 9. Pharmacist inbox

- **Responsibilities:** Put a short, non-identifying help request into browser storage so another tab at the same browser origin can display it. Coordinate updates through the `storage` event and optionally `BroadcastChannel` when available. Provide a local inbox view and explicit acknowledgement state.
- **Inputs:** A request category, flow step id, language, and minimal user-approved message; no name, phone, patient identifier, or clinical history.
- **Outputs:** Local queued item with generated id and timestamp, cross-tab notification, and acknowledgement/removal result.
- **Failure modes:** Storage unavailable, quota exceeded, or cross-tab event unavailable is shown to the patient; offer an on-screen fallback explaining how to ask nearby staff. Do not claim that a request was delivered to a person. Items remain local to that browser profile and are not sent to a server.

### 10. Doctor screen and note channel

- **Responsibilities:** Open in a separate tab, accept a synthetic sample token, provide structured controls for tablet timing/days, ointment site/amount/frequency, supplement mixing, and short free-text boxes for other doctor-written items. Synchronize active notes to the patient tab through validated `BroadcastChannel` messages without persistence.
- **Inputs:** Synthetic `AS-###` token and doctor-entered values only. A safe one-click sample fills “Ask your doctor” and leaves free text blank; it contains no medical instructions.
- **Outputs:** Token-scoped in-memory note. The patient view displays each structured choice through fixed language phrases; free text is displayed exactly as entered and never translated or extended.
- **Failure modes:** Invalid tokens/options and unavailable cross-tab messaging show localized errors. Empty fields say “Ask your doctor.” Refresh loses note data. No data is sent to staff or a backend, and the UI warns against real patient details.

### 10. UI

- **Responsibilities:** Render one question or one doctor-note item per screen, large readable type, picture buttons with localized labels, a step indicator, replay and repeat affordances, a tap equivalent for each voice action, a separate Doctor screen, and an optional kiosk mode with simplified navigation. Show live speech status and input level after explicit user activation.
- **Inputs:** Flow snapshot, localized content, capability snapshot, adapter results, and user tap/keyboard events.
- **Outputs:** Explicit user events to the flow engine or adapters. It never directly advances the FSM based on presentation or playback completion.
- **Failure modes:** Missing assets use accessible labeled text buttons. Layout adapts without hiding emergency, back, language, replay, or tap-answer controls. Adapter or data failures remain visible and recoverable. Keyboard and screen-reader users receive equivalent controls.

## Flow and interaction invariants

1. Startup loads and validates local assets only. It does not request microphone access or make network calls.
2. Recognition starts only after a user presses the voice control. Language is set from the selected language, while script detection remains independent.
3. Every voice step has a tap-equivalent action that can complete or safely hand off that same step.
4. Emergency detection precedes normal matching, global commands, validation, and transitions in every state.
5. The FSM is deterministic: identical validated data, state, context, and input yield the same result.
6. No output diagnoses a condition or changes a dose. Missing or unclear advice routes the patient to their doctor or pharmacist.
7. Optional features do not block the core flow. A missing key is reported as “key not set,” then rules-based local behavior continues.
8. Patient-facing copy comes only from language-keyed content files; no transcript or real patient data is persisted by default.

## Failure matrix

| Condition | Detection | Intended behavior |
|---|---|---|
| Noisy environment | Recognition error or low/unstable transcript confidence | Do not advance. Show the localized retry prompt, offer replay, and show the equivalent tap choices. After the state's retry limit, offer staff help. |
| Silence | Speech adapter returns `no-speech` or the 12-second post-`audiostart` timer returns `timeout` | Give a brief localized cue, then retry according to state policy; keep tap input available. The timer never aborts or stops recognition. |
| Low confidence | Confidence below configured state threshold, or absent where confidence is required | Treat as uncertain; ask the patient to repeat or choose by tap. Never choose the top fuzzy match automatically. |
| Wrong language | Selected-language recognition produces text that matches only another language or script | Keep the selected language unchanged; explain the mismatch and offer language switch and tap controls. Do not translate guesses into an answer. |
| Mixed language | Transcript contains Telugu/Hindi script with Latin/English tokens or multiple recognized forms | Normalize and match configured aliases across supported forms. Accept only a unique result above threshold; otherwise clarify. |
| Misheard name or digits | Name/number field fails exact or bounded validation, or has competing candidates | Read back the candidate in localized text/audio and require confirmation by tap or repeat. Never silently correct or advance on an uncertain identity or number. Avoid collecting identity unless the flow truly requires it. |
| Microphone denied | Speech adapter returns browser reason `not-allowed` or `service-not-allowed` | Explain permission status, do not repeatedly prompt the browser, and continue the same step with its tap equivalent. |
| Unsupported browser | Capability detector or adapter returns unsupported | Show the status banner and use tap/text throughout; all core steps remain completable. |
| Missing voice | No same-language synthesis voice or synthesis failure | Try the exact prompt-id/language recording first, then a browser voice for that same language, then text only with a visible notice. Never speak Telugu text with a Hindi or English voice. Do not block the flow. |

## Testing strategy

All automated interaction tests use a simulated-voice input source injected through the speech input adapter. Tests do not require a microphone, browser permission, network access, secrets, or a real recognition service. Unit tests cover Unicode normalization, script detection, aliases, scoring thresholds, ties, emergency precedence, each adapter reason code, teach-back rubric, content-key validation, data schemas, and FSM transitions. Component tests verify one-question rendering, status banners, replay, tap equivalents, accessible labels, and error-screen behavior. Integration tests run complete journey paths with deterministic simulated transcripts and injected adapter failures, including language switching, retries, back/next, emergency interruption, and missing capabilities. Cross-tab messaging is tested with two pages/contexts sharing mocked storage events. A Docker smoke check starts the static server and loads the main screen without network calls or microphone prompts; a separate clean-clone Docker gate is required for task completion.

Keep fixtures synthetic and non-identifying. Use fixed transcript sequences and explicit expected state snapshots so fuzzy matching and retries are reproducible. Browser speech APIs are covered with adapter contract tests, not by making automated tests depend on actual speech recognition or installed voices.

## Top ten risks and mitigations

| # | Risk | Mitigation |
|---:|---|---|
| 1 | Telugu/Hindi recognition quality varies across devices, accents, and noise | Keep tap equivalents for all steps, use configured aliases and conservative thresholds, and provide quick clarification and staff handoff. |
| 2 | Fuzzy matching sends a patient down the wrong path | Use deterministic scoring, explicit tie outcomes, state validators, confirmation for sensitive values, and never auto-resolve close matches. |
| 3 | Emergency phrase is missed or mistaken for a routine answer | Check a conservative multilingual emergency lexicon before all normal processing; test variants and interruptions, show a visible emergency control, and allow staff escalation. |
| 4 | Hospital route or service data is stale or inaccurate | Ship a clearly versioned local dataset, validate it at startup, show a readable inability-to-start screen for invalid required data, and identify the source/owner in documentation. |
| 5 | Prescription instructions are misunderstood | Preserve supplied instructions exactly, use a three-field teach-back rubric, clarify uncertainty, and refer unresolved cases to a pharmacist; never diagnose or change doses. |
| 6 | Browser support and voice availability are inconsistent | Detect capabilities, request microphone only on action, degrade from clip to synthesis to text, and retain complete tap/text operation. |
| 7 | Cross-tab inbox is mistaken for a real delivered support request | Label it as local to this browser, display queued/acknowledged states accurately, and give a clear in-person staff fallback. |
| 8 | Patient privacy is compromised by retained speech or identifying data | Process transiently, avoid transcripts in logs/storage, avoid collecting identifiers, keep help requests minimal and user-approved, and use synthetic test data. |
| 9 | First-load network or secret dependency breaks kiosk use | Bundle required assets, make no startup network calls, keep keys optional, show “key not set,” and retain deterministic local rules. |
| 10 | Prototype scope expands into an unreliable full product | Deliver one gate-to-pharmacy flow, keep modules and data bounded, defer integrations and unsupported workflows, and use explicit scope tiers in project guidance. |

## Operational packaging

Vite builds the static application. A minimal web server in Docker serves the built assets and falls back to the SPA entry point for client routes. The intended developer and evaluator entry point is one Docker Compose command from a clean clone. The container serves the app only; it does not add an application API, database, or external service. The main screen must render without keys, startup network calls, or microphone access.
