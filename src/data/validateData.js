const supportedLanguages = ['te', 'hi', 'en'];

function hasPrompt(content, promptId) {
  return supportedLanguages.every((language) => typeof content[language]?.[promptId] === 'string');
}

export function validateStartupData({ hospital, keywords, prescription, content }) {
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

  if (!prescription.demoOnly || !hasPrompt(content, prescription.disclaimerPromptId)) {
    errors.push('prescription.json: demo disclaimer is required');
  }
  for (const item of prescription.items ?? []) {
    for (const field of ['namePromptId', 'placePromptId', 'amountPromptId', 'frequencyPromptId']) {
      if (!hasPrompt(content, item[field])) errors.push(`prescription.json: missing localized content ${item[field]}`);
    }
    if (item.teachBack) {
      for (const field of ['place', 'amount', 'frequency']) {
        if (!Array.isArray(item.teachBack[field]) || item.teachBack[field].length === 0) {
          errors.push(`prescription.json: teach-back synonyms missing for ${item.id}.${field}`);
        }
      }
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
