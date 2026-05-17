import { randomUUID } from 'crypto';
import { audit } from '../auditContext.js';
import { ValidationError, NotFoundError } from '../../errors/index.js';

const RULE_SELECT = `
  SELECT r.*,
         tc.name AS category_name,
         tc.slug AS category_slug,
         tc.is_active AS category_is_active,
         tc.created_at AS category_created_at,
         tc.updated_at AS category_updated_at,
         u.id AS assignee_user_id,
         u.email AS assignee_email,
         u.name AS assignee_name
  FROM routing_rule r
  INNER JOIN ticket_category tc ON tc.id = r.category_id
  LEFT JOIN users u ON u.id = r.assignee_id
`;

function mapCategory(row) {
  return {
    id: row.category_id,
    name: row.category_name,
    slug: row.category_slug,
    isActive: row.category_is_active === 1,
    createdAt: row.category_created_at,
    updatedAt: row.category_updated_at,
  };
}

export function mapRoutingRule(row) {
  if (!row) return null;
  return {
    id: row.id,
    category: mapCategory(row),
    assignee: row.assignee_user_id
      ? { id: row.assignee_user_id, email: row.assignee_email, name: row.assignee_name ?? '' }
      : null,
    teamName: row.team_name ?? null,
    isEnabled: row.is_enabled === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getRuleOrThrow(db, id) {
  const row = db.prepare(`${RULE_SELECT} WHERE r.id = ?`).get(id);
  if (!row) throw new NotFoundError(`Routing rule ${id} not found`);
  return row;
}

function validateTarget(db, { assigneeId, teamName }) {
  const hasAssignee = Boolean(assigneeId);
  const team = (teamName ?? '').trim();
  if (!hasAssignee && !team) {
    throw new ValidationError('Routing rule requires assigneeId or teamName');
  }
  if (hasAssignee) {
    const u = db.prepare(`SELECT id, role, status FROM users WHERE id = ?`).get(assigneeId);
    if (!u || u.status !== 'active') {
      throw new ValidationError('Assignee must be an active user');
    }
    if (u.role !== 'agent') {
      throw new ValidationError('Assignee must be a service desk agent');
    }
  }
}

function validateCategory(db, categoryId) {
  const cat = db.prepare('SELECT id FROM ticket_category WHERE id = ? AND is_active = 1').get(categoryId);
  if (!cat) throw new ValidationError(`Category ${categoryId} not found or inactive`);
}

export function listRoutingRules(db) {
  return db.prepare(`${RULE_SELECT} ORDER BY tc.name ASC`).all().map(mapRoutingRule);
}

export function createRoutingRule(db, adminId, { categoryId, assigneeId = null, teamName = null }) {
  validateCategory(db, categoryId);
  validateTarget(db, { assigneeId, teamName });

  const existing = db.prepare('SELECT id FROM routing_rule WHERE category_id = ?').get(categoryId);
  if (existing) {
    throw new ValidationError('A routing rule already exists for this category');
  }

  const id = randomUUID();
  const team = teamName?.trim() || null;
  db.prepare(
    `INSERT INTO routing_rule (id, category_id, assignee_id, team_name, is_enabled, created_by)
     VALUES (?, ?, ?, ?, 1, ?)`,
  ).run(id, categoryId, assigneeId ?? null, team, adminId);

  audit(db, {
    entityType: 'RoutingRule',
    entityId: id,
    action: 'routing_rule_created',
    actorId: adminId,
    newValues: { categoryId, assigneeId, teamName: team, isEnabled: true },
  });

  return mapRoutingRule(getRuleOrThrow(db, id));
}

export function updateRoutingRule(db, adminId, id, { assigneeId, teamName }) {
  const row = getRuleOrThrow(db, id);
  const nextAssignee = assigneeId !== undefined ? assigneeId : row.assignee_id;
  const nextTeam = teamName !== undefined ? teamName : row.team_name;
  validateTarget(db, { assigneeId: nextAssignee, teamName: nextTeam });

  const previous = {
    assigneeId: row.assignee_id,
    teamName: row.team_name,
    isEnabled: row.is_enabled === 1,
  };

  db.prepare(
    `UPDATE routing_rule
     SET assignee_id = ?, team_name = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(nextAssignee ?? null, nextTeam?.trim() || null, id);

  audit(db, {
    entityType: 'RoutingRule',
    entityId: id,
    action: 'routing_rule_updated',
    actorId: adminId,
    previousValues: previous,
    newValues: { assigneeId: nextAssignee, teamName: nextTeam?.trim() || null },
  });

  return mapRoutingRule(getRuleOrThrow(db, id));
}

export function deleteRoutingRule(db, adminId, id) {
  getRuleOrThrow(db, id);
  db.prepare('DELETE FROM routing_rule WHERE id = ?').run(id);
  audit(db, {
    entityType: 'RoutingRule',
    entityId: id,
    action: 'routing_rule_deleted',
    actorId: adminId,
    previousValues: { id },
    newValues: {},
  });
  return true;
}

export function setRoutingRuleEnabled(db, adminId, id, enabled) {
  const row = getRuleOrThrow(db, id);
  const flag = enabled ? 1 : 0;
  db.prepare(
    `UPDATE routing_rule SET is_enabled = ?, updated_at = datetime('now') WHERE id = ?`,
  ).run(flag, id);

  audit(db, {
    entityType: 'RoutingRule',
    entityId: id,
    action: enabled ? 'routing_rule_enabled' : 'routing_rule_disabled',
    actorId: adminId,
    previousValues: { isEnabled: row.is_enabled === 1 },
    newValues: { isEnabled: enabled },
  });

  return mapRoutingRule(getRuleOrThrow(db, id));
}
