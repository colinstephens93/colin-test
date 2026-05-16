import { audit } from '../auditContext.js';
import { ValidationError } from '../../errors/index.js';
import { changeTypeToGraphql } from '../../constants/changeTypes.js';

function loadGroup(db, changeType) {
  return db.prepare('SELECT * FROM change_approver_group WHERE change_type = ?').get(changeType);
}

function loadMembers(db, groupId) {
  return db.prepare(`
    SELECT u.id, u.email, u.name, u.role
    FROM change_approver_member m
    INNER JOIN users u ON u.id = m.user_id
    WHERE m.group_id = ?
    ORDER BY u.name ASC, u.email ASC
  `).all(groupId);
}

export function mapApproverGroupGraphql(db, changeType) {
  const group = loadGroup(db, changeType);
  if (!group) return null;
  const members = loadMembers(db, group.id);
  return {
    changeType: changeTypeToGraphql(changeType),
    approvalThreshold: group.approval_threshold,
    approvers: members.map((m) => ({
      id: m.id,
      email: m.email,
      name: m.name,
      role: m.role,
    })),
    updatedAt: group.updated_at,
  };
}

export function getChangeApproverConfig(db) {
  return {
    normal: mapApproverGroupGraphql(db, 'normal'),
    emergency: mapApproverGroupGraphql(db, 'emergency'),
  };
}

function validateApproverUsers(db, userIds) {
  if (!userIds.length) {
    throw new ValidationError('At least one approver is required');
  }
  for (const uid of userIds) {
    const u = db.prepare(
      `SELECT id, role, status FROM users WHERE id = ?`,
    ).get(uid);
    if (!u || u.status !== 'active') {
      throw new ValidationError(`Invalid approver user: ${uid}`);
    }
    if (u.role !== 'agent' && u.role !== 'admin') {
      throw new ValidationError('Approvers must be agents or administrators');
    }
  }
}

export function setNormalApprovers(db, adminId, { userIds, approvalThreshold }) {
  const group = loadGroup(db, 'normal');
  if (!userIds?.length) throw new ValidationError('userIds is required');
  validateApproverUsers(db, userIds);
  const threshold = approvalThreshold ?? group.approval_threshold;
  if (!Number.isInteger(threshold) || threshold < 1 || threshold > userIds.length) {
    throw new ValidationError('approvalThreshold must be between 1 and the number of approvers');
  }

  const previous = { userIds: loadMembers(db, group.id).map((m) => m.id), threshold: group.approval_threshold };

  db.prepare(
    'UPDATE change_approver_group SET approval_threshold = ?, updated_at = datetime(\'now\') WHERE id = ?',
  ).run(threshold, group.id);
  db.prepare('DELETE FROM change_approver_member WHERE group_id = ?').run(group.id);
  const ins = db.prepare('INSERT INTO change_approver_member (group_id, user_id) VALUES (?, ?)');
  for (const uid of userIds) ins.run(group.id, uid);

  audit(db, {
    entityType: 'ChangeApproverGroup',
    entityId: group.id,
    action: 'change_approver_config_updated',
    actorId: adminId,
    previousValues: previous,
    newValues: { userIds, approvalThreshold: threshold, changeType: 'normal' },
  });

  return mapApproverGroupGraphql(db, 'normal');
}

export function setEmergencyApprovers(db, adminId, { userIds }) {
  const group = loadGroup(db, 'emergency');
  if (!userIds?.length) throw new ValidationError('userIds is required');
  validateApproverUsers(db, userIds);

  const previous = { userIds: loadMembers(db, group.id).map((m) => m.id) };

  db.prepare(
    'UPDATE change_approver_group SET updated_at = datetime(\'now\') WHERE id = ?',
  ).run(group.id);
  db.prepare('DELETE FROM change_approver_member WHERE group_id = ?').run(group.id);
  const ins = db.prepare('INSERT INTO change_approver_member (group_id, user_id) VALUES (?, ?)');
  for (const uid of userIds) ins.run(group.id, uid);

  audit(db, {
    entityType: 'ChangeApproverGroup',
    entityId: group.id,
    action: 'change_approver_config_updated',
    actorId: adminId,
    previousValues: previous,
    newValues: { userIds, changeType: 'emergency' },
  });

  return mapApproverGroupGraphql(db, 'emergency');
}

export function isUserApproverForType(db, userId, changeType) {
  const group = loadGroup(db, changeType);
  if (!group) return false;
  const row = db.prepare(
    'SELECT 1 FROM change_approver_member WHERE group_id = ? AND user_id = ?',
  ).get(group.id, userId);
  return Boolean(row);
}

export function listApproverUserIds(db, changeType) {
  const group = loadGroup(db, changeType);
  if (!group) return [];
  return db.prepare(
    'SELECT user_id FROM change_approver_member WHERE group_id = ?',
  ).all(group.id).map((r) => r.user_id);
}

export function getApprovalThreshold(db, changeType) {
  const group = loadGroup(db, changeType);
  return group?.approval_threshold ?? 1;
}
