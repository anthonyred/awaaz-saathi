# Awaaz Saathi

**Awaaz Saathi helps patients navigate a sample Telangana government hospital journey from the gate to the pharmacy.**
**It uses Telugu or Hindi with familiar English words, voice where available, and large tap alternatives at every step.**

## Run in under two minutes

### Docker (recommended)

From the repository root, run:

```sh
docker compose up --build
```

Open [http://localhost:4173](http://localhost:4173). This builds and starts the static app. Stop it with `Ctrl+C` or run `docker compose down`.

### Local development

With Node.js 24 installed, from the repository root run this one-line command on macOS/Linux/Git Bash:

```sh
npm ci && npm run dev
```

On PowerShell, run `npm ci; if ($?) { npm run dev }`. Open the URL Vite prints (normally `http://localhost:5173`).

## Quick demo

1. In current Chrome or Microsoft Edge, choose **Hindi** and try the voice flow by pressing the microphone button and saying a symptom such as “घुटने में दर्द”. If voice is unavailable, type the phrase or use the tap choices. Mic access is requested only after pressing the microphone button.
2. Follow the department confirmation, sample name/skip, token slip and directions. Use **Doctor's instructions** to open the Doctor tab; both tabs must remain open for the demo channel.
3. In the Doctor tab, keep sample token `AS-001`. **Fill safe sample note** is deliberately blank. To enable the teach-back demo, enter fictional structured values for tablet timing/days and ointment site/amount/frequency, then save/send. The patient tab receives the note while both tabs are open.
4. Continue through the instructions and teach-back. Give an incorrect ointment answer twice (or mark a teach-back item unsure twice) to create a pharmacist flag. Open **Pharmacist inbox** in the patient tab to see the locally stored flag; it is not sent to hospital staff. The inbox also has a **Seed a sample flag** button for a quick inbox-only demo.

Use only fictional demo instructions in the Doctor tab; do not use real patient data. Browser speech recognition may require internet access and is processed by the browser vendor's service.

## Privacy & safety

This prototype uses sample data only, has no backend, and does not diagnose or generate medical advice. It repeats doctor-entered fields; missing entries say “Ask your doctor.” Names, symptoms, transcripts and Doctor notes are session-only. Only pharmacist flags persist in local browser storage, with a clear-data control in the inbox. Browser speech recognition may send audio to the browser vendor's online service. A real deployment requires consent, encryption, access controls, and clinical and legal review.

## Checks

```sh
npm test
npm run build
```

Docker runs the test suite and production build before serving static files. Tests use simulated input and need no microphone or speech service.

See [docs/TECHNICAL_DOC.md](docs/TECHNICAL_DOC.md), [docs/TECHNICAL.md](docs/TECHNICAL.md), and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for technical details.
