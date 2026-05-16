import { ValidationError } from '../errors/index.js';

export const PROBLEM_STATUSES = Object.freeze([
  'Open',
  'Under Investigation',
  'Known Error',
  'Resolved',
  'Closed',
]);

const STATUS_TO_GQL = {
  Open: 'OPEN',
  'Under Investigation': 'UNDER_INVESTIGATION',
  'Known Error': 'KNOWN_ERROR',
  Resolved: 'RESOLVED',
  Closed: 'CLOSED',
};

const GQL_TO_STATUS = Object.fromEntries(
  Object.entries(STATUS_TO_GQL).map(([k, v]) => [v, k]),
);

export function problemStatusToGraphql(status) {
  return STATUS_TO_GQL[status] ?? status;
}

export function problemStatusFromGraphql(gql) {
  const status = GQL_TO_STATUS[gql];
  if (!status) throw new ValidationError(`Invalid ProblemStatus: ${gql}`);
  return status;
}

export function assertProblemStatus(status) {
  if (!PROBLEM_STATUSES.includes(status)) {
    throw new ValidationError(`Invalid problem status: ${status}`);
  }
}

export function isProblemReadOnlyStatus(status) {
  return status === 'Resolved' || status === 'Closed';
}
