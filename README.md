# Awaaz Saathi

A hackathon prototype for a voice-first guide through an Indian government hospital.

## Run with Docker

From the repository root, run:

```sh
docker compose up --build
```

Open [http://localhost:4173](http://localhost:4173). Stop the service with `Ctrl+C`; to remove it afterward, run `docker compose down`.

The first screen currently contains only the app title and Telugu and Hindi language buttons. No environment variables are required.

## Project layout

- `src/app/` — React application shell
- `src/modules/` — reserved for the architecture modules
- `src/content/` — reserved for language-keyed UI copy
- `src/data/` — reserved for validated local data
- `src/assets/` — bundled assets
- `src/styles/` — application styles
- `public/audio/` — reserved for optional recorded prompts
- `docs/` — architecture and decision records
