# Voice Diagnostics

## Code review findings

| Symptom checked | Evidence before this change | Change and current behaviour |
|---|---|---|
| Recognition starts outside a user gesture | Recognition was already called from the mic button handler. | Kept user-click-only recognition; the mic test buttons also call it directly. There is no automatic recognition. |
| Two recognition instances overlap | `listen()` stopped the active instance and immediately constructed another; rapid clicks could race. | A pending request is shared until the browser emits `end`; the UI also tracks its active request. Contract test verifies one instance for repeated calls. |
| Automatic restart loop | No restart-on-end handler existed. | No automatic restart is added. A patient must tap again. |
| Result handlers attached too late | `onresult` and other handlers were assigned before `start()`. | Preserved that order and added logging for start, audio, sound, speech, result, no-match, errors, timeout, abort, and end events. |
| Incorrect locale codes | Adapter used `te-IN`, `hi-IN`, and `en-IN`. | Kept these locale values; the mic test displays the selected locale and native browser events. Whether a recognition service supports them is browser/device dependent. |
| Silence timeout fires too early | The adapter had an 8-second timer. This code alone does not prove that eight seconds caused a reported failure. | Kept the explicit eight-second prototype timeout, now logged as a `timeout` event and shown in the live status. `no-speech` from the browser remains distinct. |
| Permission handling | Permission errors were mapped to a generic `permission_denied` reason. | Preserve the browser's exact `not-allowed` / `service-not-allowed` reason in the live status and console; map it to the localized staff-safe fallback. No repeated permission prompts occur automatically. |
| Output fails to start in a gesture | A render effect called `speechSynthesis.speak()` on screen changes, which can be rejected by autoplay/user-gesture policies. | Removed automatic output. Speech or clip playback starts only when the patient taps Repeat. Text stays visible. |
| Missing Telugu playback voice | Output returned text-only if the chosen language had no voice. | Inventory voices by Telugu, Hindi, and English; report missing language voices, use a recorded clip first, then the selected voice, and for Telugu fall back to Hindi then English with a visible notice. |
| Input fails without microphone | Typed input and tap controls already existed, though tap choices may be revealed after failures or by the tap-mode button. | Kept typed input on applicable voice steps and the visible tap-mode action. No flow transition requires microphone access. |

## Mic test in Chrome or Edge

1. Run `docker compose up --build` and open `http://localhost:4173` in current Chrome or Microsoft Edge.
2. Choose Telugu or Hindi, then press **Mic test**. The page lists installed playback voices for all three languages.
3. Press **English India test**, **Hindi test**, or **Telugu test**. Accept the browser microphone prompt only if you want to test real recognition. Say a short phrase and inspect the on-screen events and DevTools Console entries prefixed `[Awaaz Saathi speech input]`.
4. Repeat with the microphone blocked to observe `not-allowed`; wait without speaking to observe `no-speech` or the eight-second `timeout`. Close the page or reload to reset browser site permissions.
5. Return to the guide. On a voice step, check the live status line (`idle`, `listening`, `heard` with transcript/confidence, or the exact error reason). Repeat starts the current prompt from that click. Type or tap to continue if recognition is unavailable.

Recognition requires a secure context (localhost qualifies), a user gesture, browser permission, and an available browser speech service. A `network` error, missing language service, or no installed output voice can be an environment limitation; the mic test makes these observable and the deterministic typed/tap path remains available. Automated tests use simulated voice and never require a microphone, installed voice, permission, or external speech service.
