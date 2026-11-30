import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import hospital from '../src/data/hospital.json' with { type: 'json' };
import keywordTables from '../src/data/keywordTables.json' with { type: 'json' };
import recordingList from '../src/data/recordingList.json' with { type: 'json' };
import { DOCTOR_INSTRUCTION_ORDER, doctorInstructionText, doctorTeachBackRubric, sampleDoctorNote } from '../src/data/doctorNoteSchema.js';
import content from '../src/content/messages.json' with { type: 'json' };
import { validateStartupData } from '../src/data/validateData.js';
import { detectCapabilities } from '../src/modules/capabilityDetection.js';
import { createSimulatedVoiceAdapter } from '../src/modules/simulatedVoiceAdapter.js';
import { createSpeechInputAdapter, SPEECH_CONFIDENCE_THRESHOLD, SPEECH_TIMEOUT_MS } from '../src/modules/speechInputAdapter.js';
import { createSpeechOutputAdapter } from '../src/modules/speechOutputAdapter.js';
import { createInputLevelMeter } from '../src/modules/inputLevelMeter.js';
import { detectEmergency, matchDepartment, MAX_INPUT_CHARACTERS, normalizeText } from '../src/modules/languageEngine.js';
import { evaluateTeachBack } from '../src/modules/teachBackEvaluator.js';
import { addTeachBackFlag, acknowledgeInboxItem, clearInbox, PHARMACIST_INBOX_KEY, readInbox, seedSampleFlag, subscribeInbox } from '../src/modules/pharmacistInboxStore.js';
import { saveDoctorNote, subscribeDoctorNotes, validateDoctorNote } from '../src/modules/doctorNoteStore.js';
import { createInitialFlowState, currentPromptId, transitionFlow } from '../src/modules/flowMachine.js';
import { FLOW_STEPS } from '../src/modules/flowDefinition.js';

function reachTeachBack() {
  let state = createInitialFlowState();
  state = transitionFlow(state, { type: 'CHOOSE_LANGUAGE', language: 'hi' });
  state = transitionFlow(state, { type: 'SET_DOCTOR_NOTE', note: {
    ...sampleDoctorNote('AS-001'), tabletFood: 'beforeFood', tabletDays: '5',
    ointmentSite: 'knee', ointmentAmount: 'peaSize', ointmentFrequency: 'onceDaily',
  } });
  for (const event of [
    { type: 'SUBMIT_TEXT', text: 'knee pain' },
    { type: 'CONFIRM', answer: 'yes' },
    { type: 'SKIP_NAME' },
  ]) state = transitionFlow(state, event);
  for (let index = 0; index < 30 && state.step !== 'remember'; index += 1) state = transitionFlow(state, { type: 'ADVANCE' });
  state = transitionFlow(state, { type: 'ADVANCE' });
  assert.equal(state.step, 'teachback');
  return state;
}

function makeStorageEnvironment() {
  const values = new Map();
  const channels = [];
  class FakeBroadcastChannel {
    constructor(name) { this.name = name; this.closed = false; channels.push(this); }
    postMessage(data) {
      for (const channel of channels) {
        if (channel !== this && !channel.closed && channel.name === this.name) queueMicrotask(() => channel.onmessage?.({ data }));
      }
    }
    close() { this.closed = true; }
  }
  const listeners = new Map();
  return {
    localStorage: {
      getItem: (key) => values.get(key) ?? null,
      setItem: (key, value) => values.set(key, value),
      removeItem: (key) => values.delete(key),
      keys: () => [...values.keys()],
    },
    BroadcastChannel: FakeBroadcastChannel,
    addEventListener: (name, listener) => listeners.set(name, listener),
    removeEventListener: (name) => listeners.delete(name),
    channels,
  };
}

test('hospital, precise emergency phrases, doctor-note schema, and content validate', () => {
  assert.deepEqual(validateStartupData({ hospital, keywords: keywordTables, content, recordingList }), []);
  assert.equal(hospital.departments.find((item) => item.id === 'orthopedics').roomPromptId, 'place.room12');
  for (const language of ['te', 'hi', 'en']) assert.ok(content[language]['direction.orthopedics.3']);
});

test('runtime image is digest-pinned, non-root, read-only, and serves security headers', async () => {
  const dockerfile = await readFile(new URL('../Dockerfile', import.meta.url), 'utf8');
  const nginx = await readFile(new URL('../docker/nginx.conf', import.meta.url), 'utf8');
  const compose = await readFile(new URL('../docker-compose.yml', import.meta.url), 'utf8');
  assert.match(dockerfile, /FROM node:[^\s]+@sha256:[a-f0-9]{64}/u);
  assert.match(dockerfile, /FROM nginx:[^\s]+@sha256:[a-f0-9]{64}/u);
  assert.match(dockerfile, /USER 101:101/u);
  assert.match(dockerfile, /pid\s+\/run\/nginx\.pid;#pid\s+\/tmp\/nginx\.pid;/u);
  assert.match(nginx, /Content-Security-Policy/u);
  assert.match(nginx, /X-Content-Type-Options "nosniff"/u);
  assert.match(nginx, /X-Frame-Options "DENY"/u);
  assert.match(nginx, /Referrer-Policy "no-referrer"/u);
  assert.match(compose, /read_only: true/u);
  assert.match(compose, /cap_drop:/u);
  assert.match(compose, /no-new-privileges:true/u);
});

test('knee pain leads to Orthopedics, Room 12', () => {
  let state = transitionFlow(createInitialFlowState(), { type: 'CHOOSE_LANGUAGE', language: 'te' });
  const voice = createSimulatedVoiceAdapter().submit('knee pain');
  state = transitionFlow(state, { type: 'SUBMIT_TEXT', text: voice.transcript });
  assert.equal(state.step, 'confirm');
  assert.equal(state.departmentId, 'orthopedics');
  assert.equal(hospital.departments.find((item) => item.id === state.departmentId).roomPromptId, 'place.room12');
});

test('ambiguous pain asks a clarifying question; no match defaults to General Medicine', () => {
  const tie = matchDepartment('pain', hospital, keywordTables);
  assert.equal(tie.kind, 'clarify');
  assert.deepEqual(new Set(tie.candidates), new Set(['ent', 'orthopedics']));
  const noMatch = transitionFlow(
    transitionFlow(createInitialFlowState(), { type: 'CHOOSE_LANGUAGE', language: 'hi' }),
    { type: 'SUBMIT_TEXT', text: 'gibberish qzxw' },
  );
  assert.equal(noMatch.departmentId, 'general_medicine');
  assert.equal(noMatch.departmentFallback, true);
});

test('empty, oversized, punctuation-only and Unicode input stay bounded and recoverable', () => {
  let state = transitionFlow(createInitialFlowState(), { type: 'CHOOSE_LANGUAGE', language: 'te' });
  state = transitionFlow(state, { type: 'SUBMIT_TEXT', text: '   ' });
  assert.equal(state.step, 'problem');
  assert.equal(state.statusPromptId, 'prompt.retry');
  state = transitionFlow(state, { type: 'SUBMIT_TEXT', text: '!!! 💥 ###' });
  assert.equal(state.step, 'problem');
  assert.equal(state.statusPromptId, 'prompt.retry');
  state = transitionFlow(state, { type: 'SUBMIT_TEXT', text: 'మోకాలి నొప్పి' });
  assert.equal(state.step, 'confirm');
  assert.equal(state.departmentId, 'orthopedics');
  const longText = 'x'.repeat(100_000);
  state = transitionFlow(state, { type: 'SUBMIT_TEXT', text: longText });
  assert.equal(state.statusPromptId, 'prompt.inputTooLong');
  assert.equal(matchDepartment(longText, hospital, keywordTables).kind, 'invalid');
  const bounded = transitionFlow(state, { type: 'SET_INPUT', text: longText });
  assert.equal(Array.from(bounded.inputText).length, MAX_INPUT_CHARACTERS);
});

test('chest pain interrupts every FSM step and opens emergency screen', () => {
  const stepNames = Object.keys(FLOW_STEPS).filter((step) => step !== 'emergency');
  for (const step of stepNames) {
    const interrupted = transitionFlow({ ...createInitialFlowState(), step, language: 'te' }, { type: 'SUBMIT_TEXT', text: 'chest pain' });
    assert.equal(interrupted.step, 'emergency', `emergency did not interrupt ${step}`);
    assert.equal(transitionFlow(interrupted, { type: 'DISMISS_EMERGENCY' }).step, step, `emergency recovery did not restore ${step}`);
  }
  assert.ok(detectEmergency('सीने में दर्द', keywordTables.emergency));
  assert.ok(detectEmergency('నా ఛాతీ pain చాలా ఉంది', keywordTables.emergency));
  for (const phrase of ['కాదు తలనొప్పి మరియు మోకాలి నొప్పి', 'headache and knee pain', 'मेरे घुटने में दर्द और सिरदर्द', 'గుండె pain లేదు']) {
    assert.equal(detectEmergency(phrase, keywordTables.emergency), null, `${phrase} must not trigger`);
  }
  for (const commonWord of ['pain', 'నొప్పి', 'दर्द', 'emergency', 'breath', 'headache', 'knee pain', 'fainting', 'unconscious']) {
    assert.equal(detectEmergency(commonWord, keywordTables.emergency), null, `${commonWord} alone is not an emergency phrase`);
  }
  assert.equal(detectEmergency('తలనొప్పి headache ఉంది, మోకాలి నొప్పి knee pain ఉంది', keywordTables.emergency), null);
  for (const phrase of [
    'ఛాతీ నొప్పి', 'ఊపిరి తీసుకోలేకపోతున్నాను', 'చాలా రక్తం పోతుంది', 'మూర్ఛపోయాను', 'స్పందించడం లేదు',
    'सीने में दर्द', 'सांस नहीं आ रही', 'बहुत खून बह रहा है', 'मैं बेहोश हो गई', 'होश में नहीं हैं',
    'chest pain', "can't breathe", 'heavy bleeding', 'I fainted', 'not responding',
  ]) assert.ok(detectEmergency(phrase, keywordTables.emergency), `${phrase} must trigger`);
  for (const negated of [
    'I do not have chest pain', 'No chest pain', 'not chest pain', 'ఛాతీ నొప్పి లేదు', 'मुझे सीने में दर्द नहीं है',
  ]) assert.equal(detectEmergency(negated, keywordTables.emergency), null, `${negated} is negated`);
  let state = transitionFlow({ ...createInitialFlowState(), step: 'name' }, { type: 'SUBMIT_TEXT', text: 'నేను chest pain అనుభవిస్తున్నాను' });
  assert.equal(state.step, 'emergency');
  assert.equal(state.emergencyTrigger, 'chest pain');
  state = transitionFlow(state, { type: 'DISMISS_EMERGENCY' });
  assert.equal(state.step, 'name');
});

test('knee pain walks the seven doctor-entered instruction items one at a time', () => {
  let state = transitionFlow(createInitialFlowState(), { type: 'CHOOSE_LANGUAGE', language: 'te' });
  const note = { ...sampleDoctorNote('AS-001'), tabletFood: 'beforeFood', tabletDays: '5', ointmentSite: 'knee', ointmentAmount: 'peaSize', ointmentFrequency: 'onceDaily', supplementMix: 'water', exercises: 'Exact note: do only what the doctor wrote.' };
  state = transitionFlow(state, { type: 'SET_DOCTOR_NOTE', note });
  state = transitionFlow(state, { type: 'SUBMIT_TEXT', text: 'knee pain' });
  assert.equal(state.departmentId, 'orthopedics');
  state = transitionFlow(state, { type: 'CONFIRM', answer: 'yes' });
  state = transitionFlow(state, { type: 'SKIP_NAME' });
  state = transitionFlow(state, { type: 'ADVANCE' });
  state = transitionFlow(state, { type: 'ADVANCE' });
  assert.equal(state.step, 'doctorNote');
  state = transitionFlow(state, { type: 'ADVANCE' });
  assert.equal(state.step, 'doctorAdvice');
  const playedSections = [];
  for (let index = 0; index < DOCTOR_INSTRUCTION_ORDER.length; index += 1) {
    playedSections.push(currentPromptId(state));
    state = transitionFlow(state, { type: 'ADVANCE' });
  }
  assert.deepEqual(playedSections, DOCTOR_INSTRUCTION_ORDER.map((sectionId) => `doctor.section.${sectionId}`));
  assert.equal(state.step, 'remember');
  assert.equal(doctorInstructionText('exercises', note, 'te', content), `డాక్టర్ రాసిన వ్యాయామాలు: ${note.exercises}`);
});

test('doctor-entered ointment and tablet timing are checked against the saved selections', () => {
  const note = { ...sampleDoctorNote('AS-001'), tabletFood: 'beforeFood', tabletDays: '5', ointmentSite: 'knee', ointmentAmount: 'peaSize', ointmentFrequency: 'onceDaily' };
  const rubrics = doctorTeachBackRubric(note, 'hi', content);
  const answer = 'घुटना एक मटर जितना दिन में एक बार';
  const result = evaluateTeachBack(answer, rubrics.ointment);
  assert.equal(result.passed, true);
  assert.deepEqual(result.missingFields, []);
  let completed = transitionFlow(reachTeachBack(), { type: 'SUBMIT_TEXT', text: answer });
  assert.equal(completed.step, 'teachback');
  assert.equal(completed.teachBackItemId, 'tabletTiming');
  completed = transitionFlow(completed, { type: 'SUBMIT_TEXT', text: 'खाने से पहले 5 दिन' });
  assert.equal(completed.step, 'done');
  assert.equal(completed.teachBackPassed, true);
});

test('once, a lot fails twice, then routes to pharmacist help and creates a private local flag', () => {
  let state = transitionFlow(reachTeachBack(), { type: 'SUBMIT_TEXT', text: 'once, a lot' });
  assert.equal(state.step, 'teachback');
  assert.equal(state.teachBackAttempts, 1);
  assert.deepEqual(state.teachBackMissing, ['place', 'amount', 'frequency']);
  state = transitionFlow(state, { type: 'SUBMIT_TEXT', text: 'once, a lot' });
  assert.equal(state.step, 'pharmacistHelp');
  assert.equal(state.flagRequestVersion, 1);

  const environment = makeStorageEnvironment();
  const result = addTeachBackFlag(environment, { now: () => new Date('2026-11-30T00:00:00.000Z') });
  assert.equal(result.ok, true);
  assert.equal(readInbox(environment).length, 1);
  assert.equal('patientName' in result.item, false);
  assert.equal('transcript' in result.item, false);
});

test('partial doctor-entered tablet teach-back re-explains only the missing duration', () => {
  const note = { ...sampleDoctorNote('AS-001'), tabletFood: 'beforeFood', tabletDays: '5' };
  const rubric = doctorTeachBackRubric(note, 'hi', content).tabletTiming;
  const result = evaluateTeachBack('खाने से पहले', rubric);
  assert.deepEqual(result.missingFields, ['duration']);
  const state = transitionFlow({ ...reachTeachBack(), teachBackItemId: 'tabletTiming' }, { type: 'SUBMIT_TEXT', text: 'खाने से पहले' });
  assert.deepEqual(state.teachBackMissing, ['duration']);
});

test('pharmacist inbox broadcasts updates and acknowledgements across tabs', async () => {
  const environment = makeStorageEnvironment();
  let crossTabSnapshot = [];
  const unsubscribe = subscribeInbox((items) => { crossTabSnapshot = items; }, environment);
  const saved = addTeachBackFlag(environment);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(crossTabSnapshot.length, 1);
  const acknowledged = acknowledgeInboxItem(saved.item.id, environment);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(acknowledged.items[0].acknowledged, true);
  assert.equal(crossTabSnapshot[0].acknowledged, true);
  unsubscribe();
});

test('pharmacist storage rejects malformed records, caps the inbox, and clears persisted flags', () => {
  const environment = makeStorageEnvironment();
  environment.localStorage.setItem(PHARMACIST_INBOX_KEY, JSON.stringify([
    { id: '<img>', category: 'anything', messagePromptId: '<script>', createdAt: 'invalid', acknowledged: 'yes' },
    { id: 'local-flag-1700000000000-1', category: 'sample_help', messagePromptId: 'inbox.flagDetails', createdAt: '2026-11-30T00:00:00.000Z', acknowledged: false, extra: 'ignored' },
  ]));
  assert.deepEqual(readInbox(environment), []);
  for (let index = 0; index < 100; index += 1) assert.equal(seedSampleFlag(environment).ok, true);
  assert.equal(seedSampleFlag(environment).reason, 'inbox_full');
  assert.equal(readInbox(environment).length, 100);
  assert.deepEqual(clearInbox(environment), { ok: true, items: [] });
  assert.deepEqual(readInbox(environment), []);
});

test('pharmacist cross-tab notifications validate shape and type', () => {
  const environment = makeStorageEnvironment();
  let changes = 0;
  const unsubscribe = subscribeInbox(() => { changes += 1; }, environment);
  const channel = environment.channels[0];
  const initialChanges = changes;
  channel.onmessage({ data: { type: 'inbox_updated', version: 1, extra: 'ignored' } });
  assert.equal(changes, initialChanges);
  channel.onmessage({ data: { type: 'doctor_note_update', version: 1 } });
  assert.equal(changes, initialChanges);
  channel.onmessage({ data: { type: 'inbox_updated', version: 1 } });
  assert.equal(changes, initialChanges + 1);
  unsubscribe();
});

test('doctor notes stay in memory, update by validated cross-tab message, and preserve free text', async () => {
  const environment = makeStorageEnvironment();
  let changedNote = null;
  const unsubscribe = subscribeDoctorNotes((note) => { changedNote = note; }, environment);
  const note = {
    ...sampleDoctorNote('AS-001'), tabletFood: 'beforeFood', tabletDays: '5', ointmentSite: 'knee',
    ointmentAmount: 'peaSize', ointmentFrequency: 'onceDaily', exercises: '  Doctor wrote this exact line.  ',
  };
  const saved = saveDoctorNote(note, environment);
  assert.equal(saved.ok, true);
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(changedNote, saved.note);
  assert.deepEqual(environment.localStorage.keys(), [], 'doctor note must not reach browser storage');
  const displayed = doctorInstructionText('exercises', saved.note, 'hi', content);
  assert.equal(displayed, 'डॉक्टर के लिखे व्यायाम:   Doctor wrote this exact line.  ');
  const markupText = '<img src=x onerror=alert(1)>';
  const safeNote = validateDoctorNote({ ...saved.note, exercises: markupText });
  assert.ok(safeNote, 'ordinary free text remains accepted');
  const rendered = renderToStaticMarkup(React.createElement('p', null, doctorInstructionText('exercises', safeNote, 'en', content)));
  assert.match(rendered, /&lt;img src=x onerror=alert\(1\)&gt;/u, 'React renders free text as escaped text');
  const changedBeforeInvalid = changedNote;
  environment.channels[0].onmessage({ data: { type: 'inbox_updated', version: 1, note: saved.note } });
  assert.equal(changedNote, changedBeforeInvalid, 'unknown message types are ignored');
  environment.channels[0].onmessage({ data: { type: 'doctor_note_update', version: 1, note: { ...saved.note, token: { toString: () => 'AS-001' } } } });
  assert.equal(changedNote, changedBeforeInvalid, 'malformed notes are ignored');
  unsubscribe();
});

test('legacy persistent doctor notes are removed and never read back', async () => {
  const { clearLegacyDoctorNotes, LEGACY_DOCTOR_NOTES_KEY } = await import('../src/modules/doctorNoteStore.js');
  const environment = makeStorageEnvironment();
  environment.localStorage.setItem(LEGACY_DOCTOR_NOTES_KEY, '{"AS-001":{"exercises":"private"}}');
  assert.equal(clearLegacyDoctorNotes(environment), true);
  assert.equal(environment.localStorage.getItem(LEGACY_DOCTOR_NOTES_KEY), null);
});

test('safe sample note adds no clinical instructions and empty fields ask the doctor', () => {
  const note = sampleDoctorNote('AS-001');
  assert.equal(note.tabletFood, 'ask');
  assert.equal(note.tabletDays, '');
  assert.equal(note.exercises, '');
  assert.equal(doctorInstructionText('exercises', note, 'te', content), 'డాక్టర్ రాసిన వ్యాయామాలు: డాక్టర్‌ను అడగండి');
});

test('speech input starts only on request, uses selected language and fixed thresholds', async () => {
  let created;
  class FakeRecognition {
    constructor() { created = this; }
    start() { queueMicrotask(() => this.onresult({ results: [[{ transcript: 'మోకాలి నొప్పి', confidence: 0.5 }]] })); }
    abort() { this.onend?.(); }
  }
  const environment = { SpeechRecognition: FakeRecognition, setTimeout, clearTimeout };
  const capabilities = detectCapabilities({ ...environment, getUserMedia: () => { throw new Error('must not request a microphone'); } });
  assert.equal(capabilities.microphoneRequested, false);
  const result = await createSpeechInputAdapter(environment).listen('te');
  assert.equal(created.lang, 'te-IN');
  assert.equal(result.ok, true);
  assert.equal(result.detectedScript, 'Telugu');
  assert.equal(SPEECH_CONFIDENCE_THRESHOLD, 0.5);
  assert.equal(SPEECH_TIMEOUT_MS, 12000);
});

test('Hindi-first demo uses Hindi recognition and Hindi synthesis', async () => {
  let recognition;
  let utterance;
  class HindiRecognition {
    constructor() { recognition = this; }
    start() {
      this.onaudiostart?.();
      queueMicrotask(() => this.onresult({ results: [[{ transcript: 'घुटने में दर्द', confidence: 0.79 }]] }));
    }
  }
  class FakeUtterance { constructor(text) { this.text = text; utterance = this; } }
  const environment = {
    SpeechRecognition: HindiRecognition,
    SpeechSynthesisUtterance: FakeUtterance,
    speechSynthesis: {
      getVoices: () => [{ name: 'Hindi voice', lang: 'hi-IN' }],
      speak: (item) => queueMicrotask(() => item.onend()),
      cancel: () => {},
    },
    setTimeout, clearTimeout,
  };
  const state = transitionFlow(createInitialFlowState(), { type: 'CHOOSE_LANGUAGE', language: 'hi' });
  assert.equal(state.language, 'hi');
  const input = await createSpeechInputAdapter(environment).listen(state.language);
  assert.equal(recognition.lang, 'hi-IN');
  assert.equal(input.transcript, 'घुटने में दर्द');
  assert.equal(input.confidence, 0.79);
  const output = await createSpeechOutputAdapter({ environment }).replay('prompt.problem', state.language, 'आपको क्या परेशानी है?');
  assert.equal(output.mode, 'synthesis');
  assert.equal(utterance.lang, 'hi-IN');
  assert.equal(utterance.text, 'आपको क्या परेशानी है?');
});

test('low-confidence emergency transcript remains available for emergency-first matching', async () => {
  class FakeRecognition {
    start() { queueMicrotask(() => this.onresult({ results: [[{ transcript: 'chest pain', confidence: 0.2 }]] })); }
    abort() { this.onend?.(); }
  }
  const environment = { SpeechRecognition: FakeRecognition, setTimeout, clearTimeout };
  const result = await createSpeechInputAdapter(environment).listen('en');
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'low_confidence');
  assert.equal(result.transcript, 'chest pain');
  assert.ok(detectEmergency(result.transcript, keywordTables.emergency));
});

test('speech silence timeout starts after audio-start, lasts 12 seconds, and never aborts an active session', async () => {
  let timeoutCallback;
  let timeoutDuration;
  let instances = 0;
  let abortCalls = 0;
  let created;
  class SilentRecognition {
    constructor() { instances += 1; created = this; }
    start() {}
    abort() { abortCalls += 1; }
  }
  const environment = {
    SpeechRecognition: SilentRecognition,
    setTimeout: (callback, duration) => { timeoutCallback = callback; timeoutDuration = duration; return 1; },
    clearTimeout: () => {},
  };
  const adapter = createSpeechInputAdapter(environment);
  const pending = adapter.listen('hi');
  assert.equal(timeoutCallback, undefined, 'timer must wait for audiostart');
  assert.equal(adapter.listen('te'), pending, 'overlapping starts share the one live request');
  assert.equal(instances, 1);
  created.onaudiostart();
  assert.equal(SPEECH_TIMEOUT_MS, 12000);
  assert.equal(timeoutDuration, 12000);
  assert.equal(abortCalls, 0);
  timeoutCallback();
  assert.equal((await pending).reason, 'timeout');
  assert.equal(abortCalls, 0);
  assert.equal(adapter.listen('te'), pending, 'timeout does not release the instance before its end event');
  assert.equal(instances, 1);
  created.onend();
  const next = adapter.listen('te');
  assert.equal(instances, 2, 'a new instance may start after end');
  created.onend();
  assert.equal((await next).reason, 'no-speech');
  const simulated = createSimulatedVoiceAdapter().submit('घुटने में दर्द');
  assert.equal(simulated.simulated, true);
  assert.equal(simulated.detectedScript, 'Devanagari');
});

test('recognition preserves exact browser error codes and shares one active recognition', async () => {
  let instances = 0;
  let created;
  class OneRecognition {
    constructor() { instances += 1; created = this; }
    start() { this.onstart?.(); }
    abort() { this.onend?.(); }
  }
  const environment = { SpeechRecognition: OneRecognition, setTimeout, clearTimeout };
  const adapter = createSpeechInputAdapter(environment);
  const events = [];
  const first = adapter.listen('hi', { onEvent: (event) => events.push(event) });
  const second = adapter.listen('te', { onEvent: (event) => events.push(event) });
  assert.equal(instances, 1);
  assert.equal(first, second);
  created.onerror({ error: 'network' });
  created.onend();
  assert.equal((await first).reason, 'network');
  assert.ok(events.some((event) => event.type === 'listening'));
  assert.ok(events.some((event) => event.type === 'error' && event.reason === 'network'));
});

test('synchronous recognition start failures return a reason-coded result', async () => {
  class ThrowingRecognition { start() { throw Object.assign(new Error('already started'), { name: 'InvalidStateError' }); } }
  const adapter = createSpeechInputAdapter({ SpeechRecognition: ThrowingRecognition, setTimeout, clearTimeout });
  assert.equal((await adapter.listen('te')).reason, 'invalid-state');
});

test('microphone denial remains a clear reason code and never logs a transcript', async () => {
  class DeniedRecognition { start() { throw Object.assign(new Error('permission denied'), { name: 'NotAllowedError' }); } }
  const denied = await createSpeechInputAdapter({ SpeechRecognition: DeniedRecognition, setTimeout, clearTimeout }).listen('hi');
  assert.equal(denied.reason, 'not-allowed');

  let recognition;
  class TranscriptRecognition {
    constructor() { recognition = this; }
    start() { queueMicrotask(() => { this.onresult({ results: [[{ transcript: 'Private Patient Name', confidence: 0.88 }]] }); this.onend(); }); }
  }
  const originalInfo = console.info;
  const logged = [];
  console.info = (...args) => logged.push(args);
  try {
    const events = [];
    const result = await createSpeechInputAdapter({ SpeechRecognition: TranscriptRecognition, setTimeout, clearTimeout }).listen('en', { onEvent: (event) => events.push(event) });
    assert.equal(result.transcript, 'Private Patient Name');
    assert.ok(events.some((event) => event.transcript === 'Private Patient Name'), 'session UI receives the recognized text');
    assert.equal(JSON.stringify(logged).includes('Private Patient Name'), false, 'console logs exclude transcript contents');
    assert.equal(JSON.stringify(logged).includes('permission denied'), false, 'console logs exclude browser message text');
  } finally { console.info = originalInfo; }
  assert.ok(recognition);
});

test('back, repeat, language switch, and restart preserve bounded flow state', () => {
  for (const step of Object.keys(FLOW_STEPS)) {
    const initial = { ...createInitialFlowState(), step, language: 'te', history: ['problem'] };
    const repeated = transitionFlow(initial, { type: 'REPEAT' });
    assert.equal(repeated.step, step);
    assert.equal(repeated.repeatVersion, initial.repeatVersion + 1);
    const switched = transitionFlow(repeated, { type: 'SWITCH_LANGUAGE', language: 'hi' });
    assert.equal(switched.step, step);
    assert.equal(switched.language, 'hi');
    assert.equal(transitionFlow(switched, { type: 'BACK' }).step, 'problem');
  }
  const progressed = transitionFlow({ ...createInitialFlowState(), patientName: 'ephemeral' }, { type: 'START_OVER' });
  assert.equal(progressed.step, 'language');
  assert.equal(progressed.patientName, '');
});

test('a refreshed flow starts a new session without restoring a name or symptom', () => {
  let active = transitionFlow(createInitialFlowState(), { type: 'CHOOSE_LANGUAGE', language: 'hi' });
  active = transitionFlow(active, { type: 'SUBMIT_TEXT', text: 'knee pain' });
  active = transitionFlow(active, { type: 'CONFIRM', answer: 'yes' });
  active = transitionFlow(active, { type: 'SUBMIT_TEXT', text: 'Private Patient Name' });
  assert.equal(active.patientName, 'Private Patient Name');
  const afterRefresh = createInitialFlowState();
  assert.equal(afterRefresh.step, 'language');
  assert.equal(afterRefresh.patientName, '');
  assert.equal(afterRefresh.inputText, '');
  assert.equal(afterRefresh.language, null);
});

test('speech output never plays Telugu with another language voice and Hindi mode stays Hindi', async () => {
  const spoken = [];
  class FakeUtterance { constructor(text) { this.text = text; } }
  const environment = {
    SpeechSynthesisUtterance: FakeUtterance,
    speechSynthesis: {
      getVoices: () => [{ name: 'Hindi voice', lang: 'hi-IN' }, { name: 'Second Hindi voice', lang: 'hi-IN' }, { name: 'English voice', lang: 'en-IN' }],
      speak: (utterance) => { spoken.push(utterance); },
      cancel: () => {},
    },
  };
  const output = createSpeechOutputAdapter({ environment });
  const teluguStatus = output.getVoiceStatus('te');
  assert.equal(teluguStatus.available, false);
  assert.equal(teluguStatus.reason, 'missing_voice');
  const result = await output.speak('prompt.problem', 'te', 'Telugu words');
  assert.equal(result.mode, 'text');
  assert.equal(result.reason, 'missing_voice');
  assert.equal(spoken.length, 0);
  const hindiStatus = output.getVoiceStatus('hi');
  assert.equal(hindiStatus.available, true);
  assert.equal(hindiStatus.voice.name, 'Hindi voice');
  const doctorStatus = output.getVoiceStatus('hi', 'doctor');
  assert.equal(doctorStatus.distinctVoice, true);
  assert.equal(doctorStatus.voice.name, 'Second Hindi voice');
  const first = output.speak('prompt.one', 'hi', 'first');
  const second = output.speak('prompt.two', 'hi', 'second');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].lang, 'hi-IN');
  spoken[0].onend();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(spoken.length, 2);
  spoken[1].onend();
  assert.equal((await first).locale, 'hi-IN');
  assert.equal((await second).voice, 'Hindi voice');
});

test('recorded prompt clips are tried by exact language and prompt id before synthesis', async () => {
  const played = [];
  class FakeAudio {
    constructor(src) { this.src = src; played.push(src); }
    play() { this.onended?.(); return Promise.resolve(); }
    pause() {}
  }
  const output = createSpeechOutputAdapter({
    environment: { Audio: FakeAudio },
    recordingList: { 'prompt.problem': { te: 'Telugu exact text', hi: 'Hindi exact text' } },
  });
  const result = await output.replay('prompt.problem', 'te', 'Telugu exact text');
  assert.equal(result.mode, 'clip');
  assert.deepEqual(played, ['/audio/te/prompt.problem.mp3']);
});

test('microphone meter requests a stream only when started and releases its track', async () => {
  let stopped = false;
  let sampled = false;
  const environment = {
    navigator: { mediaDevices: { getUserMedia: async () => ({ getTracks: () => [{ stop: () => { stopped = true; } }] }) } },
    requestAnimationFrame: (callback) => { if (!sampled) { sampled = true; callback(); } return 7; },
    cancelAnimationFrame: () => {},
    AudioContext: class {
      createMediaStreamSource() { return { connect() {} }; }
      createAnalyser() { return { fftSize: 4, getByteTimeDomainData: (samples) => samples.fill(148) }; }
      close() { return Promise.resolve(); }
    },
  };
  const meter = createInputLevelMeter(environment);
  let level = null;
  assert.equal(stopped, false);
  assert.equal(await meter.start((value) => { level = value; }), true);
  assert.ok(level > 0);
  meter.stop();
  assert.equal(stopped, true);
});

test('doctor note stays text-only when no distinct same-language doctor voice is installed', async () => {
  let speakCount = 0;
  class FakeUtterance { constructor(text) { this.text = text; } }
  const environment = {
    SpeechSynthesisUtterance: FakeUtterance,
    speechSynthesis: {
      getVoices: () => [{ name: 'Only Hindi voice', lang: 'hi-IN' }],
      speak: () => { speakCount += 1; },
      cancel: () => {},
    },
  };
  const output = createSpeechOutputAdapter({ environment });
  assert.equal(output.getVoiceStatus('te', 'doctor').reason, 'missing_distinct_voice');
  const result = await output.speak('doctor.instructions.title', 'te', 'doctor note', { voiceRole: 'doctor' });
  assert.equal(result.mode, 'text');
  assert.equal(result.reason, 'missing_distinct_voice');
  assert.equal(speakCount, 0);
});
