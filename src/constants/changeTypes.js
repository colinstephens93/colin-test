import { ValidationError } from '../errors/index.js';

export const CHANGE_TYPES = Object.freeze(['standard', 'normal', 'emergency']);
export const CHANGE_STATUSES = Object.freeze([
  'Draft',
  'Submitted',
  'Under Review',
  'Approved',
  'Rejected',
  'In Implementation',
  'Closed',
]);

const TYPE_TO_GQL = {
  standard: 'STANDARD',
  normal: 'NORMAL',
  emergency: 'EMERGENCY',
};
const GQL_TO_TYPE = Object.fromEntries(
  Object.entries(TYPE_TO_GQL).map(([k, v]) => [v, k]),
);

const STATUS_TO_GQL = {
  Draft: 'DRAFT',
  Submitted: 'SUBMITTED',
  'Under Review': 'UNDER_REVIEW',
  Approved: 'APPROVED',
  Rejected: 'REJECTED',
  'In Implementation': 'IN_IMPLEMENTATION',
  Closed: 'CLOSED',
};
const GQL_TO_STATUS = Object.fromEntries(
  Object.entries(STATUS_TO_GQL).map(([k, v]) => [v, k]),
);

const ASSET_STATUS_TO_GQL = {
  'In Stock': 'IN_STOCK',
  'In Use': 'IN_USE',
  'Under Maintenance': 'IN_MAINTENANCE',
  Retired: 'RETIRED',
  Disposed: 'DISPOSED',
};

export function changeTypeToGraphql(t) {
  return TYPE_TO_GQL[t] ?? t;
}

export function changeTypeFromGraphql(gql) {
  const t = GQL_TO_TYPE[gql];
  if (!t) throw new ValidationError(`Invalid ChangeType: ${gql}`);
  return t;
}

export function changeStatusToGraphql(s) {
  return STATUS_TO_GQL[s] ?? s;
}

export function changeStatusFromGraphql(gql) {
  const s = GQL_TO_STATUS[gql];
  if (!s) throw new ValidationError(`Invalid ChangeStatus: ${gql}`);
  return s;
}

export function assetLifecycleToGraphql(s) {
  return ASSET_STATUS_TO_GQL[s] ?? s;
}

export function assertChangeType(t) {
  if (!CHANGE_TYPES.includes(t)) {
    throw new ValidationError(`Invalid change type: ${t}`);
  }
}

export function assertChangeStatus(s) {
  if (!CHANGE_STATUSES.includes(s)) {
    throw new ValidationError(`Invalid change status: ${s}`);
  }
}
