import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import audioManifest from '../data/audioManifest.json' with { type: 'json' };
import content from '../content/messages.json' with { type: 'json' };
import hospital from '../data/hospital.json' with { type: 'json' };
import keywordTables from '../data/keywordTables.json' with { type: 'json' };
import { adviceByDepartment } from '../data/advice/index.js';
import { validateStartupData } from '../data/validateData.js';
import { detectCapabilities } from '../modules/capabilityDetection.js';
import { detectEmergency } from '../modules/languageEngine.js';
import { createSpeechInputAdapter } from '../modules/speechInputAdapter.js';
import { createSimulatedVoiceAdapter } from '../modules/simulatedVoiceAdapter.js';
import { createSpeechOutputAdapter } from '../modules/speechOutputAdapter.js';
import { acknowledgeInboxItem, addTeachBackFlag, readInbox, seedSampleFlag, subscribeInbox } from '../modules/pharmacistInboxStore.js';
import { currentPromptId, createInitialFlowState, stepIndicator, transitionFlow } from '../modules/flowMachine.js';

const startupErrors = validateStartupData({ hospital, keywords: keywordTables, advice: adviceByDepartment, content });
const failurePromptIds = {
  permission_denied: 'prompt.permission',
  'not-allowed': 'prompt.permission',
  'service-not-allowed': 'prompt.permission',
  'audio-capture': 'prompt.retry',
  network: 'prompt.retry',
  timeout: 'prompt.timeout',
  silence: 'prompt.timeout',
  'no-speech': 'prompt.timeout',
  'language-not-supported': 'prompt.unsupported',
  low_confidence: 'prompt.lowConfidence',
  unsupported: 'prompt.unsupported',
  recognition_error: 'prompt.retry',
};

function format(text, values = {}) {
  return String(text ?? '').replace(/\{(\w+)\}/gu, (_, key) => String(values[key] ?? ''));
}

function floorPromptId(floor) {
  return floor === 0 ? 'place.groundFloor' : `place.floor${floor}`;
}

export function App() {
  const [flow, dispatch] = useReducer(transitionFlow, undefined, createInitialFlowState);
  const [capabilities] = useState(() => detectCapabilities(window));
  const [listening, setListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState({ state: 'idle', transcript: '', confidence: null, reason: '' });
  const [outputMode, setOutputMode] = useState('');
  const [page, setPage] = useState('guide');
  const [micTestEvents, setMicTestEvents] = useState([]);
  const [inbox, setInbox] = useState(() => readInbox(window));
  const [inboxStorageError, setInboxStorageError] = useState(false);
  const [teachBackTap, setTeachBackTap] = useState({});
  const handledFlagRequest = useRef(0);
  const activeInputPromise = useRef(null);
  const inputAdapter = useMemo(() => createSpeechInputAdapter(window), []);
  const simulatedVoice = useMemo(() => createSimulatedVoiceAdapter(), []);
  const speechOutput = useMemo(() => createSpeechOutputAdapter({ environment: window, audioManifest }), []);
  const language = flow.language ?? 'en';
  const t = (promptId, values) => format(content[language]?.[promptId] ?? content.en[promptId] ?? promptId, values);
  const department = hospital.departments.find((item) => item.id === flow.departmentId);
  const promptId = currentPromptId(flow);
  const selectedDepartment = department ? t(department.namePromptId) : '';
  const room = department ? t(department.roomPromptId) : '';
  const step = stepIndicator(flow);
  const promptValues = { department: selectedDepartment, room };
  const registrationDirections = hospital.services.find((item) => item.id === 'registration').directionPromptIds;
  const departmentDirections = department?.directionPromptIds ?? [];
  const departmentAdvice = adviceByDepartment[flow.departmentId] ?? null;
  const adviceSection = departmentAdvice?.sections[flow.adviceSectionIndex] ?? null;
  const teachBackItem = departmentAdvice?.teachBack[flow.teachBackItemId] ?? departmentAdvice?.teachBack.ointment;
  const missingFieldLabels = flow.teachBackMissing.map((field) => t(teachBackItem?.fields[field]?.labelPromptId ?? `teachback.field.${field}`));
  const missingFieldText = missingFieldLabels.join(', ');

  useEffect(() => {
    document.documentElement.lang = flow.language === 'te' ? 'te' : flow.language === 'hi' ? 'hi' : 'en';
    document.title = t('app.title');
  }, [flow.language]);

  const currentSpokenText = () => {
    let spokenText = page === 'inbox' ? t('inbox.title') : t(promptId, promptValues);
    if (page === 'guide' && flow.step === 'doctorNote' && departmentAdvice) {
      spokenText = [t('advice.doctorLabel'), t(departmentAdvice.disclaimerPromptId), spokenText].join('. ');
    }
    if (page === 'guide' && flow.step === 'directions') {
      spokenText = [spokenText, ...registrationDirections.map((id) => t(id)), ...departmentDirections.map((id) => t(id))].join('. ');
    }
    if (page === 'guide' && flow.step === 'doctorAdvice' && adviceSection) {
      const sectionText = adviceSection.items
        ? adviceSection.items.flatMap((item) => [t(item.titlePromptId), ...Object.values(item.fieldPromptIds).map((id) => t(id))]).join('. ')
        : (adviceSection.promptIds ?? []).map((id) => t(id)).join('. ');
      spokenText = [t(departmentAdvice.disclaimerPromptId), spokenText, sectionText].join('. ');
    }
    if (page === 'guide' && flow.step === 'teachback' && flow.teachBackMissing.length > 0) {
      spokenText = [spokenText, ...flow.teachBackMissing.map((field) => t(teachBackItem.fields[field]?.answerPromptId))].join('. ');
    }
    return spokenText;
  };

  useEffect(() => subscribeInbox(setInbox, window), []);

  useEffect(() => {
    const updateVoiceInventory = () => {
      if (!flow.language) return;
      const status = speechOutput.getVoiceStatus(flow.language);
      setOutputMode(!status.available ? 'missing_voice' : status.fallback ? 'fallback_voice' : '');
    };
    updateVoiceInventory();
    window.speechSynthesis?.addEventListener?.('voiceschanged', updateVoiceInventory);
    return () => window.speechSynthesis?.removeEventListener?.('voiceschanged', updateVoiceInventory);
  }, [flow.language, speechOutput]);

  useEffect(() => setTeachBackTap({}), [flow.step, flow.teachBackAttempts, flow.teachBackItemId]);

  useEffect(() => {
    if (flow.flagRequestVersion <= handledFlagRequest.current) return;
    handledFlagRequest.current = flow.flagRequestVersion;
    const result = addTeachBackFlag(window);
    if (result.ok) {
      setInbox(result.items);
      setInboxStorageError(false);
    } else {
      setInboxStorageError(true);
    }
    dispatch({ type: 'FLAG_STORED', ok: result.ok });
  }, [flow.flagRequestVersion]);

  const submitTranscript = (transcript) => dispatch({ type: 'SUBMIT_TEXT', text: transcript });

  const submitTyped = (event) => {
    event.preventDefault();
    const result = simulatedVoice.submit(flow.inputText);
    if (!result.ok) {
      dispatch({ type: 'FAILURE', promptId: 'prompt.retry' });
      return;
    }
    submitTranscript(result.transcript);
  };

  const startListening = async () => {
    if (activeInputPromise.current) {
      inputAdapter.stop();
      activeInputPromise.current = null;
      setListening(false);
      setVoiceStatus({ state: 'idle', transcript: '', confidence: null, reason: '' });
      return;
    }
    if (!capabilities.speechInput) {
      setVoiceStatus({ state: 'error', transcript: '', confidence: null, reason: 'unsupported' });
      dispatch({ type: 'FAILURE', promptId: 'prompt.unsupported' });
      return;
    }
    setListening(true);
    setVoiceStatus({ state: 'listening', transcript: '', confidence: null, reason: '' });
    const request = inputAdapter.listen(flow.language ?? 'en', { onEvent: (event) => {
      if (event.type === 'listening') setVoiceStatus({ state: 'listening', transcript: '', confidence: null, reason: '' });
      if (event.type === 'heard') setVoiceStatus({ state: 'heard', transcript: event.transcript, confidence: event.confidence, reason: event.reason ?? '' });
      if (['error', 'timeout', 'unsupported', 'start-error'].includes(event.type)) setVoiceStatus({ state: 'error', transcript: '', confidence: null, reason: event.reason ?? event.type });
    } });
    activeInputPromise.current = request;
    const result = await request;
    if (activeInputPromise.current !== request) return;
    activeInputPromise.current = null;
    setListening(false);
    if (result.reason === 'aborted') return;
    if (result.transcript && detectEmergency(result.transcript, keywordTables.emergency)) {
      submitTranscript(result.transcript);
      return;
    }
    if (!result.ok) {
      setVoiceStatus({ state: 'error', transcript: result.transcript ?? '', confidence: result.confidence ?? null, reason: result.reason });
      dispatch({ type: 'FAILURE', promptId: failurePromptIds[result.reason] ?? 'prompt.retry' });
      return;
    }
    setVoiceStatus({ state: 'heard', transcript: result.transcript, confidence: result.confidence, reason: '' });
    submitTranscript(result.transcript);
  };

  const startMicTest = async (locale) => {
    if (activeInputPromise.current) return;
    const onEvent = (event) => setMicTestEvents((events) => [...events, { locale, ...event }]);
    setVoiceStatus({ state: 'listening', transcript: '', confidence: null, reason: '' });
    const request = inputAdapter.listen(locale, { onEvent });
    activeInputPromise.current = request;
    const result = await request;
    if (activeInputPromise.current !== request) return;
    activeInputPromise.current = null;
    setVoiceStatus(result.ok
      ? { state: 'heard', transcript: result.transcript, confidence: result.confidence, reason: '' }
      : { state: 'error', transcript: result.transcript ?? '', confidence: result.confidence ?? null, reason: result.reason });
  };
  const replay = async () => {
    dispatch({ type: 'REPEAT' });
    if (!flow.language || page === 'micTest') return;
    const doctorNote = page === 'guide' && flow.step === 'doctorNote';
    const notePromptId = doctorNote ? departmentAdvice?.doctorNotePromptId : page === 'inbox' ? 'inbox.title' : promptId;
    const spokenText = doctorNote ? [t('advice.doctorLabel'), t(departmentAdvice.disclaimerPromptId), t(notePromptId)].join('. ') : currentSpokenText();
    const result = await speechOutput.replay(notePromptId, flow.language, spokenText, doctorNote ? { voiceRole: 'doctor' } : {});
    setOutputMode(doctorNote && (result.reason === 'missing_distinct_voice' || (!result.distinctVoice && result.mode !== 'clip'))
      ? 'doctor_voice_missing'
      : result.mode === 'text'
        ? result.reason ?? 'text'
        : result.fallback ? 'fallback_voice' : result.mode);
  };

  const playDoctorNote = replay;
  const toggleInbox = () => setPage((current) => current === 'inbox' ? 'guide' : 'inbox');
  const handleBack = () => page === 'inbox' ? setPage('guide') : dispatch({ type: 'BACK' });
  const handleEmergency = () => { setPage('guide'); dispatch({ type: 'EMERGENCY' }); };
  const addSampleFlag = () => {
    const result = seedSampleFlag(window);
    if (result.ok) {
      setInbox(result.items);
      setInboxStorageError(false);
    } else {
      setInboxStorageError(true);
    }
  };
  const acknowledgeFlag = (id) => {
    const result = acknowledgeInboxItem(id, window);
    if (result.ok) {
      setInbox(result.items);
      setInboxStorageError(false);
    } else {
      setInboxStorageError(true);
    }
  };
  const submitTapTeachBack = () => {
    const fields = Object.keys(teachBackItem?.fields ?? {});
    const answer = fields.map((field) => teachBackTap[field] === 'correct'
      ? t(teachBackItem.fields[field].answerPromptId)
      : teachBackTap[field] === 'unsure' ? t('input.unsureAnswer') : '').filter(Boolean).join(', ');
    dispatch({ type: 'SUBMIT_TEXT', text: answer });
  };
  const showTapChoices = () => dispatch({ type: flow.buttonMode ? 'HIDE_BUTTONS' : 'SHOW_BUTTONS' });
  const languageButton = (languageId) => (
    <button
      className="language-button"
      key={languageId}
      type="button"
      lang={languageId === 'te' ? 'te' : 'hi'}
      onClick={() => dispatch(flow.language ? { type: 'SWITCH_LANGUAGE', language: languageId } : { type: 'CHOOSE_LANGUAGE', language: languageId })}
    >
      <span className="language-button__native">{t(languageId === 'te' ? 'language.telugu' : 'language.hindi')}</span>
      <span className="language-button__english">{t(languageId === 'te' ? 'language.teluguEnglish' : 'language.hindiEnglish')}</span>
    </button>
  );

  if (startupErrors.length > 0) {
    return (
      <main className="error-screen" role="alert">
        <h1>{content.en['app.title']}</h1>
        <p>{content.en['prompt.dataError']}</p>
        <pre>{startupErrors.join('\n')}</pre>
      </main>
    );
  }

  const voiceStatusText = voiceStatus.state === 'listening'
    ? t('voice.stateListening')
    : voiceStatus.state === 'heard'
      ? t('voice.stateHeard', { transcript: voiceStatus.transcript, confidence: voiceStatus.confidence == null ? '—' : voiceStatus.confidence.toFixed(2) })
      : voiceStatus.state === 'error'
        ? t('voice.stateError', {
          reason: voiceStatus.reason,
          detail: voiceStatus.transcript ? ` · ${voiceStatus.transcript} · confidence ${voiceStatus.confidence == null ? '—' : voiceStatus.confidence.toFixed(2)}` : '',
        })
        : t('voice.stateIdle');
  const voiceInventory = speechOutput.getVoiceInventory();
  const statusText = flow.statusPromptId
    ? t(flow.statusPromptId, { fields: missingFieldText })
    : flow.departmentFallback && flow.step === 'confirm'
      ? t('prompt.generalMedicineFallback')
      : outputMode && !['clip', 'synthesis'].includes(outputMode)
        ? t('capability.noSynthesis')
        : capabilities.speechInput
          ? t('capability.voiceReady')
          : t('capability.noVoice');

  return (
    <div lang={language === 'te' ? 'te' : language === 'hi' ? 'hi' : 'en'} className={`app-shell${flow.step === 'emergency' ? ' app-shell--emergency' : ''}`}>
      <header className="topbar no-print">
        <a className="brand" href="#top" onClick={(event) => event.preventDefault()} aria-label={t('app.title')}>
          <span className="brand__mark" aria-hidden="true">AS</span>
          <span>{t('app.title')}</span>
        </a>
        <div className="global-actions">
          {flow.language && (
            <div className="language-switch" aria-label={t('input.switchLanguage')}>
              {languageButton('te')}
              {languageButton('hi')}
            </div>
          )}
          <button type="button" className="icon-button" onClick={handleBack}>{t('input.back')}</button>
          <button type="button" className="icon-button" onClick={replay}>{t('input.repeat')}</button>
          <button type="button" className="icon-button" onClick={() => setPage((current) => current === 'micTest' ? 'guide' : 'micTest')}>{t('input.micTest')}</button>
          {flow.language && flow.step !== 'emergency' && <button type="button" className="icon-button" onClick={toggleInbox}>{t(page === 'inbox' ? 'input.closeInbox' : 'input.openInbox')}</button>}
          <button type="button" className="emergency-shortcut" onClick={handleEmergency}>{t('input.emergencyButton')}</button>
        </div>
      </header>

      <div className="status-banner no-print" role="status" aria-live="polite">
        <span className={`status-dot${capabilities.speechInput ? ' status-dot--ready' : ''}`} aria-hidden="true" />
        <span>{voiceStatusText}</span>
        <span>{statusText}</span>
        {flow.language && outputMode === 'fallback_voice' && <span>{t('voice.outputFallback')}</span>}
        {flow.language && outputMode === 'missing_voice' && <span>{t('voice.outputMissing')}</span>}
        {flow.language && outputMode === 'doctor_voice_missing' && <span>{t('advice.doctorVoiceNotice')}</span>}
      </div>

      <main id="top" className="main-content">
        {page === 'guide' && step && flow.step !== 'emergency' && (
          <div className="step-indicator no-print" aria-label={t('step.label', step)}>
            <span>{t('step.label', step)}</span>
            <span className="step-track" aria-hidden="true"><span style={{ width: `${(step.current / step.total) * 100}%` }} /></span>
          </div>
        )}

        {page === 'inbox' && (
          <section className="inbox-panel panel" aria-labelledby="inbox-title">
            <p className="welcome__eyebrow">{t('inbox.localOnly')}</p>
            <h1 id="inbox-title">{t('inbox.title')}</h1>
            <div className="action-row no-print">
              <button className="secondary-button" type="button" onClick={addSampleFlag}>{t('input.seedFlag')}</button>
            </div>
            {inboxStorageError && <p className="storage-error" role="alert">{t('inbox.storageError')}</p>}
            {inbox.length === 0 ? <p>{t('inbox.empty')}</p> : (
              <ul className="inbox-list" aria-live="polite">
                {inbox.map((item) => (
                  <li className="inbox-item" key={item.id}>
                    <div>
                      <h2>{t('inbox.flag')}</h2>
                      <p>{t(item.messagePromptId)}</p>
                      <time dateTime={item.createdAt}>{t('inbox.time', { time: new Date(item.createdAt).toLocaleString(flow.language === 'te' ? 'te-IN' : flow.language === 'hi' ? 'hi-IN' : 'en-IN') })}</time>
                    </div>
                    {!item.acknowledged && <button className="text-button" type="button" onClick={() => acknowledgeFlag(item.id)}>{t('inbox.acknowledge')}</button>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {page === 'micTest' && (
          <section className="panel mic-test-panel" aria-labelledby="mic-test-title">
            <h1 id="mic-test-title">{t('voice.micTestTitle')}</h1>
            <p>{t('voice.micTestHelp')}</p>
            <div className="choice-grid no-print">
              {['en', 'hi', 'te'].map((locale) => <button className="choice-button" key={locale} type="button" onClick={() => startMicTest(locale)}>{t(`voice.test.${locale}`)}</button>)}
            </div>
            <h2>{t('voice.installedVoices')}</h2>
            <ul className="voice-event-list">{['te', 'hi', 'en'].map((locale) => (
              <li key={locale}><strong>{t(`voice.test.${locale}`)}</strong>: {voiceInventory[locale].length
                ? voiceInventory[locale].map((voice) => `${voice.name} (${voice.lang})`).join(', ')
                : t('voice.noneInstalled')}</li>
            ))}</ul>
            <h2>{t('voice.eventsTitle')}</h2>
            <ol className="voice-event-list" aria-live="polite">{micTestEvents.map((event, index) => <li key={`${event.at}-${index}`}><code>{event.locale}</code> {JSON.stringify(event)}</li>)}</ol>
          </section>
        )}

        {page === 'guide' && flow.step === 'language' && (
          <section className="welcome panel" aria-labelledby="welcome-title">
            <div className="welcome__mark" aria-hidden="true">AS</div>
            <p className="welcome__eyebrow">{t('app.tagline')}</p>
            <h1 id="welcome-title">{t('app.title')}</h1>
            <p className="welcome__instruction">{t('language.choose')}</p>
            <div className="language-choices">{languageButton('te')}{languageButton('hi')}</div>
          </section>
        )}

        {page === 'guide' && ['problem', 'confirm', 'name', 'teachback'].includes(flow.step) && (
          <section className="journey panel" aria-labelledby="step-title">
            <div className="section-symbol" aria-hidden="true">{flow.step === 'problem' ? '✦' : flow.step === 'confirm' ? '✓' : flow.step === 'teachback' ? '↻' : '♙'}</div>
            <h1 id="step-title">{t(promptId, promptValues)}</h1>
            {flow.step === 'problem' && <p className="supporting-copy">{t('prompt.problemHelp')}</p>}
            {flow.step === 'confirm' && (
              <p className="department-summary">{selectedDepartment}<span>{t(floorPromptId(department.floor))} · {t('place.roomWord')} {room}</span></p>
            )}
            <div className="voice-controls no-print">
              {flow.step !== 'name' && <button className="mic-button" type="button" onClick={startListening}>{listening ? t('input.stop') : t('input.listen')}</button>}
              <button className="text-button" type="button" onClick={showTapChoices}>{t('input.tapMode')}</button>
              <button className="text-button" type="button" onClick={replay}>{t('input.replay')}</button>
            </div>
            <form className="answer-form no-print" onSubmit={submitTyped}>
              <label className="sr-only" htmlFor="answer-input">{t('input.answerLabel')}</label>
              <input
                id="answer-input"
                autoComplete="off"
                value={flow.inputText}
                placeholder={flow.step === 'name' ? t('input.namePlaceholder') : t('input.placeholder')}
                onChange={(event) => dispatch({ type: 'SET_INPUT', text: event.target.value })}
              />
              <button className="primary-button" type="submit">{t('input.submit')}</button>
            </form>
            {flow.step === 'name' && <button className="text-button no-print" type="button" onClick={() => dispatch({ type: 'SKIP_NAME' })}>{t('input.skipName')}</button>}
            {flow.step === 'teachback' && flow.teachBackMissing.length > 0 && (
              <div className="missing-fields">
                <p>{t('teachback.missing', { fields: missingFieldText })}</p>
                <ul>{flow.teachBackMissing.map((field) => (
                  <li key={field}><strong>{t(teachBackItem.fields[field].labelPromptId)}:</strong> {t(teachBackItem.fields[field].answerPromptId)}</li>
                ))}</ul>
              </div>
            )}
            {flow.step === 'teachback' && flow.buttonMode && (
              <div className="tap-rubric no-print">
                {Object.entries(teachBackItem.fields).map(([field, definition]) => (
                  <fieldset key={field}>
                    <legend>{t(definition.labelPromptId)}</legend>
                    <button className="choice-button" type="button" aria-pressed={teachBackTap[field] === 'correct'} onClick={() => setTeachBackTap((value) => ({ ...value, [field]: 'correct' }))}>
                      <span>{t('input.tapCorrect')}</span><span>{t(definition.answerPromptId)}</span>
                    </button>
                    <button className="text-button" type="button" aria-pressed={teachBackTap[field] === 'unsure'} onClick={() => setTeachBackTap((value) => ({ ...value, [field]: 'unsure' }))}>{t('input.tapUnsure')}</button>
                  </fieldset>
                ))}
                <button className="primary-button" type="button" onClick={submitTapTeachBack}>{t('input.completeTeachBack')}</button>
              </div>
            )}
            {flow.step === 'confirm' && flow.buttonMode && (
              <div className="choice-grid no-print">
                <button className="choice-button" type="button" onClick={() => dispatch({ type: 'CONFIRM', answer: 'yes' })}>{t('input.confirmYes')}</button>
                <button className="choice-button" type="button" onClick={() => dispatch({ type: 'CONFIRM', answer: 'no' })}>{t('input.confirmNo')}</button>
              </div>
            )}
            {flow.step === 'problem' && (flow.buttonMode || flow.departmentCandidates.length > 0) && (
              <div className="choice-grid no-print" aria-label={t('prompt.tie')}>
                {(flow.departmentCandidates.length > 0
                  ? hospital.departments.filter((item) => flow.departmentCandidates.includes(item.id))
                  : hospital.departments
                ).map((item) => (
                  <button className="choice-button" type="button" key={item.id} onClick={() => dispatch({ type: 'SELECT_DEPARTMENT', departmentId: item.id })}>
                    {t(item.namePromptId)} <span>{t('place.roomWord')} {t(item.roomPromptId)}</span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {page === 'guide' && flow.step === 'token' && department && (
          <section className="token-panel panel" aria-labelledby="token-title">
            <p className="welcome__eyebrow">{t('token.title')}</p>
            <h1 id="token-title">{t('token.number', { number: flow.tokenNumber })}</h1>
            <div className="token-details">
              <p>{t('token.patient', { name: flow.patientName || t('token.guest') })}</p>
              <p>{t('token.department', { department: selectedDepartment })}</p>
              <p>{t('token.location', { floor: t(floorPromptId(department.floor)), room })}</p>
            </div>
            <p className="demo-note">{t('token.disclaimer')}</p>
            <div className="action-row no-print">
              <button className="secondary-button" type="button" onClick={() => window.print()}>{t('input.print')}</button>
              <button className="primary-button" type="button" onClick={() => dispatch({ type: 'ADVANCE' })}>{t('input.showDirections')}</button>
            </div>
          </section>
        )}

        {page === 'guide' && flow.step === 'directions' && department && (
          <section className="directions-panel panel" aria-labelledby="directions-title">
            <p className="welcome__eyebrow">{t('prompt.directions', promptValues)}</p>
            <h1 id="directions-title">{selectedDepartment}</h1>
            <p className="department-summary">{t(floorPromptId(department.floor))} · {t('place.roomWord')} {room}</p>
            <div className="direction-groups">
              <section>
                <h2>{t('place.registration')}</h2>
                <ol className="direction-list">{registrationDirections.map((id) => <li key={id}>{t(id)}</li>)}</ol>
              </section>
              <section>
                <h2>{selectedDepartment}</h2>
                <ol className="direction-list">{departmentDirections.map((id) => <li key={id}>{t(id)}</li>)}</ol>
              </section>
            </div>
            <div className="action-row no-print">
              <button className="secondary-button" type="button" onClick={replay}>{t('input.replay')}</button>
              <button className="primary-button" type="button" onClick={() => dispatch({ type: 'ADVANCE' })}>{t('input.continue')}</button>
            </div>
          </section>
        )}

        {page === 'guide' && flow.step === 'doctorNote' && departmentAdvice && (
          <section className="panel doctor-note-panel" aria-labelledby="doctor-note-title">
            <p className="welcome__eyebrow">{t(departmentAdvice.disclaimerPromptId)}</p>
            <p className="doctor-label">{t('advice.doctorLabel')}</p>
            <h1 id="doctor-note-title">{t(departmentAdvice.doctorNotePromptId)}</h1>
            <div className="action-row no-print">
              <button className="secondary-button" type="button" onClick={playDoctorNote}>{t('input.playDoctorNote')}</button>
              <button className="primary-button" type="button" onClick={() => dispatch({ type: 'ADVANCE' })}>{t('input.continue')}</button>
            </div>
          </section>
        )}

        {page === 'guide' && flow.step === 'doctorAdvice' && departmentAdvice && adviceSection && (
          <section className="panel advice-panel" aria-labelledby="advice-title">
            <p className="welcome__eyebrow">{t(departmentAdvice.disclaimerPromptId)}</p>
            <p className="advice-counter">{t('advice.sectionCounter', { current: flow.adviceSectionIndex + 1, total: departmentAdvice.sections.length })}</p>
            <h1 id="advice-title">{t(adviceSection.titlePromptId)}</h1>
            {adviceSection.items ? (
              <div className="advice-items">{adviceSection.items.map((item) => (
                <article className="advice-item" key={item.id}>
                  <h2>{t(item.titlePromptId)}</h2>
                  <ul>{Object.values(item.fieldPromptIds).map((id) => <li key={id}>{t(id)}</li>)}</ul>
                </article>
              ))}</div>
            ) : (adviceSection.promptIds ?? []).map((id) => <p className="advice-copy" key={id}>{t(id)}</p>)}
            <div className="action-row no-print">
              <button className="secondary-button" type="button" onClick={replay}>{t('input.replay')}</button>
              <button className="primary-button" type="button" onClick={() => dispatch({ type: 'ADVANCE' })}>{t('input.continue')}</button>
            </div>
          </section>
        )}

        {page === 'guide' && flow.step === 'remember' && departmentAdvice && (
          <section className="panel advice-remember-panel" aria-labelledby="remember-title">
            <p className="welcome__eyebrow">{t(departmentAdvice.disclaimerPromptId)}</p>
            <h1 id="remember-title">{t('advice.remember')}</h1>
            <div className="action-row no-print">
              <button className="secondary-button" type="button" onClick={replay}>{t('input.replay')}</button>
              <button className="primary-button" type="button" onClick={() => dispatch({ type: 'ADVANCE' })}>{t('input.continue')}</button>
            </div>
          </section>
        )}

        {page === 'guide' && flow.step === 'pharmacistHelp' && (
          <section className="panel pharmacist-help" aria-labelledby="pharmacist-help-title">
            <h1 id="pharmacist-help-title">{t('teachback.flagged')}</h1>
            <p>{t('teachback.missing', { fields: missingFieldText })}</p>
            {flow.flagStored === false && <p className="storage-error" role="alert">{t('inbox.storageError')}</p>}
            <div className="action-row no-print">
              <button className="secondary-button" type="button" onClick={() => setPage('inbox')}>{t('input.openInbox')}</button>
              <button className="primary-button" type="button" onClick={() => dispatch({ type: 'ADVANCE' })}>{t('input.continue')}</button>
            </div>
          </section>
        )}

        {page === 'guide' && flow.step === 'done' && (
          <section className="panel done-panel">
            <div className="section-symbol" aria-hidden="true">✓</div>
            <h1>{flow.teachBackPassed ? t('teachback.correct') : t('prompt.done')}</h1>
            <button className="primary-button no-print" type="button" onClick={() => dispatch({ type: 'START_OVER' })}>{t('input.startOver')}</button>
          </section>
        )}

        {page === 'guide' && flow.step === 'emergency' && (
          <section className="emergency-panel" role="alert" aria-live="assertive">
            <div className="emergency-panel__symbol" aria-hidden="true">!</div>
            <p className="welcome__eyebrow">{t('emergency.title')}</p>
            <h1>{t('emergency.body')}</h1>
            <p>{t('emergency.note')}</p>
          </section>
        )}
      </main>
    </div>
  );
}
