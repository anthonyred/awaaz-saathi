const scriptPatterns = {
  telugu: /[\u0C00-\u0C7F]/u,
  devanagari: /[\u0900-\u097F]/u,
  latin: /[A-Za-z]/u,
};

export const MAX_INPUT_CHARACTERS = 256;

export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’']/gu, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/gu, ' ');
}

export function detectScript(value) {
  const text = String(value ?? '');
  const scripts = [
    scriptPatterns.telugu.test(text) && 'Telugu',
    scriptPatterns.devanagari.test(text) && 'Devanagari',
    scriptPatterns.latin.test(text) && 'Latin',
  ].filter(Boolean);
  if (scripts.length === 0) return 'unknown';
  return scripts.length > 1 ? 'mixed' : scripts[0];
}

function editDistance(left, right) {
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const above = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (left[i - 1] === right[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return row[right.length];
}

function similarity(left, right) {
  if (!left || !right) return 0;
  if (left === right) return 1;
  return 1 - editDistance(left, right) / Math.max(left.length, right.length);
}

export function scoreAlias(transcript, alias) {
  const input = normalizeText(transcript);
  const expected = normalizeText(alias);
  if (!input || !expected) return 0;
  if (input === expected) return 1;
  if (` ${input} `.includes(` ${expected} `)) return expected.split(' ').length === 1 ? 0.78 : 0.98;

  const inputWords = input.split(' ');
  const expectedWords = expected.split(' ');
  const wordScores = expectedWords.map((word) => Math.max(...inputWords.map((candidate) => similarity(candidate, word))));
  const average = wordScores.reduce((total, score) => total + score, 0) / wordScores.length;
  const allWordsClose = wordScores.every((score) => score >= 0.62);
  return allWordsClose ? Math.min(0.94, average * 0.94) : similarity(input, expected) * 0.85;
}

function allTerms(groups) {
  return Object.values(groups ?? {}).flatMap((value) => Array.isArray(value)
    ? value
    : value && typeof value === 'object' ? allTerms(value) : []);
}

export function detectEmergency(transcript, emergencyTable) {
  const normalized = normalizeText(transcript);
  if (!normalized) return null;
  const terms = allTerms(emergencyTable);
  for (const term of terms) {
    const alias = normalizeText(term);
    if (!alias) continue;
    let offset = (` ${normalized} `).indexOf(` ${alias} `);
    while (offset !== -1) {
      const padded = ` ${normalized} `;
      const before = padded.slice(0, offset).trimEnd().split(' ').slice(-3);
      const afterOffset = offset + alias.length + 1;
      const after = padded.slice(afterOffset).trimStart().split(' ').slice(0, 2);
      const negatedBefore = before.some((word, index) => (
        ['no', 'not', 'never', 'dont', 'cannot', 'లేదు', 'కాదు', 'नहीं'].includes(word)
        || (word === 'do' && before[index + 1] === 'not')
      ));
      const negatedAfter = after.some((word) => ['no', 'not', 'లేదు', 'కాదు', 'नहीं'].includes(word));
      // Prefix/suffix checks are outside the matched phrase, so internal words
      // in "cannot breathe" or "not responding" do not suppress the match.
      if (negatedBefore || negatedAfter) {
        offset = (` ${normalized} `).indexOf(` ${alias} `, offset + 1);
        continue;
      }
      return { kind: 'emergency', trigger: term, matchedPhrase: term, normalized, script: detectScript(transcript) };
    }
  }
  return null;
}

export function matchDepartment(transcript, hospital, keywordTables) {
  if (Array.from(String(transcript ?? '')).length > MAX_INPUT_CHARACTERS) {
    return { kind: 'invalid', reason: 'input_too_long', normalized: '', script: detectScript(transcript) };
  }
  const normalized = normalizeText(transcript);
  const script = detectScript(transcript);
  const emergency = detectEmergency(transcript, keywordTables.emergency);
  if (emergency) return emergency;

  if (!normalized) {
    return { kind: 'default', departmentId: 'general_medicine', score: 0, normalized, script };
  }

  const ranked = hospital.departments.map((department) => {
    const aliases = allTerms(keywordTables.departments[department.id]);
    const score = Math.max(0, ...aliases.map((alias) => scoreAlias(normalized, alias)));
    return { departmentId: department.id, score };
  }).sort((left, right) => right.score - left.score || left.departmentId.localeCompare(right.departmentId));

  const threshold = keywordTables.matchThreshold ?? 0.72;
  const tieMargin = keywordTables.tieMargin ?? 0.06;
  const best = ranked[0];
  if (!best || best.score < threshold) {
    return { kind: 'default', departmentId: 'general_medicine', score: best?.score ?? 0, normalized, script };
  }

  const tied = ranked.filter((candidate) => best.score - candidate.score <= tieMargin && candidate.score >= threshold);
  if (tied.length > 1) {
    return { kind: 'clarify', candidates: tied.map(({ departmentId }) => departmentId), score: best.score, normalized, script };
  }
  return { kind: 'match', departmentId: best.departmentId, score: best.score, normalized, script };
}
