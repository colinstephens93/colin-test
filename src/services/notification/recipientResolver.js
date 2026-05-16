import { Events } from '../../constants/notificationEvents.js';
import { listWatcherUserIds } from './watcherService.js';

function unique(ids) {
  return [...new Set(ids.filter(Boolean))];
}

function listAdminUserIds(db) {
  return db.prepare(
    `SELECT id FROM users WHERE role = 'admin' AND status = 'active'`,
  ).all().map((r) => r.id);
}

/**
 * @returns {string[]} user ids
 */
export function resolveRecipients(db, eventType, payload) {
  switch (eventType) {
    case Events.TICKET_CREATED:
      return unique([payload.submitterId]);

    case Events.TICKET_ASSIGNED:
      return unique([payload.assignedTo]);

    case Events.TICKET_REASSIGNED:
      return unique([payload.assignedTo, payload.previousAssignee]);

    case Events.TICKET_STATUS_CHANGED:
    case Events.TICKET_RESOLVED:
    case Events.TICKET_CLOSED:
    case Events.TICKET_PRIORITY_CHANGED:
      return unique([
        payload.submitterId,
        ...listWatcherUserIds(db, 'Ticket', payload.ticketId),
      ]);

    case Events.TICKET_COMMENT_ADDED:
      return unique([
        payload.submitterId,
        ...listWatcherUserIds(db, 'Ticket', payload.ticketId),
      ]);

    case Events.TICKET_SUBMITTER_REPLIED:
      return unique([payload.assignedTo]);

    case Events.CHANGE_SUBMITTED_FOR_REVIEW:
      return unique(payload.approverIds ?? []);

    case Events.CHANGE_APPROVED:
    case Events.CHANGE_REJECTED:
      return unique([payload.requestorId]);

    case Events.PROBLEM_LINKED_TO_TICKET:
      return unique([payload.submitterId, payload.assignedTo]);

    case Events.PROBLEM_RESOLVED: {
      if (payload.recipientIds?.length) return unique(payload.recipientIds);
      const fromTickets = (payload.tickets ?? []).flatMap((t) => [t.submitterId, t.assignedTo]);
      return unique([payload.ownerId, ...fromTickets]);
    }

    case Events.PROBLEM_ASSIGNED:
      return unique([payload.ownerId ?? payload.agentId]);

    case Events.KB_ARTICLE_REJECTED_FOR_AUTHOR:
    case Events.KB_ARTICLE_REVIEW_DUE:
      return unique([payload.authorId]);

    case Events.KB_ARTICLE_TICKET_LINK_STALE:
      return unique([payload.assignedTo, payload.agentId]);

    case Events.SLA_WARNING:
      return unique([payload.assignedTo]);

    case Events.SLA_BREACH:
      return unique([payload.assignedTo, ...listAdminUserIds(db)]);

    case Events.TICKET_UNASSIGNED_ESCALATION:
      return listAdminUserIds(db);

    case Events.ASSET_ASSIGNED:
      return unique([payload.assignedUserId]);

    default:
      return unique(payload.recipientIds ?? []);
  }
}
