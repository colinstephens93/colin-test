import { randomUUID } from 'crypto';
import {
  VA_OUTCOME_ESCALATED,
  VA_OUTCOME_RESOLVED,
  VA_OUTCOME_ABANDONED,
  VIRTUAL_AGENT_SYSTEM_DISCLAIMER,
  virtualAgentOutcomeToGraphql,
} from '../../constants/virtualAgentSessionOutcomes.js';
import { ValidationError, NotFoundError, ForbiddenError } from '../../errors/index.js';
import { getConversationFlow } from './conversationFlowService.js';
import {
  appendTranscriptEntry,
  parseTranscript,
  serializeTranscript,
} from './sessionTranscript.js';

function loadSessionRow(db, id) {
  return db.prepare('SELECT * FROM virtual_agent_session WHERE id = ?').get(id);
}

export function mapVirtualAgentSession(db, row) {
  if (!row) return null;
  const transcript = parseTranscript(row.session_transcript);
  let flow = null;
  if (row.conversation_flow_id) {
    try {
      flow = getConversationFlow(db, row.conversation_flow_id);
    } catch {
      flow = null;
    }
  }
  return {
    id: row.id,
    userId: row.user_id,
    outcome: virtualAgentOutcomeToGraphql(row.outcome),
    ticketId: row.ticket_id ?? null,
    flow,
    flowStepIndex: row.flow_step_index ?? null,
    transcript,
    deflectionEventId: row.deflection_event_id ?? null,
    startedAt: row.started_at,
    endedAt: row.ended_at ?? null,
    isOpen: row.ended_at == null,
  };
}

export function getVirtualAgentSession(db, id) {
  const row = loadSessionRow(db, id);
  if (!row) throw new NotFoundError(`Virtual agent session ${id} not found`);
  return mapVirtualAgentSession(db, row);
}

export function assertSessionOwner(session, userId, isAdmin = false) {
  if (isAdmin) return;
  if (session.userId !== userId) {
    throw new ForbiddenError('You may only access your own virtual agent sessions');
  }
}

export function assertSessionOpen(session) {
  if (!session.isOpen) {
    throw new ValidationError('Virtual agent session is already closed');
  }
}

export function startVirtualAgentSession(db, userId) {
  const id = randomUUID();
  const transcript = serializeTranscript([
    { role: 'system', text: VIRTUAL_AGENT_SYSTEM_DISCLAIMER, at: new Date().toISOString() },
  ]);
  db.prepare(
    `INSERT INTO virtual_agent_session (id, user_id, session_transcript, started_at)
     VALUES (?, ?, ?, datetime('now'))`,
  ).run(id, userId, transcript);
  return getVirtualAgentSession(db, id);
}

export function persistSessionTranscript(db, sessionId, entries) {
  db.prepare(
    `UPDATE virtual_agent_session SET session_transcript = ? WHERE id = ?`,
  ).run(serializeTranscript(entries), sessionId);
}

export function updateSessionFlowState(db, sessionId, { flowId, flowStepIndex }) {
  db.prepare(
    `UPDATE virtual_agent_session
     SET conversation_flow_id = ?, flow_step_index = ?
     WHERE id = ?`,
  ).run(flowId ?? null, flowStepIndex ?? null, sessionId);
}

export function clearSessionFlowState(db, sessionId) {
  updateSessionFlowState(db, sessionId, { flowId: null, flowStepIndex: null });
}

export function endVirtualAgentSession(db, sessionId, outcome, extras = {}) {
  db.prepare(
    `UPDATE virtual_agent_session
     SET outcome = ?,
         ended_at = datetime('now'),
         ticket_id = COALESCE(?, ticket_id),
         deflection_event_id = COALESCE(?, deflection_event_id)
     WHERE id = ?`,
  ).run(
    outcome,
    extras.ticketId ?? null,
    extras.deflectionEventId ?? null,
    sessionId,
  );
  return getVirtualAgentSession(db, sessionId);
}

export function linkSessionTicket(db, sessionId, ticketId) {
  const row = loadSessionRow(db, sessionId);
  if (!row) throw new NotFoundError(`Virtual agent session ${sessionId} not found`);
  if (row.outcome !== VA_OUTCOME_ESCALATED) {
    throw new ValidationError('Session must be escalated before linking a ticket');
  }
  db.prepare(`UPDATE virtual_agent_session SET ticket_id = ? WHERE id = ?`).run(ticketId, sessionId);
}

export function linkVirtualAgentSessionOnTicketCreate(db, sessionId, ticketId, userId) {
  const row = loadSessionRow(db, sessionId);
  if (!row) throw new NotFoundError(`Virtual agent session ${sessionId} not found`);
  if (row.user_id !== userId) {
    throw new ForbiddenError('Virtual agent session does not belong to this user');
  }
  if (row.outcome !== VA_OUTCOME_ESCALATED) {
    throw new ValidationError('Only escalated virtual agent sessions can be linked to a new ticket');
  }
  linkSessionTicket(db, sessionId, ticketId);
}

export function markSessionResolved(db, sessionId, deflectionEventId) {
  return endVirtualAgentSession(db, sessionId, VA_OUTCOME_RESOLVED, { deflectionEventId });
}

export function markSessionEscalated(db, sessionId) {
  return endVirtualAgentSession(db, sessionId, VA_OUTCOME_ESCALATED);
}

export function markSessionAbandoned(db, sessionId) {
  return endVirtualAgentSession(db, sessionId, VA_OUTCOME_ABANDONED);
}

export function appendSessionMessages(db, sessionId, newEntries) {
  const row = loadSessionRow(db, sessionId);
  if (!row) throw new NotFoundError(`Virtual agent session ${sessionId} not found`);
  let entries = parseTranscript(row.session_transcript);
  for (const e of newEntries) {
    entries = appendTranscriptEntry(entries, e);
  }
  persistSessionTranscript(db, sessionId, entries);
  return entries;
}
