import { ForbiddenError, ValidationError } from '../../errors/index.js';

const EDITABLE_BY_REQUESTOR = new Set(['Draft']);

const POST_SUBMIT_EDIT_STATUSES = new Set([
  'Submitted',
  'Under Review',
  'Approved',
  'Rejected',
]);

export function assertCanEditChange(row, actor) {
  if (!row) throw new ValidationError('Change request not found');
  if (EDITABLE_BY_REQUESTOR.has(row.status)) {
    if (row.requestor_id === actor.id || actor.role === 'admin') return;
    throw new ForbiddenError('Only the requestor or an administrator may edit a draft change');
  }
  if (POST_SUBMIT_EDIT_STATUSES.has(row.status)) {
    if (actor.role === 'admin' || isDesignatedApprover(actor, row)) return;
    throw new ForbiddenError('Only designated approvers or administrators may edit this change');
  }
  throw new ForbiddenError('Change record cannot be edited in its current status');
}

/** @param {{ id: string, role: string }} actor */
function isDesignatedApprover(actor, row) {
  if (actor.role !== 'agent' && actor.role !== 'admin') return false;
  return Boolean(row._isApprover);
}

export function assertCanMutateWorkflow(actor) {
  if (actor.role === 'read_only' || actor.role === 'user') {
    throw new ForbiddenError('Insufficient permissions for change workflow actions');
  }
  if (actor.role !== 'agent' && actor.role !== 'admin') {
    throw new ForbiddenError('Agent or administrator access required');
  }
}

export function assertAdminClose(actor) {
  if (actor.role !== 'admin') {
    throw new ForbiddenError('Only administrators may close change records');
  }
}

export function assertTransition(fromStatus, toStatus) {
  const allowed = {
    Draft: ['Under Review', 'Approved', 'Submitted'],
    Submitted: ['Under Review', 'Approved'],
    'Under Review': ['Approved', 'Rejected'],
    Approved: ['In Implementation'],
    Rejected: [],
    'In Implementation': ['Closed'],
    Closed: [],
  };
  const next = allowed[fromStatus] ?? [];
  if (!next.includes(toStatus)) {
    throw new ValidationError(`Cannot transition from ${fromStatus} to ${toStatus}`);
  }
}

export function submitTargetStatus(changeType) {
  if (changeType === 'standard') return 'Approved';
  return 'Under Review';
}
