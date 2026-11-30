const supportedLanguages = ['te', 'hi', 'en'];

function hasPrompt(content, promptId) {
  return supportedLanguages.every((language) => typeof content[language]?.[promptId] === 'string');
}

export function validateStartupData({ hospital, keywords, advice, content }) {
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

  for (const group of ['te', 'hi', 'roman', 'en', 'mixed']) {
    if (!Array.isArray(keywords.emergency?.[group]) || keywords.emergency[group].length === 0) {
      errors.push(`keywordTables.json: emergency terms missing in ${group}`);
    }
  }

  for (const [departmentId, file] of Object.entries(advice ?? {})) {
    if (file.departmentId !== departmentId || !file.demoOnly || !hasPrompt(content, file.disclaimerPromptId)) {
      errors.push(`advice/${departmentId}.json: department id and demonstration disclaimer are required`);
    }
    const expectedSections = ['medicines', 'exercises', 'diet', 'warningSigns', 'followUp'];
    if (JSON.stringify(file.sections?.map((section) => section.id)) !== JSON.stringify(expectedSections)) {
      errors.push(`advice/${departmentId}.json: expected five doctor-advice sections in order`);
    }
    for (const section of file.sections ?? []) {
      if (!hasPrompt(content, section.titlePromptId)) errors.push(`advice/${departmentId}.json: missing section title ${section.titlePromptId}`);
      for (const promptId of section.promptIds ?? []) if (!hasPrompt(content, promptId)) errors.push(`advice/${departmentId}.json: missing prompt ${promptId}`);
      for (const item of section.items ?? []) {
        if (!hasPrompt(content, item.titlePromptId)) errors.push(`advice/${departmentId}.json: missing item title ${item.titlePromptId}`);
        for (const promptId of Object.values(item.fieldPromptIds ?? {})) if (!hasPrompt(content, promptId)) errors.push(`advice/${departmentId}.json: missing field prompt ${promptId}`);
      }
    }
    for (const key of ['doctorNotePromptId', 'rememberPromptId']) if (!hasPrompt(content, file[key])) errors.push(`advice/${departmentId}.json: missing ${key}`);
    for (const [itemId, item] of Object.entries(file.teachBack ?? {})) {
      if (!hasPrompt(content, item.promptId)) errors.push(`advice/${departmentId}.json: missing teach-back prompt ${item.promptId}`);
      for (const [fieldId, field] of Object.entries(item.fields ?? {})) {
        if (!hasPrompt(content, field.labelPromptId) || !hasPrompt(content, field.answerPromptId) || !Array.isArray(field.synonyms) || field.synonyms.length === 0) {
          errors.push(`advice/${departmentId}.json: incomplete ${itemId}.${fieldId} teach-back field`);
        }
      }
    }
  }
  for (const department of hospital.departments) {
    if (!advice?.[department.id]) errors.push(`advice/: missing department file for ${department.id}`);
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
