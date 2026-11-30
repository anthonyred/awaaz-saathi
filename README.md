# Awaaz Saathi

A hackathon prototype that guides a patient through a sample Indian government hospital journey from the gate to the pharmacy. The guide supports Telugu and Hindi with familiar English words mixed in.

## Run

Run this one command from the repository root:

```sh
docker compose up --build
```

Open [http://localhost:4173](http://localhost:4173). Stop the app with `Ctrl+C`; run `docker compose down` to remove the container.

Use current Chrome or Microsoft Edge for browser speech recognition. The guide also works through typing and tap buttons when speech is unavailable or microphone access is denied. No keys are needed. The first screen makes no third-party requests and does not request the microphone; it loads app bundles and self-hosted assets from the same local origin. Voice capture begins only after the patient presses the mic button.

The token is synthetic (`AS-001`). A separate Doctor screen opens in another tab, lets a doctor enter structured instructions for that token, and sends the note to the patient tab while both are open. Do not enter real patient details. Empty fields show “Ask your doctor”; entered free text is shown exactly as typed and is not translated or extended. The app has no prefilled medical instructions, does not diagnose, and has no drug or dose fields. Doctor notes remain in page memory for this session; only pharmacist flags persist in this browser's local storage and can be cleared from the inbox. Nothing is sent to hospital staff.

Speech recognition starts only after a mic tap. Its 12-second silence timer begins on the browser's `audiostart` event and never aborts an active recognition session. The mic-level meter also requests microphone access only after that tap. Emergency interruption uses exact whole phrases for chest pain, inability to breathe, heavy bleeding, fainting, or unconsciousness; common single words and ordinary pain descriptions do not trigger it.

## Privacy and limits

This is a demo that uses sample data only. Do not enter real patient details. If you choose voice input, the browser's speech recognition implementation processes the audio and may send it to the browser vendor's online speech service; internet access may be required. Voice recognition starts only after your microphone action. Typed or tapped answers stay in the open page. Speech recognition and speech playback are browser/platform services, not services operated by this app.

Names, symptoms, transcripts, and doctor-entered notes remain in page memory and active same-origin tab messages; they are lost when the page is refreshed or closed. The app does not write them to browser storage or console logs. The only data retained beyond the session is the pharmacist inbox flags in this browser's local storage. Use **Clear all inbox flags** to remove them. This prototype has no backend and does not send text to an app AI model.

A real deployment would need informed consent, encryption, access controls, and legal/privacy review before handling patient information or connecting hospital systems.

Playback tries a recording for the prompt id and selected language, then a browser voice for that same language, then visible text. Telugu is never spoken with a Hindi or English voice. `src/data/recordingList.json` lists the short demo set and exact Telugu/Hindi text. Drop clips into `public/audio/te/<prompt-id>.mp3` or `public/audio/hi/<prompt-id>.mp3`; missing clips are discovered by the playback attempt, with no startup audio requests.

## Tests

Run the deterministic acceptance and scenario tests with:

```sh
npm test
```

The tests use typed simulated voice and require no microphone, key, or speech service.

## Project structure

- `src/app/` — single-page React screens
- `src/modules/` — matching, FSM, speech adapters, teach-back, and local inbox modules
- `src/content/messages.json` — patient-facing text keyed by language and prompt id
- `src/data/` — bundled hospital, exact emergency phrases, doctor note schema, and recording list
- `src/styles/` — responsive and print styles
- `docs/` — architecture and technical notes
