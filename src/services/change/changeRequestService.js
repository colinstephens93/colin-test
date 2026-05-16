import { randomUUID } from 'crypto';
import { audit } from '../auditContext.js';
import { dispatch, Events } from '../notificationDispatcher.js';
import { reserveNextChangePublicNumber } from '../../db/change-number.js';
import {
  assetLifecycleToGraphql,
  assertChangeType,
  changeStatusToGraphql,
  changeTypeToGraphql,
} from '../../constants/changeTypes.js';
import { ForbiddenError, NotFoundError, ValidationError } from '../../errors/index.js';
import { isUserApproverForType } from './changeApproverConfigService.js';
import { notifyApproversOnSubmit } from './changeApprovalService.js';
import {
  assertAdminClose,
  assertCanEditChange,
  assertCanMutateWorkflow,
  assertTransition,
  submitTargetStatus,
} from './changeStatusService.js';
import { getChangeTemplate } from './changeTemplateService.js';

const CHANGE_COLUMNS = `
  cr.id, cr.public_number, cr.title, cr.description, cr.change_type, cr.reason,
  cr.risk_assessment, cr.rollback_plan, cr.planned_start, cr.planned_end,
  cr.status, cr.requestor_id, cr.template_id, cr.outcome_notes,
  cr.submitted_at, cr.status_changed_at, cr.status_changed_by,
  cr.created_at, cr.updated_at
`;

function validateRequiredFields(input) {
  const errors = [];
  if (!input.title?.trim()) errors.push('title is required');
  if (!input.description?.trim()) errors.push('description is required');
  if (!input.reason?.trim()) errors.push('reason is required');
  if (!input.plannedStart) errors.push('plannedStart is required');
  if (!input.plannedEnd) errors.push('plannedEnd is required');
  if (input.changeType) assertChangeType(input.changeType);
  if (errors.length) throw new ValidationError(errors.join('; '));
}

function loadChangeRow(db, id, actorId = null) {
  const row = db.prepare(`SELECT ${CHANGE_COLUMNS} FROM change_request cr WHERE cr.id = ?`).get(id);
  if (!row) return null;
  if (actorId && row.change_type) {
    row._isApprover = isUserApproverForType(db, actorId, row.change_type);
  }
  return row;
}

function loadLinkedAssets(db, changeId) {
  return db.prepare(`
    SELECT a.id, a.asset_number, a.name, a.category, a.lifecycle_status
    FROM change_request_asset cra
    INNER JOIN asset a ON a.id = cra.asset_id
    WHERE cra.change_request_id = ?
    ORDER BY a.name ASC
  `).all(changeId);
}

function loadApprovals(db, changeId) {
  return db.prepare(`
    SELECT ca.id, ca.decision, ca.reason, ca.created_at,
           u.id AS approver_id, u.email AS approver_email, u.name AS approver_name
    FROM change_approval ca
    INNER JOIN users u ON u.id = ca.approver_id
    WHERE ca.change_request_id = ?
    ORDER BY ca.created_at ASC
  `).all(changeId);
}

function loadRequestor(db, requestorId) {
  return db.prepare('SELECT id, email, name FROM users WHERE id = ?').get(requestorId);
}

export function mapChangeGraphql(db, row) {
  if (!row) return null;
  const assets = loadLinkedAssets(db, row.id);
  const approvals = loadApprovals(db, row.id);
  const requestor = loadRequestor(db, row.requestor_id);
  return {
    id: row.id,
    publicNumber: row.public_number,
    title: row.title,
    description: row.description,
    changeType: changeTypeToGraphql(row.change_type),
    reason: row.reason,
    riskAssessment: row.risk_assessment,
    rollbackPlan: row.rollback_plan,
    plannedStart: row.planned_start,
    plannedEnd: row.planned_end,
    status: changeStatusToGraphql(row.status),
    requestor: requestor
      ? { id: requestor.id, email: requestor.email, name: requestor.name }
      : { id: row.requestor_id, email: '', name: '' },
    templateId: row.template_id,
    outcomeNotes: row.outcome_notes,
    submittedAt: row.submitted_at,
    statusChangedAt: row.status_changed_at,
    linkedAssets: assets.map((a) => ({
      id: a.id,
      assetNumber: a.asset_number,
      name: a.name,
      category: a.category,
      lifecycleStatus: assetLifecycleToGraphql(a.lifecycle_status),
    })),
    approvals: approvals.map((a) => ({
      id: a.id,
      decision: a.decision === 'approved' ? 'APPROVED' : 'REJECTED',
      reason: a.reason,
      approver: { id: a.approver_id, email: a.approver_email, name: a.approver_name },
      createdAt: a.created_at,
    })),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function listChangeRequests(db, { filter = {}, sort = null, page = {} } = {}) {
  const conditions = ['1=1'];
  const params = [];

  if (filter.search) {
    const term = `%${filter.search.trim()}%`;
    conditions.push('(cr.title LIKE ? OR cr.description LIKE ?)');
    params.push(term, term);
  }
  if (filter.status) {
    conditions.push('cr.status = ?');
    params.push(filter.status);
  }
  if (filter.changeType) {
    conditions.push('cr.change_type = ?');
    params.push(filter.changeType);
  }
  if (filter.requestorId) {
    conditions.push('cr.requestor_id = ?');
    params.push(filter.requestorId);
  }
  if (filter.plannedStartFrom) {
    conditions.push('cr.planned_start >= ?');
    params.push(filter.plannedStartFrom);
  }
  if (filter.plannedStartTo) {
    conditions.push('cr.planned_start <= ?');
    params.push(filter.plannedStartTo);
  }

  const where = conditions.join(' AND ');
  const pageNum = Math.max(1, page.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, page.pageSize ?? 20));
  const offset = (pageNum - 1) * pageSize;

  let orderBy = 'cr.created_at DESC';
  if (sort?.field === 'PLANNED_START') {
    orderBy = `cr.planned_start ${sort.direction === 'ASC' ? 'ASC' : 'DESC'}`;
  } else if (sort?.field === 'TITLE') {
    orderBy = `cr.title ${sort.direction === 'ASC' ? 'ASC' : 'DESC'}`;
  }

  const total = db.prepare(
    `SELECT COUNT(*) AS c FROM change_request cr WHERE ${where}`,
  ).get(...params)?.c ?? 0;

  const rows = db.prepare(`
    SELECT ${CHANGE_COLUMNS} FROM change_request cr
    WHERE ${where}
    ORDER BY ${orderBy}
    LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset);

  return {
    items: rows.map((r) => mapChangeGraphql(db, r)),
    totalCount: total,
    page: pageNum,
    pageSize,
  };
}

export function getChangeRequest(db, id, actorId = null) {
  const row = loadChangeRow(db, id, actorId);
  return mapChangeGraphql(db, row);
}

export function createChangeRequest(db, actor, input) {
  assertCanMutateWorkflow(actor);
  validateRequiredFields(input);
  assertChangeType(input.changeType);

  if (input.templateId) {
    const t = getChangeTemplate(db, input.templateId);
    if (!t?.isActive) throw new ValidationError('Invalid template');
  }

  const id = randomUUID();
  let publicNumber;

  db.exec('BEGIN IMMEDIATE');
  try {
    publicNumber = reserveNextChangePublicNumber(db);
    db.prepare(`
      INSERT INTO change_request (
        id, public_number, title, description, change_type, reason,
        risk_assessment, rollback_plan, planned_start, planned_end,
        status, requestor_id, template_id
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft', ?, ?)
    `).run(
      id,
      publicNumber,
      input.title.trim(),
      input.description.trim(),
      input.changeType,
      input.reason.trim(),
      input.riskAssessment ?? null,
      input.rollbackPlan ?? null,
      input.plannedStart,
      input.plannedEnd,
      actor.id,
      input.templateId ?? null,
    );
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }

  audit(db, {
    entityType: 'ChangeRequest',
    entityId: id,
    action: 'change_created',
    actorId: actor.id,
    previousValues: {},
    newValues: { publicNumber, changeType: input.changeType, title: input.title.trim() },
  });

  return getChangeRequest(db, id, actor.id);
}

export function updateChangeRequest(db, actor, id, input) {
  assertCanMutateWorkflow(actor);
  const row = loadChangeRow(db, id, actor.id);
  if (!row) throw new NotFoundError('Change request not found');
  assertCanEditChange(row, actor);

  const title = input.title !== undefined ? input.title.trim() : row.title;
  const description = input.description !== undefined ? input.description.trim() : row.description;
  const reason = input.reason !== undefined ? input.reason.trim() : row.reason;
  if (!title || !description || !reason) {
    throw new ValidationError('title, description, and reason cannot be empty');
  }

  db.prepare(`
    UPDATE change_request
    SET title = ?, description = ?, reason = ?,
        risk_assessment = ?, rollback_plan = ?,
        planned_start = ?, planned_end = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(
    title,
    description,
    reason,
    input.riskAssessment !== undefined ? input.riskAssessment : row.risk_assessment,
    input.rollbackPlan !== undefined ? input.rollbackPlan : row.rollback_plan,
    input.plannedStart ?? row.planned_start,
    input.plannedEnd ?? row.planned_end,
    id,
  );

  audit(db, {
    entityType: 'ChangeRequest',
    entityId: id,
    action: 'change_updated',
    actorId: actor.id,
    previousValues: { title: row.title },
    newValues: { title },
  });

  return getChangeRequest(db, id, actor.id);
}

export function submitChangeRequest(db, actor, id) {
  assertCanMutateWorkflow(actor);
  const row = loadChangeRow(db, id, actor.id);
  if (!row) throw new NotFoundError('Change request not found');
  if (row.status !== 'Draft') {
    throw new ValidationError('Only draft changes can be submitted');
  }
  if (row.requestor_id !== actor.id && actor.role !== 'admin') {
    throw new ForbiddenError('Only the requestor may submit this change');
  }

  const targetStatus = submitTargetStatus(row.change_type);
  assertTransition(row.status, targetStatus);

  db.prepare(`
    UPDATE change_request
    SET status = ?, submitted_at = datetime('now'),
        status_changed_at = datetime('now'), status_changed_by = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(targetStatus, actor.id, id);

  const updated = loadChangeRow(db, id, actor.id);

  audit(db, {
    entityType: 'ChangeRequest',
    entityId: id,
    action: 'change_submitted',
    actorId: actor.id,
    previousValues: { status: 'Draft' },
    newValues: { status: targetStatus },
  });

  if (targetStatus === 'Approved') {
    dispatch(Events.CHANGE_APPROVED, {
      changeId: id,
      publicNumber: row.public_number,
      requestorId: row.requestor_id,
    });
  } else {
    notifyApproversOnSubmit(db, updated);
  }

  return mapChangeGraphql(db, updated);
}

export function beginImplementation(db, actor, id) {
  assertCanMutateWorkflow(actor);
  const row = loadChangeRow(db, id, actor.id);
  if (!row) throw new NotFoundError('Change request not found');
  assertTransition(row.status, 'In Implementation');

  db.prepare(`
    UPDATE change_request
    SET status = 'In Implementation', status_changed_at = datetime('now'),
        status_changed_by = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(actor.id, id);

  audit(db, {
    entityType: 'ChangeRequest',
    entityId: id,
    action: 'change_implementation_started',
    actorId: actor.id,
    previousValues: { status: row.status },
    newValues: { status: 'In Implementation' },
  });

  return getChangeRequest(db, id, actor.id);
}

export function closeChangeRequest(db, actor, id, outcomeNotes) {
  assertAdminClose(actor);
  const notes = (outcomeNotes ?? '').trim();
  if (!notes) throw new ValidationError('outcomeNotes is required');

  const row = loadChangeRow(db, id, actor.id);
  if (!row) throw new NotFoundError('Change request not found');
  assertTransition(row.status, 'Closed');

  db.prepare(`
    UPDATE change_request
    SET status = 'Closed', outcome_notes = ?,
        status_changed_at = datetime('now'), status_changed_by = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(notes, actor.id, id);

  audit(db, {
    entityType: 'ChangeRequest',
    entityId: id,
    action: 'change_closed',
    actorId: actor.id,
    previousValues: { status: row.status },
    newValues: { status: 'Closed', outcomeNotes: notes },
  });

  return getChangeRequest(db, id, actor.id);
}

export function linkAssetToChangeRecord(db, actor, changeId, assetId) {
  assertCanMutateWorkflow(actor);
  const row = loadChangeRow(db, changeId, actor.id);
  if (!row) throw new NotFoundError('Change request not found');
  assertCanEditChange(row, actor);

  const asset = db.prepare('SELECT * FROM asset WHERE id = ?').get(assetId);
  if (!asset) throw new NotFoundError('Asset not found');
  if (asset.lifecycle_status === 'Retired' || asset.lifecycle_status === 'Disposed') {
    throw new ValidationError('Retired or disposed assets cannot be linked');
  }

  const linkId = randomUUID();
  try {
    db.prepare(`
      INSERT INTO change_request_asset (id, change_request_id, asset_id, linked_by_user_id)
      VALUES (?, ?, ?, ?)
    `).run(linkId, changeId, assetId, actor.id);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      throw new ValidationError('Asset is already linked');
    }
    throw e;
  }

  audit(db, {
    entityType: 'ChangeRequest',
    entityId: changeId,
    action: 'change_asset_linked',
    actorId: actor.id,
    previousValues: {},
    newValues: { assetId, assetNumber: asset.asset_number },
  });

  return getChangeRequest(db, changeId, actor.id);
}

export function unlinkAssetFromChangeRecord(db, actor, changeId, assetId) {
  assertCanMutateWorkflow(actor);
  const row = loadChangeRow(db, changeId, actor.id);
  if (!row) throw new NotFoundError('Change request not found');
  assertCanEditChange(row, actor);

  const info = db.prepare(
    'DELETE FROM change_request_asset WHERE change_request_id = ? AND asset_id = ?',
  ).run(changeId, assetId);
  if (!info.changes) throw new NotFoundError('Asset link not found');

  audit(db, {
    entityType: 'ChangeRequest',
    entityId: changeId,
    action: 'change_asset_unlinked',
    actorId: actor.id,
    previousValues: { assetId },
    newValues: {},
  });

  return getChangeRequest(db, changeId, actor.id);
}
