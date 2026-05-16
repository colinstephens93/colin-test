import { Events } from '../../constants/notificationEvents.js';
import {
  assetLink,
  changeLink,
  kbArticleLink,
  problemLink,
  ticketLink,
} from './notificationLinks.js';

/**
 * @returns {{ summary: string, entityId: string | null, entityType: string | null, recordLink: string | null, templateVars: object }}
 */
export function buildNotificationContent(eventType, payload) {
  const ticketId = payload.ticketId ?? null;
  const publicNumber = payload.ticketPublicNumber ?? payload.publicNumber ?? '';
  const recordLink = ticketId ? ticketLink(ticketId) : null;

  const base = {
    publicNumber,
    title: payload.title ?? '',
    priority: payload.priority ?? payload.newPriority ?? '',
    recordLink: recordLink ?? '',
    preview: payload.preview ?? payload.commentPreview ?? '',
    newStatus: payload.newStatus ?? payload.status ?? '',
    previousPriority: payload.previousPriority ?? '',
    newPriority: payload.newPriority ?? payload.priority ?? '',
    submitterName: payload.submitterName ?? 'Submitter',
    reason: payload.reason ?? '',
    problemNumber: payload.publicNumber ?? payload.problemNumber ?? '',
    assetNumber: payload.assetNumber ?? '',
    assetName: payload.assetName ?? '',
    slaDetail: payload.slaDetail ?? '',
  };

  switch (eventType) {
    case Events.TICKET_CREATED:
      return {
        summary: `Ticket ${publicNumber} submitted`,
        entityId: ticketId,
        entityType: 'Ticket',
        recordLink,
        templateVars: base,
      };
    case Events.TICKET_ASSIGNED:
      return {
        summary: `Ticket ${publicNumber} assigned to you`,
        entityId: ticketId,
        entityType: 'Ticket',
        recordLink,
        templateVars: base,
      };
    case Events.TICKET_REASSIGNED:
      return {
        summary: `Ticket ${publicNumber} reassigned`,
        entityId: ticketId,
        entityType: 'Ticket',
        recordLink,
        templateVars: base,
      };
    case Events.TICKET_STATUS_CHANGED:
      return {
        summary: `Ticket ${publicNumber} is now ${base.newStatus}`,
        entityId: ticketId,
        entityType: 'Ticket',
        recordLink,
        templateVars: base,
      };
    case Events.TICKET_COMMENT_ADDED:
      return {
        summary: `New comment on ticket ${publicNumber}`,
        entityId: ticketId,
        entityType: 'Ticket',
        recordLink,
        templateVars: base,
      };
    case Events.TICKET_SUBMITTER_REPLIED:
      return {
        summary: `${base.submitterName} replied on ticket ${publicNumber}`,
        entityId: ticketId,
        entityType: 'Ticket',
        recordLink,
        templateVars: base,
      };
    case Events.TICKET_PRIORITY_CHANGED:
      return {
        summary: `Ticket ${publicNumber} priority: ${base.previousPriority} → ${base.newPriority}`,
        entityId: ticketId,
        entityType: 'Ticket',
        recordLink,
        templateVars: base,
      };
    case Events.TICKET_RESOLVED:
      return {
        summary: `Ticket ${publicNumber} resolved`,
        entityId: ticketId,
        entityType: 'Ticket',
        recordLink,
        templateVars: base,
      };
    case Events.TICKET_CLOSED:
      return {
        summary: `Ticket ${publicNumber} closed`,
        entityId: ticketId,
        entityType: 'Ticket',
        recordLink,
        templateVars: base,
      };
    case Events.SLA_WARNING:
      return {
        summary: `SLA warning on ticket ${publicNumber}`,
        entityId: ticketId,
        entityType: 'Ticket',
        recordLink,
        templateVars: base,
      };
    case Events.SLA_BREACH:
      return {
        summary: `SLA breached on ticket ${publicNumber}`,
        entityId: ticketId,
        entityType: 'Ticket',
        recordLink,
        templateVars: base,
      };
    case Events.TICKET_UNASSIGNED_ESCALATION:
      return {
        summary: `Unassigned ticket ${publicNumber} needs attention`,
        entityId: ticketId,
        entityType: 'Ticket',
        recordLink,
        templateVars: base,
      };
    case Events.CHANGE_SUBMITTED_FOR_REVIEW: {
      const link = changeLink(payload.changeId);
      return {
        summary: `Change ${payload.publicNumber} needs approval`,
        entityId: payload.changeId,
        entityType: 'ChangeRequest',
        recordLink: link,
        templateVars: { ...base, publicNumber: payload.publicNumber, recordLink: link },
      };
    }
    case Events.CHANGE_APPROVED:
    case Events.CHANGE_REJECTED: {
      const link = changeLink(payload.changeId);
      return {
        summary: eventType === Events.CHANGE_APPROVED
          ? `Change ${payload.publicNumber} approved`
          : `Change ${payload.publicNumber} rejected`,
        entityId: payload.changeId,
        entityType: 'ChangeRequest',
        recordLink: link,
        templateVars: { ...base, publicNumber: payload.publicNumber, recordLink: link, reason: payload.reason ?? '' },
      };
    }
    case Events.PROBLEM_LINKED_TO_TICKET:
      return {
        summary: `Problem ${payload.problemNumber ?? payload.publicNumber} linked to ticket ${publicNumber}`,
        entityId: ticketId,
        entityType: 'Ticket',
        recordLink,
        templateVars: {
          ...base,
          problemNumber: payload.problemNumber ?? payload.publicNumber ?? '',
        },
      };
    case Events.PROBLEM_RESOLVED: {
      const link = problemLink(payload.problemId);
      return {
        summary: `Problem ${payload.publicNumber} resolved`,
        entityId: payload.problemId,
        entityType: 'ProblemRecord',
        recordLink: link,
        templateVars: { problemNumber: payload.publicNumber, recordLink: link },
      };
    }
    case Events.PROBLEM_ASSIGNED: {
      const link = problemLink(payload.problemId);
      return {
        summary: `Problem ${payload.publicNumber} assigned to you`,
        entityId: payload.problemId,
        entityType: 'ProblemRecord',
        recordLink: link,
        templateVars: { problemNumber: payload.publicNumber, recordLink: link },
      };
    }
    case Events.KB_ARTICLE_REJECTED_FOR_AUTHOR:
    case Events.KB_ARTICLE_REVIEW_DUE: {
      const link = kbArticleLink(payload.articleId);
      return {
        summary: payload.title ? `KB: ${payload.title}` : 'Knowledge base notification',
        entityId: payload.articleId,
        entityType: 'KBArticle',
        recordLink: link,
        templateVars: { title: payload.title ?? '', recordLink: link },
      };
    }
    case Events.KB_ARTICLE_TICKET_LINK_STALE:
      return {
        summary: `Linked KB article inactive for ticket ${publicNumber}`,
        entityId: ticketId,
        entityType: 'Ticket',
        recordLink,
        templateVars: base,
      };
    case Events.ASSET_ASSIGNED: {
      const link = assetLink(payload.assetId);
      return {
        summary: `Asset ${payload.assetNumber} assigned to you`,
        entityId: payload.assetId,
        entityType: 'Asset',
        recordLink: link,
        templateVars: {
          assetNumber: payload.assetNumber ?? '',
          assetName: payload.assetName ?? '',
          recordLink: link,
        },
      };
    }
    default:
      return {
        summary: payload.summary ?? 'Notification',
        entityId: payload.entityId ?? null,
        entityType: payload.entityType ?? null,
        recordLink: payload.recordLink ?? null,
        templateVars: { ...base, recordLink: payload.recordLink ?? '' },
      };
  }
}
