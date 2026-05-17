import { getReadDb, getWriteDb } from '../db/pool.js';
import { ForbiddenError, ValidationError } from '../errors/index.js';
import { getSharedLLMClient } from '../services/ai/llmSingleton.js';
import { recordDeflection } from '../services/deflectionService.js';
import { loadKbArticleRow } from '../services/kb/kbArticleMgmtService.js';
import {
  createConversationFlow,
  deleteConversationFlow,
  listConversationFlows,
  setConversationFlowEnabled,
  updateConversationFlow,
} from '../services/virtualAgent/conversationFlowService.js';
import { handleVirtualAgentMessage } from '../services/virtualAgent/virtualAgentOrchestrator.js';
import { buildVirtualAgentSessionReport } from '../services/virtualAgent/virtualAgentReportingService.js';
import {
  assertSessionOpen,
  assertSessionOwner,
  getVirtualAgentSession,
  markSessionAbandoned,
  markSessionEscalated,
  markSessionResolved,
  startVirtualAgentSession,
} from '../services/virtualAgent/virtualAgentSessionService.js';
import {
  buildEscalationDraftFromTranscript,
  firstUserQueryFromTranscript,
} from '../services/virtualAgent/sessionTranscript.js';

function requireAuth(user) {
  if (!user) throw new ForbiddenError('Authentication required');
}

function requireAdmin(user) {
  requireAuth(user);
  if (user.role !== 'admin') {
    throw new ForbiddenError('Only administrators may manage conversation flows');
  }
}

export const virtualAgentResolvers = {
  Query: {
    conversationFlows(_p, _args, { user }) {
      requireAdmin(user);
      return listConversationFlows(getReadDb());
    },

    virtualAgentSession(_p, { id }, { user }) {
      requireAuth(user);
      const session = getVirtualAgentSession(getReadDb(), id);
      assertSessionOwner(session, user.sub, user.role === 'admin');
      return session;
    },

    virtualAgentSessions(_p, { period, startDate, endDate, filter }, { user }) {
      requireAdmin(user);
      return buildVirtualAgentSessionReport(getReadDb(), {
        period,
        startDate: startDate ?? undefined,
        endDate: endDate ?? undefined,
        outcome: filter?.outcome ?? null,
        userId: filter?.userId ?? null,
      });
    },
  },

  Mutation: {
    createConversationFlow(_p, { input }, { user }) {
      requireAdmin(user);
      return createConversationFlow(getWriteDb(), user.sub, input);
    },

    updateConversationFlow(_p, { id, input }, { user }) {
      requireAdmin(user);
      return updateConversationFlow(getWriteDb(), user.sub, id, input);
    },

    deleteConversationFlow(_p, { id }, { user }) {
      requireAdmin(user);
      return deleteConversationFlow(getWriteDb(), user.sub, id);
    },

    enableConversationFlow(_p, { id }, { user }) {
      requireAdmin(user);
      return setConversationFlowEnabled(getWriteDb(), user.sub, id, true);
    },

    disableConversationFlow(_p, { id }, { user }) {
      requireAdmin(user);
      return setConversationFlowEnabled(getWriteDb(), user.sub, id, false);
    },

    startVirtualAgentSession(_p, _args, { user }) {
      requireAuth(user);
      return startVirtualAgentSession(getWriteDb(), user.sub);
    },

    async virtualAgentMessage(_p, { sessionId, text }, { user }) {
      requireAuth(user);
      const db = getWriteDb();
      const session = getVirtualAgentSession(db, sessionId);
      assertSessionOwner(session, user.sub, user.role === 'admin');
      assertSessionOpen(session);
      const trimmed = (text ?? '').trim();
      if (!trimmed) throw new ValidationError('Message text cannot be empty');

      const result = await handleVirtualAgentMessage(db, getSharedLLMClient(), sessionId, trimmed);
      return {
        session: result.session,
        answer: result.answer,
        sourceArticles: result.sourceArticles,
        activeFlow: result.activeFlow,
        flowComplete: result.flowComplete,
      };
    },

    markVirtualAgentSelfResolved(_p, { sessionId, articleId }, { user }) {
      requireAuth(user);
      const db = getWriteDb();
      const session = getVirtualAgentSession(db, sessionId);
      assertSessionOwner(session, user.sub, user.role === 'admin');
      assertSessionOpen(session);

      const article = loadKbArticleRow(db, articleId);
      if (!article || article.status !== 'Published') {
        throw new ValidationError('A published KB article is required for self-resolution');
      }

      const queryText = firstUserQueryFromTranscript(session.transcript);
      const deflection = recordDeflection(db, {
        userId: user.sub,
        articleId,
        queryText,
      });

      return markSessionResolved(db, sessionId, deflection.id);
    },

    prepareVirtualAgentEscalation(_p, { sessionId }, { user }) {
      requireAuth(user);
      const db = getWriteDb();
      const session = getVirtualAgentSession(db, sessionId);
      assertSessionOwner(session, user.sub, user.role === 'admin');
      assertSessionOpen(session);

      const draft = buildEscalationDraftFromTranscript(session.transcript);
      markSessionEscalated(db, sessionId);

      return {
        session: getVirtualAgentSession(db, sessionId),
        suggestedTicket: draft,
      };
    },

    abandonVirtualAgentSession(_p, { sessionId }, { user }) {
      requireAuth(user);
      const db = getWriteDb();
      const session = getVirtualAgentSession(db, sessionId);
      assertSessionOwner(session, user.sub, user.role === 'admin');
      assertSessionOpen(session);
      return markSessionAbandoned(db, sessionId);
    },
  },

  VirtualAgentEscalationPayload: {
    session: (parent) => parent.session,
    suggestedTicket: (parent) => parent.suggestedTicket,
  },
};
