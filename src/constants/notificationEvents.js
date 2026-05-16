export const Events = Object.freeze({
  TICKET_CREATED: 'ticket.created',
  TICKET_STATUS_CHANGED: 'ticket.status_changed',
  TICKET_ASSIGNED: 'ticket.assigned',
  TICKET_REASSIGNED: 'ticket.reassigned',
  TICKET_COMMENT_ADDED: 'ticket.comment_added',
  TICKET_SUBMITTER_REPLIED: 'ticket.submitter_replied',
  TICKET_PRIORITY_CHANGED: 'ticket.priority_changed',
  TICKET_RESOLVED: 'ticket.resolved',
  TICKET_CLOSED: 'ticket.closed',

  SLA_WARNING: 'sla.warning',
  SLA_BREACH: 'sla.breach',
  TICKET_UNASSIGNED_ESCALATION: 'ticket.unassigned_escalation',

  KB_ARTICLE_TICKET_LINK_STALE: 'kb.article_ticket_link_stale',
  KB_ARTICLE_REJECTED_FOR_AUTHOR: 'kb.article_rejected_for_author',
  KB_ARTICLE_REVIEW_DUE: 'kb.article_review_due',

  CHANGE_SUBMITTED_FOR_REVIEW: 'change.submitted_for_review',
  CHANGE_APPROVED: 'change.approved',
  CHANGE_REJECTED: 'change.rejected',

  PROBLEM_LINKED_TO_TICKET: 'problem.linked_to_ticket',
  PROBLEM_RESOLVED: 'problem.resolved',
  PROBLEM_ASSIGNED: 'problem.assigned',

  ASSET_ASSIGNED: 'asset.assigned',
});

/** Escalation alerts always send email regardless of user preferences. */
export const ESCALATION_EVENTS = new Set([
  Events.SLA_WARNING,
  Events.SLA_BREACH,
  Events.TICKET_UNASSIGNED_ESCALATION,
]);
