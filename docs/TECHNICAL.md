# Technical Notes

## Runtime

Vite builds the React single-page app. Docker uses digest-pinned Node and Nginx images; Nginx serves only static output on port 8080, mapped to `localhost:4173` by Compose. The final container runs as uid 101 with a read-only root filesystem, dropped capabilities, no-new-privileges, a CSP, and standard browser security headers. There is no backend, key, startup API request, or startup microphone request. The browser loads app bundles and self-hosted fonts from the same origin.

## Speech input and emergency handling

`speechInputAdapter.js` creates one recognition object for a session and retains it until the browser's `end` event. Recognition handlers are installed once before `start()`. The 12-second silence timer is armed only by `audiostart`, cleared by `speechstart` or `end`, and reports timeout without calling `abort()` or `stop()`. Duplicate mic taps are ignored. The input-level meter uses `getUserMedia` and Web Audio only after the user taps Listen; it releases its stream after recognition ends. The live status line shows lifecycle events, transcript/confidence, or the reason code. Console events omit transcript and browser message contents.

`languageEngine.js` uses exact whole-phrase matching for only five emergency groups: chest pain, inability to breathe, heavy bleeding, fainting, and unconsciousness. It does not fuzzy-match emergency phrases or use single common words. The emergency screen displays the matched phrase and allows the patient to dismiss a false trigger. Normal department matching stays deterministic and fuzzy.

## Speech output and recordings

Playback is click-driven. It tries a clip at `/audio/<language>/<prompt-id>.mp3`, then a browser voice for that same language, then visible text and a status notice. It never substitutes an English or Hindi voice for Telugu text. The small `src/data/recordingList.json` checklist stores exact Telugu and Hindi strings for demo prompts. Drop named MP3s under `public/audio/te/` or `public/audio/hi/`; the app attempts the convention automatically when that prompt id is replayed. No clip is requested during startup. Hindi-first mode selects `hi-IN` for recognition and `hi-IN` output.

## Doctor instructions

`doctorNoteSchema.js` contains only field ids, option ids, and the seven-step display order. It contains no medical instructions. The Doctor screen opens in a separate tab, accepts synthetic `AS-###` tokens, and holds structured selections plus short free-text entries in page memory. `doctorNoteStore.js` sends bounded, shape-validated messages through a same-origin `BroadcastChannel` to the active patient tab; it does not persist note data. Refreshing either page loses that page's memory. The screen warns against entering real patient details. The safe sample action fills only “ask your doctor” selections and blank free-text fields.

The patient view presents tablet timing, ointment, supplement mixing, exercises, diet, warning signs, and follow-up one at a time. Labels/options come from the fixed language content. Free text is rendered and spoken exactly as entered, without translation or expansion. Missing fields say “Ask your doctor.” Teach-back builds its rubric from the doctor's structured entries; incomplete entries are not graded. Two failed attempts store a local pharmacist help flag, without patient names or transcripts.

## Tests and gate

`npm test` uses simulated speech and mocked browser services, so automated tests need no microphone. Acceptance coverage includes non-emergency headache/knee-pain/mixed phrases, all five emergency groups in Telugu/Hindi/English, recognition timeout and single-session behavior, Hindi-only voice output, clip-first selection, doctor-note synchronization and exact free-text display, and teach-back against entered instructions. `docker compose up --build` runs the tests and production build before serving the static app. The project gate also requires testing from a clean clone.

## Privacy and limitations

This hackathon prototype uses sample data only; do not enter real patient information. Mic-triggered browser speech recognition is processed by the browser vendor's online service and may require internet access. Browser/OS speech synthesis is platform-managed and may process text on user-requested playback. There is no app backend or app AI model endpoint.

Names, symptoms, transcripts, and Doctor free text stay in page memory and active same-origin tab messages; they are not logged or written to app storage. They are lost on refresh or close. Only pharmacist flags persist beyond the session in local browser storage; the inbox's **Clear all inbox flags** action removes them. A real deployment requires informed consent, encryption, access controls, and legal/privacy review before handling patient data.
