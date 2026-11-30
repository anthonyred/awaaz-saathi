import { useEffect, useMemo, useReducer, useState } from 'react';
import audioManifest from '../data/audioManifest.json' with { type: 'json' };
import content from '../content/messages.json' with { type: 'json' };
import hospital from '../data/hospital.json' with { type: 'json' };
import keywordTables from '../data/keywordTables.json' with { type: 'json' };
import prescription from '../data/prescription.json' with { type: 'json' };
import { validateStartupData } from '../data/validateData.js';
import { detectCapabilities } from '../modules/capabilityDetection.js';
import { createSpeechInputAdapter } from '../modules/speechInputAdapter.js';
import { createSimulatedVoiceAdapter } from '../modules/simulatedVoiceAdapter.js';
import { createSpeechOutputAdapter } from '../modules/speechOutputAdapter.js';
import { currentPromptId, createInitialFlowState, stepIndicator, transitionFlow } from '../modules/flowMachine.js';

const startupErrors = validateStartupData({ hospital, keywords: keywordTables, prescription, content });
const failurePromptIds = {
  permission_denied: 'prompt.permission',
  timeout: 'prompt.timeout',
  silence: 'prompt.timeout',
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
  const [outputMode, setOutputMode] = useState('');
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

  useEffect(() => {
    document.documentElement.lang = flow.language === 'te' ? 'te' : flow.language === 'hi' ? 'hi' : 'en';
    document.title = t('app.title');
  }, [flow.language]);

  useEffect(() => {
    if (!flow.language || startupErrors.length > 0) return undefined;
    const spokenText = flow.step === 'directions'
      ? [t(promptId, promptValues), ...registrationDirections.map((id) => t(id)), ...departmentDirections.map((id) => t(id))].join('. ')
      : t(promptId, promptValues);
    let current = true;
    speechOutput.speak(promptId, flow.language, spokenText).then((result) => {
      if (current) setOutputMode(result.mode === 'text' ? result.reason ?? 'text' : result.mode);
    });
    return () => {
      current = false;
      speechOutput.stop();
    };
  }, [flow.language, flow.step, flow.repeatVersion, promptId]);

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
    if (listening) {
      inputAdapter.stop();
      setListening(false);
      return;
    }
    if (!capabilities.speechInput) {
      dispatch({ type: 'FAILURE', promptId: 'prompt.unsupported' });
      return;
    }
    setListening(true);
    const result = await inputAdapter.listen(flow.language ?? 'en');
    setListening(false);
    if (result.reason === 'aborted') return;
    if (!result.ok) {
      dispatch({ type: 'FAILURE', promptId: failurePromptIds[result.reason] ?? 'prompt.retry' });
      return;
    }
    submitTranscript(result.transcript);
  };

  const retryVoice = () => dispatch({ type: 'REPEAT' });
  const replay = () => dispatch({ type: 'REPEAT' });
  const showTapChoices = () => dispatch({ type: flow.buttonMode ? 'HIDE_BUTTONS' : 'SHOW_BUTTONS' });
  const languageButton = (languageId) => (
    <button
      className="language-button"
      key={languageId}
      type="button"
      lang={languageId === 'te' ? 'te' : 'hi'}
      onClick={() => dispatch(flow.language ? { type: 'SWITCH_LANGUAGE', language: languageId } : { type: 'CHOOSE_LANGUAGE', language: languageId })}
    >
      <span className="language-button__native">{t(`language.${languageId}`)}</span>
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

  const statusText = flow.statusPromptId
    ? t(flow.statusPromptId)
    : flow.departmentFallback && flow.step === 'confirm'
      ? t('prompt.generalMedicineFallback')
      : outputMode && !['clip', 'synthesis'].includes(outputMode)
        ? t('capability.noSynthesis')
        : capabilities.speechInput
          ? t('capability.voiceReady')
          : t('capability.noVoice');

  return (
    <div className={`app-shell${flow.step === 'emergency' ? ' app-shell--emergency' : ''}`}>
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
          <button type="button" className="icon-button" onClick={() => dispatch({ type: 'BACK' })}>{t('input.back')}</button>
          <button type="button" className="icon-button" onClick={replay}>{t('input.repeat')}</button>
          <button type="button" className="emergency-shortcut" onClick={() => dispatch({ type: 'EMERGENCY' })}>{t('input.emergencyButton')}</button>
        </div>
      </header>

      <div className="status-banner no-print" role="status" aria-live="polite">
        <span className={`status-dot${capabilities.speechInput ? ' status-dot--ready' : ''}`} aria-hidden="true" />
        <span>{statusText}</span>
      </div>

      <main id="top" className="main-content">
        {step && flow.step !== 'emergency' && (
          <div className="step-indicator no-print" aria-label={t('step.label', step)}>
            <span>{t('step.label', step)}</span>
            <span className="step-track" aria-hidden="true"><span style={{ width: `${(step.current / step.total) * 100}%` }} /></span>
          </div>
        )}

        {flow.step === 'language' && (
          <section className="welcome panel" aria-labelledby="welcome-title">
            <div className="welcome__mark" aria-hidden="true">AS</div>
            <p className="welcome__eyebrow">{t('app.tagline')}</p>
            <h1 id="welcome-title">{t('app.title')}</h1>
            <p className="welcome__instruction">{t('language.choose')}</p>
            <div className="language-choices">{languageButton('te')}{languageButton('hi')}</div>
          </section>
        )}

        {['problem', 'confirm', 'name'].includes(flow.step) && (
          <section className="journey panel" aria-labelledby="step-title">
            <div className="section-symbol" aria-hidden="true">{flow.step === 'problem' ? '✦' : flow.step === 'confirm' ? '✓' : '♙'}</div>
            <h1 id="step-title">{t(promptId, promptValues)}</h1>
            {flow.step === 'problem' && <p className="supporting-copy">{t('prompt.problemHelp')}</p>}
            {flow.step === 'confirm' && (
              <p className="department-summary">{selectedDepartment}<span>{t(floorPromptId(department.floor))} · {t('place.roomWord')} {room}</span></p>
            )}
            <div className="voice-controls no-print">
              {flow.step !== 'name' && <button className="mic-button" type="button" onClick={startListening}>{listening ? t('input.stop') : t('input.listen')}</button>}
              <button className="text-button" type="button" onClick={showTapChoices}>{t('input.tapMode')}</button>
              <button className="text-button" type="button" onClick={retryVoice}>{t('input.replay')}</button>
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

        {flow.step === 'token' && department && (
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

        {flow.step === 'directions' && department && (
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

        {flow.step === 'done' && (
          <section className="panel done-panel">
            <div className="section-symbol" aria-hidden="true">✓</div>
            <h1>{t('prompt.done')}</h1>
            <button className="primary-button no-print" type="button" onClick={() => dispatch({ type: 'START_OVER' })}>{t('input.startOver')}</button>
          </section>
        )}

        {flow.step === 'emergency' && (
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
