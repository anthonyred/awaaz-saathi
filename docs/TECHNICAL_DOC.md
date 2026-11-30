# Awaaz Saathi — Technical Document

## Problem and target users

Low-literacy, elderly, and rural patients visiting Telangana government hospitals can struggle with English-only signs, choosing the right department, navigating unfamiliar buildings, and understanding prescriptions that include non-tablet items such as ointments and supplements. The intended context includes large public facilities such as Gandhi Hospital, Osmania General Hospital, and TIMS Sanathnagar, as well as district and tribal-area hospitals such as Adilabad. The prototype uses sample hospital data and is not an official guide for any named hospital.

The hackathon scope is one core journey from hospital entry through routing, registration, directions, a doctor's instructions, teach-back, and a local pharmacist-help flag. It demonstrates how spoken Telugu or Hindi, code-mixed with familiar English words, and large tap choices can reduce navigation friction. It is not a clinical record, hospital system, or substitute for staff.

## Solution and architecture

Awaaz Saathi is a voice-first, single-page browser application built with React and Vite. Docker builds the static files and a small Nginx image serves them. There is no application backend. Local JSON files provide hospital routes, keywords, emergency phrases, and language-keyed prompts. The app uses an explicit deterministic finite state machine (FSM):

```text
Language → Symptom Routing → Registration → Token Slip → Directions
         → Doctor's Instructions → Teach-Back → Pharmacist Flag
```

Emergency phrase detection interrupts the active state and presents the red Casualty screen. The flow supports back, repeat, language switch, and tap equivalents for voice steps. Fuzzy keyword matching supports Telugu script, Devanagari, romanised forms, English, and mixed phrases; an ambiguous match asks the user to clarify.

The separate Doctor tab accepts a synthetic token and structured instruction choices, plus short free-text fields. While both tabs are open, it sends a validated note through a same-origin browser cross-tab channel. The note is held in page memory, not persisted. The Patient tab displays fixed phrase-library renderings for structured choices in plain Telugu or Hindi. Doctor free text is presented as entered without translation or extension. Missing values say “Ask your doctor.” Teach-back checks only the available doctor's entries for ointment use and tablet timing. It does not create a dose, add a drug, diagnose, or modify an instruction. An unresolved teach-back can create a pharmacist-help flag in local browser storage; that inbox is local to the browser and does not contact staff.

Key implementation areas:

- `src/app/` renders the patient, Doctor, and Pharmacist screens.
- `src/modules/` contains the FSM, language matching, speech adapters, teach-back evaluator, and local inbox stores.
- `src/data/` and `src/content/messages.json` contain schemas, sample routes/keywords, and user-facing copy.
- `docker/` configures the static Nginx server and browser security headers.

## Voice and failure handling

Input uses the browser Web Speech API (`SpeechRecognition` or its vendor-prefixed equivalent) only after the user presses the microphone control. Recognition language follows the selected Hindi or Telugu language. The adapter exposes lifecycle status, transcript, confidence, detected script, and explicit failure reason codes. Silence/no-speech and low-confidence results are surfaced for retry; a post-audio-start timeout is used, and after retry the UI can expose tap choices. Permission denial, unsupported browsers, network errors, or absent recognition do not block the typed and tap paths. A typed simulated-voice path lets automated tests exercise recognition results without a real microphone.

Department matching normalizes input and scores configured multilingual and code-mixed aliases. A tie asks a clarifying question; uncertain input is not silently treated as a confident match. Emergency interception runs before ordinary matching and accepts only configured whole phrases for chest pain, inability to breathe, heavy bleeding, fainting, and unconsciousness. The red Casualty screen shows the matched phrase and lets the user indicate that it is not an emergency.

Output uses `SpeechSynthesis` only for the selected language. For each prompt it prefers a matching recorded clip, then a same-language browser voice, then visible text with a notice. It does not speak Telugu using a Hindi or English voice. Playback is user-triggered and replayable. Browser speech recognition can rely on the browser vendor's online service; therefore voice recognition is not an offline capability of this prototype.

## Offline and low-cost deployment blueprint

The deployment concept aims to pilot without connecting to hospital information systems:

- **QR standee:** place a printed QR code at an entrance or help desk that opens the hosted guide in a patient's browser. This is a proposed distribution option, not an app feature.
- **Basic-phone call:** a separately operated recorded-audio/IVR phone line could provide a limited menu journey for patients without a smartphone. Telephony, hosting, and voice content would be a separate service and are not implemented in this repository.
- **Fixed “Awaaz Points”:** a kiosk/tablet at selected locations could open the static app in kiosk mode and play locally bundled recordings. Passive NFC tap points could link to the relevant route or step. These physical points, NFC tags, and kiosk hardware are deployment proposals only; they are not part of this software prototype.

Static assets and bundled audio can be served from a low-cost local host or cached installation. The UI and tap flow may remain usable when the static files are available locally, but browser speech recognition can require an internet connection and vendor service; do not describe voice recognition as offline. A real pilot still needs accurate facility-approved routes and content, consent, accessibility review, clinical/legal review, and an operational owner for the phone or kiosk channels.

## Privacy, safety, and limitations

This hackathon demo uses sample data only; do not enter real patient information. Browser speech recognition is processed by the browser vendor's online service and may transmit audio outside the app. There is no application backend or app AI-model endpoint. Names, symptoms, transcripts, and Doctor free text stay in page memory and active same-origin tab messages and are lost when the page is refreshed or closed. They are not written to app storage or console logs. Only pharmacist flags persist beyond the session in local browser storage, and the inbox provides a clear-data control.

The app is a navigation and communication prototype, not a diagnostic or prescribing tool. It must never diagnose or invent, extend, or change a dose or other doctor's instruction. Free text is shown exactly as entered; missing fields ask the patient to consult their doctor. The local pharmacist inbox is not a real delivery channel and does not notify hospital personnel. Speech availability and recognition accuracy vary by browser, device, language support, accent, and environment. Sample routes and content must not be relied on as current real-hospital directions.

A real hospital deployment requires informed consent, encryption in transit and at rest, access controls, retention and deletion policy, clinical validation, and legal/privacy review before handling patient information or connecting any institutional service.
