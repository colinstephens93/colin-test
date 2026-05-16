import { ForbiddenError, ValidationError } from '../../errors/index.js';
import { isProblemReadOnlyStatus } from '../../constants/problemStatuses.js';

const TRANSITIONS = {
  Open: ['Under Investigation'],
  'Under Investigation': ['Known Error', 'Resolved'],
  'Known Error': ['Resolved'],
  Resolved: ['Closed', 'Open'],
  Closed: ['Open'],
};

export function assertCanMutateProblem(actor) {
  if (actor.role === 'read_only' || actor.role === 'user') {
    throw new ForbiddenError('Insufficient permissions for problem management');
  }
  if (actor.role !== 'agent' && actor.role !== 'admin') {
    throw new ForbiddenError('Agent or administrator access required');
  }
}

export function assertCanEditProblem(row) {
  if (isProblemReadOnlyStatus(row.status)) {
    throw new ForbiddenError('Problem record is read-only in Resolved or Closed status');
  }
}

export function assertTransition(fromStatus, toStatus) {
  const allowed = TRANSITIONS[fromStatus] ?? [];
  if (!allowed.includes(toStatus)) {
    throw new ValidationError(`Cannot transition from ${fromStatus} to ${toStatus}`);
  }
}

export function assertTransitionFields(toStatus, { rootCause, resolutionDescription }) {
  if (toStatus === 'Known Error') {
    const rc = (rootCause ?? '').trim();
    if (!rc) {
      throw new ValidationError('rootCause is required to move to Known Error');
    }
  }
  if (toStatus === 'Resolved') {
    const rd = (resolutionDescription ?? '').trim();
    if (!rd) {
      throw new ValidationError('resolutionDescription is required to move to Resolved');
    }
  }
}
