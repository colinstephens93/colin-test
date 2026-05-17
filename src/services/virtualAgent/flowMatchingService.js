import { listEnabledConversationFlows } from './conversationFlowService.js';

/**
 * @param {string} queryText
 * @param {ReturnType<import('./conversationFlowService.js').mapConversationFlow>[]} flows
 */
export function matchConversationFlow(queryText, flows) {
  const q = (queryText ?? '').trim().toLowerCase();
  if (!q) return null;

  /** @type {Array<{ flow: typeof flows[0]; keyword: string }>} */
  const hits = [];
  for (const flow of flows) {
    for (const keyword of flow.intentKeywords) {
      const k = keyword.toLowerCase();
      if (q.includes(k)) {
        hits.push({ flow, keyword: k });
      }
    }
  }
  if (hits.length === 0) return null;

  hits.sort((a, b) => {
    if (b.keyword.length !== a.keyword.length) return b.keyword.length - a.keyword.length;
    return a.flow.name.localeCompare(b.flow.name);
  });
  return hits[0].flow;
}

/**
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} queryText
 */
export function matchConversationFlowFromDb(db, queryText) {
  return matchConversationFlow(queryText, listEnabledConversationFlows(db));
}
