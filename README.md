# Awaaz Saathi

A hackathon prototype that guides a patient through a sample Indian government hospital journey from the gate to the pharmacy. The guide supports Telugu and Hindi with familiar English words mixed in.

## Run

Run this one command from the repository root:

```sh
docker compose up --build
```

Open [http://localhost:4173](http://localhost:4173). Stop the app with `Ctrl+C`; run `docker compose down` to remove the container.

Use current Chrome or Microsoft Edge for browser speech recognition. The guide also works through typing and tap buttons when speech is unavailable or microphone access is denied. No keys are needed. The first screen makes no network calls and does not request the microphone; voice capture begins only after the patient presses the mic button.

The token is synthetic (`AS-001`). A separate Doctor screen opens in another tab, lets a doctor enter structured instructions for that token, and synchronizes the note locally to the patient tab. Do not enter real patient details. Empty fields show “Ask your doctor”; entered free text is shown exactly as typed and is not translated or extended. The app has no prefilled medical instructions, does not diagnose, and has no drug or dose fields. Doctor notes and pharmacist flags stay in this browser profile; they are not sent to hospital staff.

Speech recognition starts only after a mic tap. Its 12-second silence timer begins on the browser's `audiostart` event and never aborts an active recognition session. The mic-level meter also requests microphone access only after that tap. Emergency interruption uses exact whole phrases for chest pain, inability to breathe, heavy bleeding, fainting, or unconsciousness; common single words and ordinary pain descriptions do not trigger it.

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
