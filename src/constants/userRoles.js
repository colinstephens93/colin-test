export const USER_ROLES = Object.freeze(['admin', 'agent', 'user', 'read_only']);
export const USER_STATUSES = Object.freeze(['active', 'deactivated']);
export const SSO_MODES = Object.freeze(['disabled', 'alongside_password', 'sole_method']);

const ROLE_TO_GRAPHQL = {
  admin: 'ADMIN',
  agent: 'AGENT',
  user: 'USER',
  read_only: 'READ_ONLY',
};

const GRAPHQL_TO_ROLE = Object.fromEntries(
  Object.entries(ROLE_TO_GRAPHQL).map(([k, v]) => [v, k]),
);

const STATUS_TO_GRAPHQL = {
  active: 'ACTIVE',
  deactivated: 'DEACTIVATED',
};

const GRAPHQL_TO_STATUS = Object.fromEntries(
  Object.entries(STATUS_TO_GRAPHQL).map(([k, v]) => [v, k]),
);

const SSO_TO_GRAPHQL = {
  disabled: 'DISABLED',
  alongside_password: 'ALONGSIDE_PASSWORD',
  sole_method: 'SOLE_METHOD',
};

const GRAPHQL_TO_SSO = Object.fromEntries(
  Object.entries(SSO_TO_GRAPHQL).map(([k, v]) => [v, k]),
);

export function roleToGraphql(role) {
  return ROLE_TO_GRAPHQL[role] ?? role;
}

export function roleFromGraphql(gql) {
  const role = GRAPHQL_TO_ROLE[gql];
  if (!role) throw new Error(`Invalid UserRole: ${gql}`);
  return role;
}

export function statusToGraphql(status) {
  return STATUS_TO_GRAPHQL[status] ?? status;
}

export function statusFromGraphql(gql) {
  const status = GRAPHQL_TO_STATUS[gql];
  if (!status) throw new Error(`Invalid UserStatus: ${gql}`);
  return status;
}

export function ssoModeToGraphql(mode) {
  return SSO_TO_GRAPHQL[mode] ?? mode;
}

export function ssoModeFromGraphql(gql) {
  const mode = GRAPHQL_TO_SSO[gql];
  if (!mode) throw new Error(`Invalid SsoMode: ${gql}`);
  return mode;
}

import { ValidationError } from '../errors/index.js';

export function assertValidRole(role) {
  if (!USER_ROLES.includes(role)) {
    throw new ValidationError(`Invalid role: ${role}`);
  }
}
