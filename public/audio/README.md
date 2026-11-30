# Demo voice recordings

`src/data/recordingList.json` is the recording checklist. For each listed prompt id, drop an MP3 at `public/audio/te/<prompt-id>.mp3` or `public/audio/hi/<prompt-id>.mp3`.

Example: `public/audio/te/prompt.problem.mp3`. Playback checks that prompt and language path only after the user presses Replay; a missing clip falls through to a browser voice for the same language and then visible text. There are no startup audio requests.

Record the exact text beside each id in `recordingList.json`. Do not add Telugu clips under Hindi paths or vice versa.
