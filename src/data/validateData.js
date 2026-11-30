import { DOCTOR_INSTRUCTION_ORDER, DOCTOR_NOTE_FIELDS, DOCTOR_OPTION_PROMPTS } from './doctorNoteSchema.js';

const supportedLanguages = ['te', 'hi', 'en'];

function hasPrompt(content, promptId) {
  return supportedLanguages.every((language) => typeof content[language]?.[promptId] === 'string');
}

export function validateStartupData({ hospital, keywords, content, recordingList = {} }) {
  const errors = [];
  const allPlaces = [...hospital.services, ...hospital.departments];

  if (!hospital.name || !Array.isArray(hospital.services) || !Array.isArray(hospital.departments)) {
    errors.push('hospital.json: expected name, services, and departments');
  }

  for (const place of allPlaces) {
    if (!hasPrompt(content, place.namePromptId) || !hasPrompt(content, place.roomPromptId)) {
      errors.push(`hospital.json: missing localized place content for ${place.id}`);
    }
    if (!Array.isArray(place.directionPromptIds) || place.directionPromptIds.length === 0) {
      errors.push(`hospital.json: missing directions for ${place.id}`);
    }
    for (const promptId of place.directionPromptIds ?? []) {
      if (!hasPrompt(content, promptId)) errors.push(`hospital.json: missing direction prompt ${promptId}`);
    }
  }

  for (const [departmentId, tables] of Object.entries(keywords.departments ?? {})) {
    for (const group of ['te', 'hi', 'roman', 'en', 'mixed']) {
      if (!Array.isArray(tables[group]) || tables[group].length === 0) {
        errors.push(`keywordTables.json: ${departmentId} needs aliases in ${group}`);
      }
    }
    if (!hospital.departments.some((department) => department.id === departmentId)) {
      errors.push(`keywordTables.json: unknown department ${departmentId}`);
    }
  }

  const emergencyGroups = ['chestPain', 'cannotBreathe', 'heavyBleeding', 'fainting', 'unconscious'];
  for (const group of emergencyGroups) {
    for (const language of ['te', 'hi', 'roman', 'en', 'mixed']) {
      if (!Array.isArray(keywords.emergency?.[group]?.[language]) || keywords.emergency[group][language].length === 0) {
        errors.push(`keywordTables.json: emergency phrase missing for ${group}.${language}`);
      }
    }
  }
  for (const field of DOCTOR_NOTE_FIELDS) {
    if (!hasPrompt(content, field.labelPromptId)) errors.push(`doctorNoteSchema.js: missing localized field ${field.key}`);
  }
  for (const promptId of Object.values(DOCTOR_OPTION_PROMPTS)) {
    if (!hasPrompt(content, promptId)) errors.push(`doctorNoteSchema.js: missing localized option ${promptId}`);
  }
  const fixedPrompts = [
    'doctor.instructions.title', 'doctor.instructions.missing', 'doctor.note.saved', 'doctor.note.storageError',
    'doctor.note.sample', 'doctor.openScreen', 'doctor.localOnly', 'doctor.token', 'doctor.save', 'doctor.chooseOption',
    'doctor.sectionCounter', 'doctor.remember', 'doctor.teachback.ointment', 'doctor.teachback.tabletTiming',
    'emergency.matchedPhrase', 'emergency.dismiss', 'language.hindiDemo', 'voice.inputLevelLabel',
    'voice.inputLevelUnavailable', 'voice.inputLevel', 'voice.outputMissingTelugu',
    ...DOCTOR_INSTRUCTION_ORDER.map((sectionId) => `doctor.section.${sectionId}`),
  ];
  for (const promptId of fixedPrompts) if (!hasPrompt(content, promptId)) errors.push(`messages.json: missing localized prompt ${promptId}`);
  for (const [promptId, languages] of Object.entries(recordingList)) {
    for (const language of ['te', 'hi']) {
      if (languages[language] !== content[language]?.[promptId]) errors.push(`recordingList.json: ${language}.${promptId} must exactly match messages.json`);
    }
  }

  for (const language of supportedLanguages) {
    for (const [promptId, text] of Object.entries(content[language] ?? {})) {
      if (typeof text !== 'string' || text.trim() === '') errors.push(`messages.json: blank ${language}.${promptId}`);
    }
  }

  return errors;
}

export function requireValidStartupData(data) {
  const errors = validateStartupData(data);
  if (errors.length > 0) throw new Error(errors.join('\n'));
  return Object.freeze(data);
}
