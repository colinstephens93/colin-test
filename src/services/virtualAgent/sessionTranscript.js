export function parseTranscript(json) {
  try {
    const arr = JSON.parse(json ?? '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function serializeTranscript(entries) {
  return JSON.stringify(entries);
}

export function appendTranscriptEntry(entries, entry) {
  return [...entries, { ...entry, at: entry.at ?? new Date().toISOString() }];
}

/**
 * @param {Array<{ role: string; text: string }>} entries
 */
export function buildEscalationDraftFromTranscript(entries) {
  const userLines = entries.filter((e) => e.role === 'user').map((e) => e.text.trim()).filter(Boolean);
  const assistantLines = entries
    .filter((e) => e.role === 'assistant')
    .map((e) => e.text.trim())
    .filter(Boolean);

  const firstUser = userLines[0] ?? 'Virtual agent session';
  const title = firstUser.length > 80 ? `${firstUser.slice(0, 77)}…` : firstUser;

  const parts = [];
  if (userLines.length) {
    parts.push('User messages:\n' + userLines.map((l, i) => `${i + 1}. ${l}`).join('\n'));
  }
  if (assistantLines.length) {
    parts.push('Virtual agent responses:\n' + assistantLines.map((l, i) => `${i + 1}. ${l}`).join('\n'));
  }
  const description = parts.join('\n\n') || firstUser;

  return { title, description };
}

/**
 * @param {Array<{ role: string; text: string }>} entries
 */
export function firstUserQueryFromTranscript(entries) {
  const user = entries.find((e) => e.role === 'user');
  return user?.text?.trim() ?? '';
}
