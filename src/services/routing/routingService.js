import { auditAiAction } from '../auditContext.js';
import { SYSTEM_AI_USER_ID } from '../../constants/systemUsers.js';
import { dispatch, Events } from '../notificationDispatcher.js';

/**
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} categoryId
 */
export function findEnabledRuleForCategory(db, categoryId) {
  return db
    .prepare(
      `SELECT id, category_id, assignee_id, team_name, is_enabled
       FROM routing_rule
       WHERE category_id = ? AND is_enabled = 1`,
    )
    .get(categoryId);
}

/**
 * Apply routing for a newly classified ticket. No-op when no enabled rule exists.
 *
 * @param {import('node:sqlite').DatabaseSync} db write pool
 * @param {string} ticketId
 * @param {string} categoryId
 * @returns {{ assignedTo: string | null, routedTeamName: string | null }}
 */
export function applyRouting(db, ticketId, categoryId) {
  const rule = findEnabledRuleForCategory(db, categoryId);
  if (!rule) {
    return { assignedTo: null, routedTeamName: null };
  }

  if (rule.assignee_id) {
    db.prepare(
      `UPDATE ticket SET assigned_to = ?, routed_team_name = NULL, updated_at = datetime('now') WHERE id = ?`,
    ).run(rule.assignee_id, ticketId);

    auditAiAction(db, {
      entityType: 'Ticket',
      entityId: ticketId,
      action: 'ticket_routed',
      actorId: SYSTEM_AI_USER_ID,
      previousValues: { assignedTo: null },
      newValues: { assignedTo: rule.assignee_id, routingRuleId: rule.id },
      aiFeature: 'routing',
    });

    dispatch(Events.TICKET_ASSIGNED, {
      ticketId,
      assignedTo: rule.assignee_id,
      assignedBy: SYSTEM_AI_USER_ID,
    });

    return { assignedTo: rule.assignee_id, routedTeamName: null };
  }

  const team = (rule.team_name ?? '').trim();
  if (team) {
    db.prepare(
      `UPDATE ticket SET routed_team_name = ?, updated_at = datetime('now') WHERE id = ?`,
    ).run(team, ticketId);

    auditAiAction(db, {
      entityType: 'Ticket',
      entityId: ticketId,
      action: 'ticket_routed_to_team',
      actorId: SYSTEM_AI_USER_ID,
      previousValues: { routedTeamName: null },
      newValues: { routedTeamName: team, routingRuleId: rule.id },
      aiFeature: 'routing',
    });

    return { assignedTo: null, routedTeamName: team };
  }

  return { assignedTo: null, routedTeamName: null };
}
