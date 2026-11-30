# Security and Robustness Audit

Audit date: 2026-11-30  
Scope: current `main` working tree and all 16 commits reachable from local refs. This is a code and repository review, not a penetration test or legal/privacy certification.

## Findings

### High

#### H-1 — Speech transcripts are written to the browser console

**Evidence:** `src/modules/speechInputAdapter.js` logs the complete `heard` event, including `transcript`; the event is raised for every successful or low-confidence result. A spoken name or symptom can therefore be retained in browser developer logs beyond the app's in-memory session. `src/app/App.jsx` also displays transcript events in the in-session microphone diagnostics panel.

**Proposed fix:** Keep transcript and browser error message out of console logging. Log only event type, locale, confidence, and non-identifying reason codes. The on-screen transcript may remain session-only for the requested mic diagnostics.

#### H-2 — Doctor-entered notes persist in local storage

**Evidence:** `src/modules/doctorNoteStore.js` reads and writes full structured notes and free-text exercises/diet/warnings/follow-up to `localStorage` under `awaaz-saathi.doctorNotes.v1`. Those entries survive tab close and browser restart, contrary to the sample-data/session-only privacy boundary. `src/app/App.jsx` initializes both the Doctor and patient views from that storage.

**Proposed fix:** Keep doctor notes in memory and transmit them only across the active same-origin tabs through a shape- and length-validated `BroadcastChannel` message. Clear the note from UI state on reload. Do not put note text in URLs or persistent storage.

### Medium

#### M-1 — Pharmacist data has no user-facing clear-data control

**Evidence:** `src/modules/pharmacistInboxStore.js` persists flags and acknowledgement state in `localStorage`; the inbox page has sample/acknowledge controls but no clear-all action. This is the one intended persistent data class and needs a visible deletion mechanism.

**Proposed fix:** Add a localized clear-inbox control and a store operation that removes all pharmacist flags. Document that it clears this browser's local inbox.

#### M-2 — Stored inbox records and cross-tab messages are weakly validated

**Evidence:** `safeRead()` accepts any parsed array from local storage without checking item shape, category, message id, date, identifier length, or array size. `BroadcastChannel.onmessage` invokes the update callback without validating event type or payload. The doctor channel similarly accepts a token property without validating the message shape/type; its note data is then read from persistent storage.

**Proposed fix:** Validate exact object shapes, enum values, ids, timestamps, and bounded lengths/counts on both read and message receipt. Reject unknown message types and ignore malformed messages.

#### M-3 — Typed and recognized symptom input has no size limit before fuzzy matching

**Evidence:** `src/app/App.jsx` accepts unbounded input and `src/modules/flowMachine.js` forwards the full transcript to `matchDepartment()`. `src/modules/languageEngine.js` performs edit-distance comparisons for aliases; very large input can consume excessive CPU and block the page.

**Proposed fix:** Enforce a conservative maximum transcript length at the UI and flow boundary, return a localized retry for oversized input, and test empty, oversized, Unicode, and punctuation-only input.

#### M-4 — Runtime container runs as root and has no HTTP security headers/CSP

**Evidence:** The final Docker stage uses the Nginx base image without `USER`; Nginx configuration has no `add_header` directives. The app is served as static files and no development server is present.

**Proposed fix:** Run Nginx as a non-root uid with writable runtime paths, drop unnecessary capabilities and use a read-only container filesystem where practical. Add CSP and standard protections (frame denial, content-type sniffing prevention, referrer policy, and a restrictive permissions policy). Keep the policy compatible with bundled fonts/audio and user-triggered browser speech recognition.

#### M-5 — Image tags are version-pinned but not immutable

**Evidence:** `Dockerfile` uses explicit Node and Nginx version tags, but no image digest. A tag can be moved upstream, changing a future build without a repository change.

**Proposed fix:** Pin both base images by verified registry digest in addition to the readable version tag, and record the update process.

#### M-6 — Online speech processing is not disclosed clearly to the patient

**Evidence:** `SpeechRecognition` is started only after a user mic action, but browsers may send audio to the browser vendor's online recognition service. The code cannot choose or inspect that service. The README mentions browser speech support but does not disclose this processing or explain that mic use may require internet access.

**Proposed fix:** Add the requested privacy and limits text to README and technical documentation. Explain that voice recognition is optional and typed/tap mode remains available.

#### M-7 — Emergency matching triggers on exact phrases even when explicitly negated

**Evidence:** `detectEmergency()` performs exact whole-phrase inclusion with no negation/context handling. For example, a sentence such as “I do not have chest pain” still contains the configured whole phrase and interrupts the flow.

**Proposed fix:** Add narrow, language-keyed negation handling for directly negated emergency phrases, while retaining positive phrase interruption and tests for positive, negated, and unrelated common-word cases.

#### M-8 — Requested robustness scenarios lack regression coverage

**Evidence:** `tests/acceptance.test.js` tests representative FSM and adapter paths, but does not systematically cover refresh, language switch, back/repeat on every step, rapid control input, microphone denied, unavailable network, or emergency dismissal/recovery at every eligible step. Refresh resets in-memory flow, which is privacy-preserving, but its restart behavior is not asserted.

**Proposed fix:** Add bounded deterministic tests for these paths. Assert refresh starts at the language screen with no flow data restored and that emergency dismissal returns to the interrupted step.

#### M-9 — Doctor note fields are displayed as supplied but may be spoken by browser synthesis

**Evidence:** `currentSpokenText()` includes doctor-entered free text, and Repeat passes it to `speechSynthesis`. The implementation does not send it to an application AI endpoint, but browser/OS synthesis behavior is outside the app's control.

**Proposed fix:** Keep explicit user-initiated replay and disclose that browser speech services may be vendor-managed. Never log or persist the note; preserve exact text-only display fallback.

### Low

#### L-1 — Synthetic token is present in the Doctor tab URL

**Evidence:** `openDoctorScreen()` builds a URL containing the current token (`AS-001`) and language. This is synthetic demo data today, but query strings can appear in browser history and referrer metadata.

**Proposed fix:** Omit the token from the URL and initialize the Doctor screen with the documented synthetic sample token. If future real tokens are introduced, do not place them in query strings.

#### L-2 — First render loads same-origin app assets and self-hosted fonts

**Evidence:** The browser necessarily requests the HTML, JS/CSS bundle, and local font files from the static Nginx origin. There are no external font/script/analytics tags, and no application `fetch`, XHR, WebSocket, or third-party asset URL. Clip GETs occur only after Replay.

**Proposed fix:** No external request fix is needed. Describe these same-origin asset requests accurately rather than calling browser page loading “zero network traffic.”

## Data inventory

| Data | Current location/lifetime | Current logs/network behavior |
|---|---|---|
| Patient name | React flow state and rendered token-slip DOM; cleared by refresh/restart. No app storage write found. | Speech results are currently logged by H-1, so a spoken name can enter the console. Name is not included in URLs or pharmacist flags. Print is user-triggered and leaves browser/OS print handling to the user. |
| Age and phone | No input fields, state fields, or bundled values found. | Not logged, stored, or sent by app code. |
| Symptoms and speech transcript | React input/voice state and mic-test event list in the active page session. | Recognition audio is handled by the browser's SpeechRecognition implementation and may be processed by its vendor online service after mic action. Complete transcript is currently logged (H-1). No app server or app AI endpoint receives it. |
| Token | Synthetic `AS-001` in flow state and Doctor tab query string; other Doctor tokens are restricted to synthetic `AS-###`. | Not part of pharmacist flags. Query string may be retained in local browser history. |
| Doctor instructions/medicine fields | Doctor structured options and free text are currently stored in `localStorage` and mirrored in tab state. No medicine name, strength, or dose field exists. | No app AI endpoint. Repeat may pass exact free text to browser/OS speech synthesis. |
| Pharmacist flags | `localStorage` only; fixed category, prompt id, timestamp, generated id, and acknowledgement boolean. | Cross-tab notification contains no patient details; records are currently unbounded and have no clear-all action (M-1/M-2). |

## Network inventory

- Browser load requests the page, hashed JavaScript/CSS, and self-hosted font assets from the same static origin. Audio clip requests use same-origin `/audio/...` paths only after Replay.
- No third-party fonts, scripts, analytics, application API, direct `fetch`, XHR, WebSocket, or model endpoint was found in the app source.
- Mic-triggered browser `SpeechRecognition` may send audio to a browser-vendor online service. This request is initiated by the browser API, not app-controlled `fetch` code. Browser speech synthesis may also use platform-managed behavior.
- The container makes no outbound runtime requests in the inspected Nginx configuration. Its health check is a local HTTP request to `127.0.0.1:8080`. Docker build requires the image registry and npm registry to fetch pinned images/dependencies.
- App startup necessarily uses same-origin requests to load static assets. No third-party request or microphone request starts automatically.

## Injection and AI review

- Typed input, recognition transcript, and doctor free text are rendered as React text nodes in `src/app/App.jsx`; no `dangerouslySetInnerHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `eval`, or dynamic `Function` use was found. Browser text rendering escapes markup.
- Symptom input is normalized and matched against fixed bundled keyword aliases. Doctor fields are option-validated and length-capped when saved, but persisted records and inbox records need the stricter validation in M-2.
- Pharmacist cross-tab messages currently act only as refresh notifications; their payload is ignored. Doctor messages currently pass a token property without strict message-shape validation.
- No AI/model SDK, model URL, prompt-to-model code, key lookup, or app-managed API key exists. SpeechRecognition and speech synthesis are browser/platform services, not an application-selected AI model. No transcript or free text is sent to an app AI model.

## Repository and dependency review

- Reviewed all 16 commits reachable from local Git refs. No credential-like key/token/private-key pattern, local machine path, or prohibited `.env`/private-key file was found. The only environment file is the intentionally blank `.env.example`.
- Commit author and committer are `AnthonyReddyB` with `62193999+anthonyred@users.noreply.github.com` throughout; no personal email address was found in commit metadata.
- No tracked blob larger than 1 MB was found. Largest tracked assets are the self-hosted font subsets (about 54 KB each). This scan cannot establish whether an untracked local file is private; working tree was clean at audit start.
- `npm audit --json` reported **0 vulnerabilities** (4 production, 43 development, 29 optional, 46 total). The registry audit completed successfully on 2026-11-30.

## Container review

- Runtime server: Nginx serves the Vite static build; no development/preview server runs in the final stage.
- Node and Nginx tags are explicit version tags but not digest-pinned (M-5).
- No Docker build `ARG`, `ENV`, secret mount, or key copy is present. `.dockerignore` excludes environment files, Git metadata, installed packages, and build output.
- Runtime currently runs as root and has no CSP/security headers (M-4). Final image is the standard Alpine Nginx image, not a custom minimal static binary.

## Safety and behavior review

- Bundled treatment placeholders were removed. The patient journey renders only doctor-entered structured values and free text, or “Ask your doctor” for missing fields. No drug name/strength/dose input exists. Persistent doctor notes remain a privacy exception until H-2 is fixed.
- Emergency detection uses exact whole phrases for chest pain, inability to breathe, heavy bleeding, fainting, and unconsciousness, not fuzzy scoring or single common words. Direct negation is not handled (M-7).
- Empty text is rejected by the UI submit path; punctuation-only symptom text normalizes to empty and currently falls through to General Medicine. Very long input is not bounded before matching (M-3). Unicode is normalized with NFKC; React escapes rendered text.
- State is in memory and refresh restarts at language selection; no flow state is restored. Language switching preserves the current step. The suite covers core journeys, emergency handling, adapters, and cross-tab inbox basics but not all requested per-step interaction permutations (M-8).

## Test result at audit time

`npm test`: **21 passed, 0 failed**.  
Docker gate from a clean temporary clone: built successfully, tests passed in the build stage, and the static app returned HTTP 200 on port 4173. The clone's container was stopped and the original demo was restarted.  
`npm audit --json`: **0 vulnerabilities** across 46 dependencies.

This section preserves the pre-fix test result. Remediation status and final verification follow.

## Prompt S2 remediation status

| Finding | Status | Regression evidence |
|---|---|---|
| H-1 | Fixed: console event metadata omits transcript and browser error-message contents. | Console spy confirms a private name and browser error message do not appear in logs; session UI still receives transcript. |
| H-2 | Fixed: Doctor notes stay in memory and cross active tabs only through validated messages. Legacy persisted doctor notes are removed on startup. | Tests confirm no Doctor note storage writes, malformed notes/messages are ignored, and legacy note storage is cleared. |
| M-1 | Fixed: inbox has a localized clear-all action. | Store test verifies the inbox is empty after clearing. |
| M-2 | Fixed: inbox records and both channel message types require exact shapes/types and bounded content; inbox is capped at 100 records/80 KB. | Tests cover malformed records and messages, the item cap, and valid cross-tab acknowledgement. |
| M-3 | Fixed: typed and recognized input is limited to 256 Unicode characters before fuzzy matching; blank/punctuation-only input gets a retry. | Test covers empty, 100,000-character, punctuation-only, Unicode, and bounded input. |
| M-4 | Fixed: runtime runs as uid 101, read-only filesystem, dropped capabilities, no-new-privileges, CSP, and security headers. | Docker smoke run returned HTTP 200; `id` reported uid 101; inspect confirmed `ReadonlyRootfs=true` and `CapDrop=[ALL]`; response included CSP, nosniff, frame denial, referrer, and permissions headers. |
| M-5 | Fixed: Node and Nginx images are pinned by verified SHA-256 digest and readable version tag. | Test asserts both image references contain a 64-character digest. |
| M-6 | Fixed: README and technical notes disclose online browser-vendor recognition and mic-triggered processing. | Documentation review. |
| M-7 | Fixed: directly negated emergency phrases in English, Telugu, and Hindi are ignored; positive emergency phrases remain interrupts. | Tests exercise negation and positive phrase groups, plus emergency dismissal from every flow step. |
| M-8 | Fixed: regression coverage now covers bounded input, denied microphone, browser network error, rapid recognition requests, reset/restart, language switching, and back/repeat and emergency recovery across FSM states. | Full 29-test suite passes. Refresh creates a fresh in-memory initial state; no journey state is restored from storage. |
| M-9 | Fixed: README and technical notes disclose that browser/OS playback is platform-managed and may process text. | Documentation review. |
| L-1 | Fixed: Doctor tab URL contains only page and language; it no longer includes the token. | Code review of `openDoctorScreen()`. |
| L-2 | Fixed: documentation distinguishes same-origin static asset loads from third-party network calls. | README and technical note review. |

## Final verification

- `docker compose up -d --build`: **passed**; all **29 tests passed**, and Vite production build succeeded.
- Hardened container smoke check: **passed**; HTTP 200, uid 101, read-only root filesystem, all capabilities dropped, and all configured security headers present.
- `npm audit --json`: **0 vulnerabilities** across 46 dependencies.
- Fresh-clone Docker gate from `https://github.com/anthonyred/awaaz-saathi.git`: **passed**. The checked-out commit built with the Docker test stage passing, served the first screen with HTTP 200 on port 4173, and the temporary container stopped cleanly. The original demo container was restarted and returned HTTP 200.
