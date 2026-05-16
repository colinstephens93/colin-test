import { randomUUID } from 'crypto';
import { audit } from '../auditContext.js';
import { dispatch, Events } from '../notificationDispatcher.js';
import { ForbiddenError, ValidationError } from '../../errors/index.js';
import {
  getApprovalThreshold,
  isUserApproverForType,
  listApproverUserIds,
} from './changeApproverConfigService.js';
import { assertTransition } from './changeStatusService.js';

function loadChange(db, id) {
  return db.prepare('SELECT * FROM change_request WHERE id = ?').get(id);
}

function countApprovals(db, changeId) {
  return db.prepare(`
    SELECT COUNT(*) AS c FROM change_approval
    WHERE change_request_id = ? AND decision = 'approved'
  `).get(changeId)?.c ?? 0;
}

function setChangeStatus(db, changeId, status, actorId) {
  db.prepare(`
    UPDATE change_request
    SET status = ?, status_changed_at = datetime('now'), status_changed_by = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(status, actorId, changeId);
}

export function assertIsApprover(db, changeRow, actorId) {
  if (!isUserApproverForType(db, actorId, changeRow.change_type)) {
    throw new ForbiddenError('You are not a designated approver for this change type');
  }
}

export function approveChangeRequest(db, changeId, actorId) {
  const change = loadChange(db, changeId);
  if (!change) throw new ValidationError('Change request not found');
  if (change.status !== 'Under Review') {
    throw new ValidationError('Change is not under review');
  }
  assertIsApprover(db, change, actorId);

  const existing = db.prepare(`
    SELECT 1 FROM change_approval
    WHERE change_request_id = ? AND approver_id = ? AND decision = 'approved'
  `).get(changeId, actorId);
  if (existing) {
    throw new ValidationError('You have already approved this change');
  }

  const approvalId = randomUUID();
  db.prepare(`
    INSERT INTO change_approval (id, change_request_id, approver_id, decision)
    VALUES (?, ?, ?, 'approved')
  `).run(approvalId, changeId, actorId);

  audit(db, {
    entityType: 'ChangeRequest',
    entityId: changeId,
    action: 'change_approved',
    actorId,
    previousValues: { status: change.status },
    newValues: { approverId: actorId },
  });

  const approvedCount = countApprovals(db, changeId);
  const threshold = change.change_type === 'emergency'
    ? 1
    : getApprovalThreshold(db, 'normal');

  if (approvedCount >= threshold) {
    assertTransition(change.status, 'Approved');
    setChangeStatus(db, changeId, 'Approved', actorId);
    dispatch(Events.CHANGE_APPROVED, {
      changeId,
      publicNumber: change.public_number,
      requestorId: change.requestor_id,
    });
    audit(db, {
      entityType: 'ChangeRequest',
      entityId: changeId,
      action: 'change_status_changed',
      actorId,
      previousValues: { status: 'Under Review' },
      newValues: { status: 'Approved' },
    });
  }

  return loadChange(db, changeId);
}

export function rejectChangeRequest(db, changeId, actorId, reason) {
  const trimmed = (reason ?? '').trim();
  if (!trimmed) {
    throw new ValidationError('Rejection reason is required');
  }

  const change = loadChange(db, changeId);
  if (!change) throw new ValidationError('Change request not found');
  if (change.status !== 'Under Review') {
    throw new ValidationError('Change is not under review');
  }
  assertIsApprover(db, change, actorId);

  const approvalId = randomUUID();
  db.prepare(`
    INSERT INTO change_approval (id, change_request_id, approver_id, decision, reason)
    VALUES (?, ?, ?, 'rejected', ?)
  `).run(approvalId, changeId, actorId, trimmed);

  assertTransition(change.status, 'Rejected');
  setChangeStatus(db, changeId, 'Rejected', actorId);

  audit(db, {
    entityType: 'ChangeRequest',
    entityId: changeId,
    action: 'change_rejected',
    actorId,
    previousValues: { status: change.status },
    newValues: { status: 'Rejected', reason: trimmed },
  });

  dispatch(Events.CHANGE_REJECTED, {
    changeId,
    publicNumber: change.public_number,
    requestorId: change.requestor_id,
    reason: trimmed,
  });

  return loadChange(db, changeId);
}

export function notifyApproversOnSubmit(db, change) {
  if (change.change_type === 'standard') return;
  const approverIds = listApproverUserIds(db, change.change_type);
  dispatch(Events.CHANGE_SUBMITTED_FOR_REVIEW, {
    changeId: change.id,
    publicNumber: change.public_number,
    title: change.title,
    requestorId: change.requestor_id,
    changeType: change.change_type,
    approverIds,
  });
}
