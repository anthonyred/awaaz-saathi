# Awaaz Saathi Project Charter

These instructions govern every session and task in this repository.

## Mission

Build a hackathon prototype: a voice-first guide that takes a patient in an Indian government hospital from the gate to the pharmacy. It supports Telugu and Hindi with English words mixed in.

## Hard constraints

- Keep the repository public.
- Start the app with one `docker compose` command from a clean clone.
- The main screen must load without keys, startup network calls, or microphone access.
- If a feature needs a key and the key is absent, show exactly `key not set` and fall back to deterministic local rules.
- Write at least 300 lines of hand-written code during the hackathon; do not use a starter template.
- Build one core flow, not a full product.

## Scope tiers

- **P0:** Language, problem, confirm, name, token, directions.
- **P1:** Pharmacy explanation, teach-back, pharmacist inbox.
- **P2:** Voice registration, emergency screen, noise and low-confidence handling, button mode.
- **P3:** Optional AI mode, Marathi, live link.

Implement in tier order. Do not start a higher tier while required lower-tier work is incomplete unless the user explicitly changes priority.

## Non-goals

- No hardware.
- No backend.
- No real patient data.
- No diagnosis.

## Engineering principles

- Use small modules with clear interfaces.
- Put all user-facing text in content files keyed by language and prompt id.
- Keep behavior deterministic and model the journey as an explicit finite state machine.
- Provide a tap equivalent for every voice step.
- Never diagnose or change a dose.
- Emergency words interrupt any step and take precedence over normal input handling.

## Definition of done

Every task is complete only when its tests pass, the Docker gate passes from a clean clone, relevant documents are updated, and the task is recorded in one small commit with a clear message.

## Ambiguous requirements

If a requirement is ambiguous, stop before implementing the dependent work and ask the user a concise clarification. Do not guess or silently choose an interpretation.
