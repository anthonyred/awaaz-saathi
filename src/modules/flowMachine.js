import hospital from '../data/hospital.json' with { type: 'json' };
import keywordTables from '../data/keywordTables.json' with { type: 'json' };
import content from '../content/messages.json' with { type: 'json' };
import { DOCTOR_INSTRUCTION_ORDER, doctorTeachBackRubric } from '../data/doctorNoteSchema.js';
import { matchDepartment, normalizeText, MAX_INPUT_CHARACTERS } from './languageEngine.js';
import { evaluateTeachBack } from './teachBackEvaluator.js';
import { FLOW_STEPS, FLOW_STEP_ORDER } from './flowDefinition.js';

const yesWords = ['yes', 'yeah', 'correct', 'ஆம்', 'అవును', 'సరే', 'हाँ', 'हां', 'ठीक', 'सही'];
const noWords = ['no', 'wrong', 'change', 'కాదు', 'వద్దు', 'नहीं', 'गलत', 'बदलें'];

function classifyYesNo(text) {
  const normalized = normalizeText(text);
  if (yesWords.some((word) => normalized === normalizeText(word) || normalized.startsWith(`${normalizeText(word)} `))) return 'yes';
  if (noWords.some((word) => normalized === normalizeText(word) || normalized.startsWith(`${normalizeText(word)} `))) return 'no';
  return null;
}

function withStep(state, step, updates = {}) {
  return {
    ...state,
    ...updates,
    step,
    history: step === state.step ? state.history : [...state.history, state.step],
    failureCount: 0,
    statusPromptId: null,
  };
}

export function createInitialFlowState() {
  return {
    step: 'language',
    language: null,
    departmentId: null,
    departmentCandidates: [],
    departmentFallback: false,
    patientName: '',
    tokenNumber: 'AS-001',
    doctorNote: null,
    inputText: '',
    failureCount: 0,
    failedSteps: {},
    buttonMode: false,
    history: [],
    interruptedStep: null,
    repeatVersion: 0,
    adviceSectionIndex: 0,
    teachBackItemId: 'ointment',
    teachBackAttempts: 0,
    teachBackMissing: [],
    teachBackPassed: false,
    flagRequestVersion: 0,
    flagStored: null,
  };
}

export function currentPromptId(state) {
  if (state.step === 'problem' && state.departmentCandidates.length > 0) return 'prompt.tie';
  if (state.step === 'problem' && state.departmentFallback) return 'prompt.generalMedicineFallback';
  if (state.step === 'emergency') return 'emergency.body';
  if (state.step === 'pharmacistHelp') return 'teachback.flagged';
  if (state.step === 'doctorAdvice') return `doctor.section.${DOCTOR_INSTRUCTION_ORDER[state.adviceSectionIndex] ?? 'tabletTiming'}`;
  if (state.step === 'doctorNote') return 'doctor.instructions.title';
  if (state.step === 'remember') return 'doctor.remember';
  if (state.step === 'teachback') return `doctor.teachback.${state.teachBackItemId}`;
  return FLOW_STEPS[state.step]?.promptId ?? 'prompt.done';
}

export function stepIndicator(state) {
  const index = FLOW_STEP_ORDER.indexOf(state.step);
  return index < 0 ? null : { current: index + 1, total: FLOW_STEP_ORDER.length };
}

function failure(state, promptId = 'prompt.retry') {
  const count = state.failureCount + 1;
  return {
    ...state,
    failureCount: count,
    failedSteps: { ...state.failedSteps, [state.step]: (state.failedSteps[state.step] ?? 0) + 1 },
    buttonMode: state.buttonMode || count >= 2,
    statusPromptId: promptId,
  };
}

function submitTranscript(state, text) {
  const transcript = String(text ?? '').trim();
  if (!transcript) return failure(state);
  if (Array.from(transcript).length > MAX_INPUT_CHARACTERS) return failure(state, 'prompt.inputTooLong');
  if (!normalizeText(transcript)) return failure(state);
  if (state.step === 'problem') {
    const result = matchDepartment(transcript, hospital, keywordTables);
    if (result.kind === 'invalid') return failure(state, result.reason === 'input_too_long' ? 'prompt.inputTooLong' : 'prompt.retry');
    if (result.kind === 'clarify') return { ...state, departmentCandidates: result.candidates, inputText: '' };
    return withStep(state, 'confirm', {
      departmentId: result.departmentId,
      departmentFallback: result.kind === 'default',
      departmentCandidates: [],
      inputText: '',
      lastMatch: result,
    });
  }
  if (state.step === 'confirm') {
    const answer = classifyYesNo(transcript);
    if (answer === 'yes') return withStep(state, 'name', { inputText: '' });
    if (answer === 'no') return withStep(state, 'problem', { inputText: '', departmentId: null, departmentFallback: false });
    return failure(state);
  }
  if (state.step === 'name') {
    return withStep(state, 'token', { patientName: transcript.slice(0, 80), inputText: '' });
  }
  if (state.step === 'teachback') {
    const rubrics = doctorTeachBackRubric(state.doctorNote, state.language, content);
    const rubric = rubrics[state.teachBackItemId] ?? {};
    if (Object.keys(rubric).length === 0) return withStep(state, 'done', { teachBackPassed: false, teachBackMissing: [] });
    const result = evaluateTeachBack(transcript, rubric);
    if (result.passed) {
      if (state.teachBackItemId === 'ointment' && rubrics.tabletTiming) {
        return withStep(state, 'teachback', { teachBackItemId: 'tabletTiming', teachBackAttempts: 0, teachBackMissing: [], teachBackPassed: true, statusPromptId: null, inputText: '' });
      }
      return withStep(state, 'done', { teachBackPassed: true, teachBackMissing: [] });
    }
    if (state.teachBackAttempts === 0) {
      return {
        ...state,
        inputText: '',
        teachBackAttempts: 1,
        teachBackMissing: result.missingFields,
        teachBackPassed: false,
        statusPromptId: 'teachback.missing',
      };
    }
    return withStep(state, 'pharmacistHelp', {
      teachBackMissing: result.missingFields,
      teachBackPassed: false,
      flagRequestVersion: state.flagRequestVersion + 1,
      flagStored: false,
      statusPromptId: 'teachback.flagged',
    });
  }
  return failure(state);
}

export function transitionFlow(state, event) {
  const rawText = event.text ?? event.transcript ?? '';

  // Exact emergency phrases preempt commands, validators, and every normal flow transition.
  if (state.step !== 'emergency' && event.type === 'SUBMIT_TEXT') {
    const emergency = matchDepartment(rawText, hospital, keywordTables);
    if (emergency.kind === 'emergency') {
      return withStep(state, 'emergency', { interruptedStep: state.step, inputText: '', emergencyTrigger: emergency.trigger });
    }
  }

  switch (event.type) {
    case 'CHOOSE_LANGUAGE':
      if (!['te', 'hi'].includes(event.language)) return failure(state);
      return withStep(state, 'problem', { language: event.language, inputText: '' });
    case 'SWITCH_LANGUAGE':
      return ['te', 'hi'].includes(event.language) ? { ...state, language: event.language } : state;
    case 'SET_INPUT':
      return { ...state, inputText: Array.from(String(event.text ?? '')).slice(0, MAX_INPUT_CHARACTERS).join('') };
    case 'SET_DOCTOR_NOTE':
      return { ...state, doctorNote: event.note?.token === state.tokenNumber ? event.note : null };
    case 'SUBMIT_TEXT':
      return submitTranscript(state, rawText);
    case 'SELECT_DEPARTMENT':
      if (state.step !== 'problem' || !hospital.departments.some((item) => item.id === event.departmentId)) return state;
      return withStep(state, 'confirm', { departmentId: event.departmentId, departmentCandidates: [], departmentFallback: false, inputText: '' });
    case 'CONFIRM':
      if (state.step !== 'confirm') return state;
      return event.answer === 'yes'
        ? withStep(state, 'name', { inputText: '' })
        : withStep(state, 'problem', { inputText: '', departmentId: null, departmentFallback: false });
    case 'SKIP_NAME':
      return state.step === 'name' ? withStep(state, 'token', { patientName: '', inputText: '' }) : state;
    case 'ADVANCE':
      if (state.step === 'token') return withStep(state, 'directions');
      if (state.step === 'directions') return withStep(state, 'doctorNote', { adviceSectionIndex: 0, teachBackAttempts: 0 });
      if (state.step === 'doctorNote') return withStep(state, 'doctorAdvice', { adviceSectionIndex: 0 });
      if (state.step === 'doctorAdvice') {
        if (state.adviceSectionIndex < DOCTOR_INSTRUCTION_ORDER.length - 1) return { ...state, adviceSectionIndex: state.adviceSectionIndex + 1 };
        return withStep(state, 'remember');
      }
      if (state.step === 'remember') {
        const rubrics = doctorTeachBackRubric(state.doctorNote, state.language, content);
        const itemId = rubrics.ointment ? 'ointment' : rubrics.tabletTiming ? 'tabletTiming' : null;
        return itemId
          ? withStep(state, 'teachback', { teachBackItemId: itemId, teachBackAttempts: 0, teachBackMissing: [], inputText: '' })
          : withStep(state, 'done', { teachBackPassed: false, teachBackMissing: [] });
      }
      if (state.step === 'pharmacistHelp') return withStep(state, 'done');
      return state;
    case 'FAILURE':
      return failure(state, event.promptId ?? 'prompt.retry');
    case 'FLAG_STORED':
      return { ...state, flagStored: Boolean(event.ok), statusPromptId: event.ok ? 'teachback.flagged' : 'inbox.storageError' };
    case 'SHOW_BUTTONS':
      return { ...state, buttonMode: true };
    case 'HIDE_BUTTONS':
      return { ...state, buttonMode: false };
    case 'REPEAT':
      return { ...state, repeatVersion: state.repeatVersion + 1 };
    case 'BACK':
      if (state.step === 'emergency') {
        return {
          ...state,
          step: state.interruptedStep ?? 'problem',
          history: state.history.slice(0, -1),
          interruptedStep: null,
          failureCount: 0,
          statusPromptId: null,
        };
      }
      if (state.step === 'doctorAdvice' && state.adviceSectionIndex > 0) {
        return { ...state, adviceSectionIndex: state.adviceSectionIndex - 1 };
      }
      if (state.history.length === 0) return state;
      return { ...state, step: state.history.at(-1), history: state.history.slice(0, -1), failureCount: 0, statusPromptId: null };
    case 'EMERGENCY':
      return state.step === 'emergency' ? state : withStep(state, 'emergency', { interruptedStep: state.step, emergencyTrigger: 'manual', inputText: '' });
    case 'DISMISS_EMERGENCY':
      if (state.step !== 'emergency') return state;
      return {
        ...state,
        step: state.interruptedStep ?? 'problem',
        history: state.history.slice(0, -1),
        interruptedStep: null,
        emergencyTrigger: null,
        failureCount: 0,
        statusPromptId: null,
      };
    case 'START_OVER':
      return createInitialFlowState();
    default:
      return state;
  }
}
