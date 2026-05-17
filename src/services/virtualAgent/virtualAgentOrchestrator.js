import {
  formatFlowStepMessage,
  getConversationFlow,
} from './conversationFlowService.js';
import { matchConversationFlowFromDb } from './flowMatchingService.js';
import {
  answerVirtualAgentQuery,
  virtualAgentFallbackResponse,
  VIRTUAL_AGENT_LLM_UNAVAILABLE_ANSWER,
} from '../ai/virtualAgentService.js';
import {
  appendSessionMessages,
  clearSessionFlowState,
  getVirtualAgentSession,
  updateSessionFlowState,
} from './virtualAgentSessionService.js';

/**
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} sessionId
 * @param {ReturnType<import('./conversationFlowService.js').getConversationFlow>} flow
 * @param {number} stepIndex
 */
function deliverFlowStep(db, sessionId, flow, stepIndex) {
  const step = flow.steps[stepIndex];
  const text = formatFlowStepMessage(step);
  appendSessionMessages(db, sessionId, [
    {
      role: 'assistant',
      text,
      source: 'flow',
      flowId: flow.id,
      stepIndex,
    },
  ]);
  return text;
}

/**
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {import('./llmClient.js').LLMClient} llmClient
 * @param {string} sessionId
 * @param {string} userText
 */
export async function handleVirtualAgentMessage(db, llmClient, sessionId, userText) {
  const session = getVirtualAgentSession(db, sessionId);
  appendSessionMessages(db, sessionId, [{ role: 'user', text: userText }]);

  if (session.flow && session.flowStepIndex != null) {
    const flow = getConversationFlow(db, session.flow.id);
    const idx = session.flowStepIndex;
    if (idx < flow.steps.length) {
      const answer = deliverFlowStep(db, sessionId, flow, idx);
      const nextIndex = idx + 1;
      if (nextIndex >= flow.steps.length) {
        clearSessionFlowState(db, sessionId);
        return {
          answer,
          sourceArticles: [],
          activeFlow: flow,
          flowComplete: true,
          session: getVirtualAgentSession(db, sessionId),
        };
      }
      updateSessionFlowState(db, sessionId, { flowId: flow.id, flowStepIndex: nextIndex });
      return {
        answer,
        sourceArticles: [],
        activeFlow: flow,
        flowComplete: false,
        session: getVirtualAgentSession(db, sessionId),
      };
    }
    clearSessionFlowState(db, sessionId);
  }

  const matched = matchConversationFlowFromDb(db, userText);
  if (matched) {
    updateSessionFlowState(db, sessionId, { flowId: matched.id, flowStepIndex: 0 });
    const answer = deliverFlowStep(db, sessionId, matched, 0);
    const nextIndex = 1;
    if (nextIndex >= matched.steps.length) {
      clearSessionFlowState(db, sessionId);
      return {
        answer,
        sourceArticles: [],
        activeFlow: matched,
        flowComplete: true,
        session: getVirtualAgentSession(db, sessionId),
      };
    }
    updateSessionFlowState(db, sessionId, { flowId: matched.id, flowStepIndex: nextIndex });
    return {
      answer,
      sourceArticles: [],
      activeFlow: matched,
      flowComplete: false,
      session: getVirtualAgentSession(db, sessionId),
    };
  }

  try {
    const rag = await answerVirtualAgentQuery(llmClient, db, userText);
    appendSessionMessages(db, sessionId, [
      {
        role: 'assistant',
        text: rag.answer,
        source: 'rag',
        sourceArticleIds: rag.sourceArticles.map((a) => a.id),
      },
    ]);
    return {
      answer: rag.answer,
      sourceArticles: rag.sourceArticles,
      activeFlow: null,
      flowComplete: false,
      session: getVirtualAgentSession(db, sessionId),
    };
  } catch {
    const fallback = virtualAgentFallbackResponse(VIRTUAL_AGENT_LLM_UNAVAILABLE_ANSWER);
    appendSessionMessages(db, sessionId, [
      { role: 'assistant', text: fallback.answer, source: 'rag' },
    ]);
    return {
      answer: fallback.answer,
      sourceArticles: [],
      activeFlow: null,
      flowComplete: false,
      session: getVirtualAgentSession(db, sessionId),
    };
  }
}
