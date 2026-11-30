export const DOCTOR_INSTRUCTION_ORDER = Object.freeze([
  'tabletTiming', 'ointment', 'supplement', 'exercises', 'diet', 'warningSigns', 'followUp',
]);

export const DOCTOR_NOTE_FIELDS = Object.freeze([
  { key: 'tabletFood', group: 'tabletTiming', labelPromptId: 'doctor.field.tabletFood', type: 'select', options: ['beforeFood', 'withFood', 'afterFood', 'ask'] },
  { key: 'tabletDays', group: 'tabletTiming', labelPromptId: 'doctor.field.tabletDays', type: 'number' },
  { key: 'ointmentSite', group: 'ointment', labelPromptId: 'doctor.field.ointmentSite', type: 'select', options: ['knee', 'ankle', 'shoulder', 'other', 'ask'] },
  { key: 'ointmentSiteOther', group: 'ointment', labelPromptId: 'doctor.field.ointmentSiteOther', type: 'text', maxLength: 80, dependsOn: 'ointmentSite:other' },
  { key: 'ointmentAmount', group: 'ointment', labelPromptId: 'doctor.field.ointmentAmount', type: 'select', options: ['fingertip', 'peaSize', 'ask'] },
  { key: 'ointmentFrequency', group: 'ointment', labelPromptId: 'doctor.field.ointmentFrequency', type: 'select', options: ['onceDaily', 'twiceDaily', 'threeTimesDaily', 'other', 'ask'] },
  { key: 'ointmentFrequencyOther', group: 'ointment', labelPromptId: 'doctor.field.ointmentFrequencyOther', type: 'text', maxLength: 80, dependsOn: 'ointmentFrequency:other' },
  { key: 'supplementMix', group: 'supplement', labelPromptId: 'doctor.field.supplementMix', type: 'select', options: ['water', 'milk', 'other', 'ask'] },
  { key: 'supplementMixOther', group: 'supplement', labelPromptId: 'doctor.field.supplementMixOther', type: 'text', maxLength: 80, dependsOn: 'supplementMix:other' },
  { key: 'exercises', group: 'exercises', labelPromptId: 'doctor.field.exercises', type: 'textarea', maxLength: 240 },
  { key: 'diet', group: 'diet', labelPromptId: 'doctor.field.diet', type: 'textarea', maxLength: 240 },
  { key: 'warningSigns', group: 'warningSigns', labelPromptId: 'doctor.field.warningSigns', type: 'textarea', maxLength: 240 },
  { key: 'followUp', group: 'followUp', labelPromptId: 'doctor.field.followUp', type: 'textarea', maxLength: 240 },
]);

export const DOCTOR_OPTION_PROMPTS = Object.freeze({
  beforeFood: 'doctor.option.beforeFood', withFood: 'doctor.option.withFood', afterFood: 'doctor.option.afterFood',
  knee: 'doctor.option.knee', ankle: 'doctor.option.ankle', shoulder: 'doctor.option.shoulder',
  fingertip: 'doctor.option.fingertip', peaSize: 'doctor.option.peaSize',
  onceDaily: 'doctor.option.onceDaily', twiceDaily: 'doctor.option.twiceDaily', threeTimesDaily: 'doctor.option.threeTimesDaily',
  water: 'doctor.option.water', milk: 'doctor.option.milk', ask: 'doctor.askDoctor',
  other: 'doctor.option.other',
});

export function sampleDoctorNote(token) {
  return {
    token,
    tabletFood: 'ask', tabletDays: '',
    ointmentSite: 'ask', ointmentSiteOther: '', ointmentAmount: 'ask', ointmentFrequency: 'ask',
    ointmentFrequencyOther: '', supplementMix: 'ask', supplementMixOther: '', exercises: '', diet: '', warningSigns: '', followUp: '',
  };
}

export function doctorInstructionText(sectionId, note, language, content) {
  const fields = DOCTOR_NOTE_FIELDS.filter((field) => field.group === sectionId);
  return fields.map((field) => {
    const value = note?.[field.key];
    const label = content[language]?.[field.labelPromptId] ?? content.en[field.labelPromptId];
    if (field.type === 'textarea' || field.type === 'text') {
      return `${label}: ${value?.trim() ? value : content[language]['doctor.askDoctor']}`;
    }
    if (field.key === 'tabletDays') {
      return `${label}: ${value ? content[language]['doctor.daysValue'].replace('{count}', value) : content[language]['doctor.askDoctor']}`;
    }
    const otherTextKey = { ointmentSite: 'ointmentSiteOther', ointmentFrequency: 'ointmentFrequencyOther', supplementMix: 'supplementMixOther' }[field.key];
    const displayValue = value === 'other' && otherTextKey
      ? (note?.[otherTextKey]?.trim() ? note[otherTextKey] : '')
      : value && value !== 'ask' ? content[language]?.[DOCTOR_OPTION_PROMPTS[value]] : '';
    return `${label}: ${displayValue || content[language]['doctor.askDoctor']}`;
  }).join('. ');
}

export function doctorFieldDisplayValue(fieldKey, note, language, content) {
  const value = note?.[fieldKey];
  if (!value || value === 'ask') return content[language]['doctor.askDoctor'];
  if (fieldKey === 'tabletDays') return content[language]['doctor.daysValue'].replace('{count}', value);
  const otherTextKey = { ointmentSite: 'ointmentSiteOther', ointmentFrequency: 'ointmentFrequencyOther', supplementMix: 'supplementMixOther' }[fieldKey];
  if (value === 'other' && otherTextKey) return note?.[otherTextKey] || content[language]['doctor.askDoctor'];
  const promptId = DOCTOR_OPTION_PROMPTS[value];
  return promptId ? content[language]?.[promptId] ?? content.en[promptId] : content[language]['doctor.askDoctor'];
}

export function doctorTeachBackRubric(note, language, content) {
  const valuePrompt = (key, otherKey) => {
    const value = note?.[key];
    if (!value || value === 'ask') return [];
    if (value === 'other' && otherKey) return [note?.[otherKey]?.trim()].filter(Boolean);
    const promptId = DOCTOR_OPTION_PROMPTS[value];
    return promptId ? [content[language]?.[promptId] ?? content.en[promptId]] : [];
  };
  const ointment = {
    place: valuePrompt('ointmentSite', 'ointmentSiteOther'),
    amount: valuePrompt('ointmentAmount'),
    frequency: valuePrompt('ointmentFrequency', 'ointmentFrequencyOther'),
  };
  const tabletTiming = {
    food: valuePrompt('tabletFood'),
    duration: note?.tabletDays ? [String(note.tabletDays), `${note.tabletDays} days`, `${note.tabletDays} రోజులు`, `${note.tabletDays} दिन`] : [],
  };
  const complete = (fields) => Object.values(fields).every((values) => values.length > 0);
  return {
    ointment: complete(ointment) ? ointment : null,
    tabletTiming: complete(tabletTiming) ? tabletTiming : null,
  };
}
