# Voice Diagnostics

## Recognition lifecycle review

| Suspected cause | Evidence in current code | Behaviour |
|---|---|---|
| Recognition starts outside a user gesture | `listen()` is called by the guide mic button or a language-specific mic-test button. | No recognition starts during first render or page navigation. |
| A second instance starts before `end` | The adapter returns the same active promise while recognition is active and clears it only in `onend`. | Rapid taps cannot create overlapping recognizers. |
| Timers or screen changes call `abort()` / `stop()` | The production adapter has no recognizer abort/stop calls. The 12-second timer resolves with `timeout` but leaves the browser session alive. | A timeout cannot cancel speech in progress or race with a delayed result. |
| Handlers register after `start()` | All event handlers are assigned before `recognition.start()`. | Event names and non-identifying metadata appear in the page and console. Transcript and browser message text stay in the active page only and are excluded from console logs. |
| Wrong locale | Adapter locales are `te-IN`, `hi-IN`, and `en-IN`. | Browser/service support can vary; Mic test buttons isolate each locale. |
| Silence timer begins too early | The timer is armed only by `audiostart`, cleared at `speechstart`, and rearmed on `speechend`. | Silence reports `timeout` after 12 seconds without aborting recognition. Browser `no-speech` remains its own reason. |
| Permission is repeatedly requested | Microphone and meter requests happen only after an explicit mic button. | Browser reason codes such as `not-allowed`, `audio-capture`, `network`, and `language-not-supported` stay visible. |

An abort error not initiated by this app is preserved as the browser's `aborted` reason. This implementation does not issue an abort itself. The page displays the current state, transcript and confidence, or exact reason; the input meter shows whether audio energy is arriving.

## Speech output

Playback is user-triggered from Repeat. It checks the exact prompt-id/language recording path first, then a browser voice matching the selected language, and finally visible text with a notice. Telugu text is never spoken through a Hindi or English voice. Drop demo MP3s at `public/audio/<language>/<prompt-id>.mp3`; `src/data/recordingList.json` contains the prompt ids and exact Telugu/Hindi text. Missing clips are checked only on playback, not at startup.

## Verify in Chrome or Edge

1. Run `docker compose up --build` and open `http://localhost:4173` in Chrome or current Microsoft Edge.
2. Choose **Mic test**, then separately press English India, Hindi, and Telugu. Accept the microphone prompt if you want live recognition and speak a short phrase in that language.
3. Inspect the on-screen event list or DevTools Console entries prefixed `[Awaaz Saathi speech input]`. Expected events include `start-request`, `listening`, `audiostart`, `speechstart`, `speechend`, `result-event`, `heard`, and `end`; actual browser event sequences vary. Errors retain their native reason.
4. Return to the guide. Speak Hindi `घुटने में दर्द` and Telugu `మోకాలి నొప్పి`; each should be shown with the transcript and confidence and match Orthopedics. A timeout never calls abort/stop. Test the five explicit emergency phrase groups and ordinary headache/knee-pain phrases separately.

Automated tests inject simulated voice and mocked browser events, so they need no microphone, permissions, installed voices, or recognition service. They check the 12-second timer lifecycle, one active recognition object, Hindi/Telugu transcript cases, exact emergency phrases, and same-language speech-output fallback policy.
