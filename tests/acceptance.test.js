import test from 'node:test';
import assert from 'node:assert/strict';
import hospital from '../src/data/hospital.json' with { type: 'json' };
import keywordTables from '../src/data/keywordTables.json' with { type: 'json' };
import { adviceByDepartment } from '../src/data/advice/index.js';
import content from '../src/content/messages.json' with { type: 'json' };
import { validateStartupData } from '../src/data/validateData.js';
import { detectCapabilities } from '../src/modules/capabilityDetection.js';
import { createSimulatedVoiceAdapter } from '../src/modules/simulatedVoiceAdapter.js';
import { createSpeechInputAdapter, SPEECH_CONFIDENCE_THRESHOLD, SPEECH_TIMEOUT_MS } from '../src/modules/speechInputAdapter.js';
import { createSpeechOutputAdapter } from '../src/modules/speechOutputAdapter.js';
import { detectEmergency, matchDepartment } from '../src/modules/languageEngine.js';
import { evaluateTeachBack } from '../src/modules/teachBackEvaluator.js';
import { addTeachBackFlag, acknowledgeInboxItem, readInbox, subscribeInbox } from '../src/modules/pharmacistInboxStore.js';
import { createInitialFlowState, currentPromptId, transitionFlow } from '../src/modules/flowMachine.js';
import { FLOW_STEPS } from '../src/modules/flowDefinition.js';

function reachTeachBack() {
  let state = createInitialFlowState();
  const events = [
    { type: 'CHOOSE_LANGUAGE', language: 'hi' },
    { type: 'SUBMIT_TEXT', text: 'knee pain' },
    { type: 'CONFIRM', answer: 'yes' },
    { type: 'SUBMIT_TEXT', text: 'Demo Patient' },
    ...Array.from({ length: 9 }, () => ({ type: 'ADVANCE' })),
  ];
  for (const event of events) state = transitionFlow(state, event);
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
    },
    BroadcastChannel: FakeBroadcastChannel,
    addEventListener: (name, listener) => listeners.set(name, listener),
    removeEventListener: (name) => listeners.delete(name),
  };
}

test('all bundled hospital, keyword, department advice, and content data validates', () => {
  assert.deepEqual(validateStartupData({ hospital, keywords: keywordTables, advice: adviceByDepartment, content }), []);
  assert.equal(hospital.departments.find((item) => item.id === 'orthopedics').roomPromptId, 'place.room12');
  for (const language of ['te', 'hi', 'en']) assert.ok(content[language]['direction.orthopedics.3']);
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

test('chest pain interrupts every FSM step and opens emergency screen', () => {
  const stepNames = Object.keys(FLOW_STEPS).filter((step) => step !== 'emergency');
  for (const step of stepNames) {
    const interrupted = transitionFlow({ ...createInitialFlowState(), step, language: 'te' }, { type: 'SUBMIT_TEXT', text: 'chest pain' });
    assert.equal(interrupted.step, 'emergency', `emergency did not interrupt ${step}`);
  }
  assert.ok(detectEmergency('सीने में दर्द', keywordTables.emergency));
  assert.ok(detectEmergency('గుండె pain', keywordTables.emergency));
});

test('knee pain starts Orthopedics Room 12 and walks through all five doctor-advice sections', () => {
  let state = transitionFlow(createInitialFlowState(), { type: 'CHOOSE_LANGUAGE', language: 'te' });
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
  for (let index = 0; index < 5; index += 1) {
    playedSections.push(currentPromptId(state));
    state = transitionFlow(state, { type: 'ADVANCE' });
  }
  assert.deepEqual(playedSections, adviceByDepartment.orthopedics.sections.map((section) => section.titlePromptId));
  assert.equal(state.step, 'remember');
});

test('correct ointment teach-back passes place, amount, and frequency, then checks tablet timing', () => {
  const ointmentRubric = adviceByDepartment.orthopedics.teachBack.ointment.fields;
  const rubric = Object.fromEntries(Object.entries(ointmentRubric).map(([field, item]) => [field, item.synonyms]));
  const answer = 'ointment place is not supplied; ointment amount is not supplied; ointment frequency is not supplied';
  const result = evaluateTeachBack(answer, rubric);
  assert.equal(result.passed, true);
  assert.deepEqual(result.missingFields, []);
  let completed = transitionFlow(reachTeachBack(), { type: 'SUBMIT_TEXT', text: answer });
  assert.equal(completed.step, 'teachback');
  assert.equal(completed.teachBackItemId, 'tabletTiming');
  completed = transitionFlow(completed, { type: 'SUBMIT_TEXT', text: 'tablet food timing is not supplied; tablet duration is not supplied' });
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

test('partial tablet timing teach-back re-explains only the missing duration', () => {
  const tabletFields = adviceByDepartment.orthopedics.teachBack.tabletTiming.fields;
  const rubric = Object.fromEntries(Object.entries(tabletFields).map(([field, item]) => [field, item.synonyms]));
  const result = evaluateTeachBack('tablet food timing is not supplied', rubric);
  assert.deepEqual(result.missingFields, ['duration']);
  const state = transitionFlow({ ...reachTeachBack(), teachBackItemId: 'tabletTiming' }, { type: 'SUBMIT_TEXT', text: 'tablet food timing is not supplied' });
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
  assert.equal(SPEECH_TIMEOUT_MS, 8000);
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

test('speech silence timeout is eight seconds and typed simulated voice needs no microphone', async () => {
  let timeoutCallback;
  let timeoutDuration;
  class SilentRecognition { start() {} abort() { this.onend?.(); } }
  const environment = {
    SpeechRecognition: SilentRecognition,
    setTimeout: (callback, duration) => { timeoutCallback = callback; timeoutDuration = duration; return 1; },
    clearTimeout: () => {},
  };
  const pending = createSpeechInputAdapter(environment).listen('hi');
  assert.equal(timeoutDuration, 8000);
  timeoutCallback();
  assert.equal((await pending).reason, 'timeout');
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

test('speech output inventories voices and falls Telugu back to Hindi, then English', async () => {
  const spoken = [];
  class FakeUtterance { constructor(text) { this.text = text; } }
  const environment = {
    SpeechSynthesisUtterance: FakeUtterance,
    speechSynthesis: {
      getVoices: () => [{ name: 'Hindi voice', lang: 'hi-IN' }, { name: 'English voice', lang: 'en-IN' }],
      speak: (utterance) => { spoken.push(utterance); },
      cancel: () => {},
    },
  };
  const output = createSpeechOutputAdapter({ environment });
  const status = output.getVoiceStatus('te');
  assert.equal(status.available, true);
  assert.equal(status.fallback, true);
  assert.equal(status.voice.name, 'Hindi voice');
  const doctorStatus = output.getVoiceStatus('te', 'doctor');
  assert.equal(doctorStatus.distinctVoice, true);
  assert.equal(doctorStatus.voice.name, 'English voice');
  const first = output.speak('prompt.one', 'te', 'first');
  const second = output.speak('prompt.two', 'te', 'second');
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(spoken.length, 1);
  assert.equal(spoken[0].lang, 'hi-IN');
  spoken[0].onend();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(spoken.length, 2);
  spoken[1].onend();
  assert.equal((await first).fallback, true);
  assert.equal((await second).voice, 'Hindi voice');
});

test('doctor note stays text-only when no distinct doctor voice is installed', async () => {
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
  assert.equal(output.getVoiceStatus('hi', 'doctor').reason, 'missing_distinct_voice');
  const result = await output.speak('advice.doctorNote', 'hi', 'doctor note', { voiceRole: 'doctor' });
  assert.equal(result.mode, 'text');
  assert.equal(result.reason, 'missing_distinct_voice');
  assert.equal(speakCount, 0);
});
