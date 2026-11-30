# Awaaz Saathi

A hackathon prototype that guides a patient through a sample Indian government hospital journey from the gate to the pharmacy. The guide supports Telugu and Hindi with familiar English words mixed in.

## Run

Run this one command from the repository root:

```sh
docker compose up --build
```

Open [http://localhost:4173](http://localhost:4173). Stop the app with `Ctrl+C`; run `docker compose down` to remove the container.

Use current Chrome or Microsoft Edge for browser speech recognition. The guide also works through typing and tap buttons when speech is unavailable or microphone access is denied. No keys are needed. The first screen makes no network calls and does not request the microphone; voice capture begins only after the patient presses the mic button.

The token and doctor's-advice pages are labelled demonstrations. Department files currently contain safe placeholders because no clinician-approved advice was supplied: they intentionally give no dose, timing, exercise, diet, warning-sign list, or follow-up interval. A treating doctor or pharmacist must supply and review real advice. The app does not diagnose or generate or change a dose. Pharmacist help flags stay in browser storage and synchronize only between tabs at the same origin; they are not delivered to hospital staff.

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
- `src/data/` — bundled hospital, keyword, per-department advice, and optional audio manifest data
- `src/styles/` — responsive and print styles
- `docs/` — architecture and technical notes
