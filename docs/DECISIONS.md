# Architecture Decisions

This record captures the design choices for the hackathon prototype. Alternatives are listed to make the trade-offs reviewable; these decisions can change after review, with rationale updated here.

## D-001: Single-page client application

**Decision:** Build one browser application with Vite and React, served as static files.

**Why:** The prototype needs a fast, one-screen-at-a-time guided flow and can operate from bundled local assets.

**Alternatives rejected:** A server-rendered application or multi-page site would add runtime infrastructure and make the local-only startup requirement harder to guarantee. A native mobile app would add platform build and distribution work outside the hackathon prototype.

## D-002: No application backend

**Decision:** Keep all core behavior and required data in the browser. Use browser storage only for same-origin, cross-tab pharmacist inbox coordination.

**Why:** The core journey must run as a public, self-contained prototype with no server dependency beyond static hosting.

**Alternatives rejected:** An API and database would require deployment, credentials, connectivity, and privacy controls that do not fit the prototype constraints. A remote inbox would imply delivery and support guarantees the prototype cannot provide.

## D-003: Explicit finite state machine

**Decision:** Represent the journey as a declarative FSM. Each state specifies its prompt, expected input, validators, success and failure transitions, timeout, and reprompt policy.

**Why:** A patient-facing flow needs auditable transitions, deterministic behavior, and consistent recovery from speech failures.

**Alternatives rejected:** Implicit UI conditionals or a free-form conversational agent would make it harder to prove which inputs can advance the flow, test emergency interruption, and prevent accidental clinical advice.

## D-004: Deterministic local language matching

**Decision:** Normalize text and use configured synonyms plus bounded fuzzy matching across Telugu script, Devanagari, romanized Telugu/Hindi, and English. Return ties and uncertain results explicitly.

**Why:** This supports common mixed-language speech while keeping behavior testable without keys or network access.

**Alternatives rejected:** Cloud NLP or LLM-based matching adds network, key, privacy, latency, and non-determinism risks. Exact-string matching alone would reject common spelling variation and transliteration.

## D-005: Emergency detection has global precedence

**Decision:** Check emergency terms before matching ordinary intents, commands, validators, or transitions in every state.

**Why:** Emergency language must interrupt any current step, independent of the expected answer.

**Alternatives rejected:** Treating emergency as a regular flow intent or checking it only at selected steps could let routine validation swallow an urgent request.

## D-006: Graceful speech degradation

**Decision:** Start voice output with a recorded clip for the requested prompt and language, fall back to browser synthesis, then to visible text. Always provide replay. Request speech input only after an explicit user action and set its language from the user selection.

**Why:** Browser voices and recognition support vary, while the guide must remain usable without audio or microphone access.

**Alternatives rejected:** Requiring a particular browser voice or always-on listening excludes unsupported devices and creates unnecessary permission and privacy concerns. Network speech services violate the local startup and no-key constraints.

## D-007: Content is externalized and keyed

**Decision:** Store all patient-facing text in language-specific content files keyed by stable prompt ids; validate all references at startup.

**Why:** It enables review of Telugu/Hindi/English-mixed phrasing, prevents scattered literals, and makes missing translations detectable before a patient journey begins.

**Alternatives rejected:** Inline UI strings and runtime machine translation are harder to audit and can produce unreviewed or inconsistent patient instructions.

## D-008: Local startup validation with a readable failure screen

**Decision:** Validate bundled hospital, keyword, per-department advice, flow, and content files before enabling the journey. Show an actionable readable error screen if required data is invalid.

**Why:** A partial or inconsistent route/instruction set is less useful and less safe than explaining that the guide cannot start.

**Alternatives rejected:** Silently skipping malformed records can create incomplete journeys; fetching a replacement dataset at runtime violates local-only startup behavior.

## D-009: Tap equivalence for voice actions

**Decision:** Every voice step has a visible tap-equivalent action, including retries, language selection, and help escalation.

**Why:** Speech may be unavailable, denied, noisy, or uncomfortable to use in a hospital.

**Alternatives rejected:** A voice-only path would exclude unsupported browsers and patients who cannot or do not want to speak.

## D-010: Teach-back checks understanding without changing care

**Decision:** Evaluate ointment place, amount, and frequency, then tablet timing relative to food and written duration using configured multilingual synonyms. Route uncertain answers to clarification or a pharmacist. Department demo files may contain safe placeholders until a clinician supplies and reviews real instructions.

**Why:** Teach-back can reveal misunderstanding while keeping the prototype out of diagnosis and treatment decisions.

**Alternatives rejected:** Automatically correcting a dose or interpreting clinical context would cross the prototype's safety boundary. Omitting teach-back would miss a key opportunity to identify an unclear instruction.

## D-011: Browser-only pharmacist inbox

**Decision:** Use local browser storage and cross-tab events for a minimal same-origin inbox, with clear local-only status and an in-person fallback.

**Why:** It demonstrates a handoff interaction without introducing a server.

**Alternatives rejected:** A remote queue requires backend infrastructure and creates expectations of delivery. A local single-tab-only banner would not demonstrate the requested cross-tab flow.

## D-012: Simulated speech is the automated test boundary

**Decision:** Inject deterministic simulated transcripts through the same speech-input adapter contract used by the browser implementation.

**Why:** Tests can exercise end-to-end flow logic without microphones, browser permissions, network services, or installed voices.

**Alternatives rejected:** Depending on live speech recognition makes tests flaky, device-specific, and unsuitable for clean CI or Docker evaluation. Testing only internal functions would miss adapter-to-flow behavior.

## D-013: Static Docker serving with one-command startup

**Decision:** Build with Vite and serve the static output from a minimal Docker web server, orchestrated by Docker Compose.

**Why:** This makes the prototype easy to run from a clean clone and keeps the runtime surface small.

**Alternatives rejected:** A development server as the production runtime adds unnecessary tooling; a separate app server adds a backend without a core requirement.

## D-014: Optional keyed features never gate the core journey

**Decision:** Do not require keys for startup or core behavior. If an optional feature needs a key and none is configured, show “key not set” and continue with deterministic rules.

**Why:** The public repository and one-command prototype should be usable immediately without secrets.

**Alternatives rejected:** Failing startup on missing credentials or making the core journey depend on a hosted service would violate the self-contained prototype goal.

## D-015: Deliberately narrow product scope

**Decision:** Implement one core gate-to-pharmacy journey and defer other hospital workflows and integrations.

**Why:** A complete, reviewable journey is achievable in the hackathon window and keeps safety and test coverage tractable.

**Alternatives rejected:** A broad hospital navigation product would expand content, data accuracy, and testing needs beyond a focused prototype.
