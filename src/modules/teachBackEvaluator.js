import { normalizeText } from './languageEngine.js';

const fields = ['place', 'amount', 'frequency'];
const negations = ['not', 'no', 'never', 'కాదు', 'లేదు', 'नहीं', 'मत'];

function hasUnnegatedPhrase(answer, phrase) {
  const normalizedAnswer = ` ${normalizeText(answer)} `;
  const normalizedPhrase = normalizeText(phrase);
  if (!normalizedPhrase) return false;
  let offset = normalizedAnswer.indexOf(` ${normalizedPhrase} `);
  while (offset !== -1) {
    const before = normalizedAnswer.slice(0, offset).trimEnd().split(' ').at(-1) ?? '';
    if (!negations.includes(before)) return true;
    offset = normalizedAnswer.indexOf(` ${normalizedPhrase} `, offset + 1);
  }
  return false;
}

export function evaluateTeachBack(answer, rubric) {
  const results = Object.fromEntries(fields.map((field) => [
    field,
    (rubric?.[field] ?? []).some((synonym) => hasUnnegatedPhrase(answer, synonym)),
  ]));
  const missingFields = fields.filter((field) => !results[field]);
  return Object.freeze({ passed: missingFields.length === 0, results, missingFields });
}
