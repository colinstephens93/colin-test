import { gql } from '@apollo/client';

const USER_FIELDS = `
  id
  email
  name
  role
  status
  timezone
  lockedAt
  forceResetAt
  failedLoginCount
  hasPassword
  createdAt
  updatedAt
`;

export const USERS = gql`
  query Users($filter: UserFilterInput, $sort: UserSortInput, $page: PaginationInput) {
    users(filter: $filter, sort: $sort, page: $page) {
      totalCount
      page
      pageSize
      items {
        ${USER_FIELDS}
      }
    }
  }
`;

export const USER = gql`
  query User($id: ID!) {
    user(id: $id) {
      ${USER_FIELDS}
    }
  }
`;

export const SYSTEM_CONFIG = gql`
  query SystemConfig {
    systemConfig {
      lockoutThreshold
      ssoMode
      cognitoUserPoolId
      cognitoClientId
      cognitoDomain
      updatedAt
    }
  }
`;

export const CREATE_USER = gql`
  mutation CreateUser($input: CreateUserInput!) {
    createUser(input: $input) {
      ${USER_FIELDS}
    }
  }
`;

export const UPDATE_USER = gql`
  mutation UpdateUser($id: ID!, $input: UpdateUserInput!) {
    updateUser(id: $id, input: $input) {
      ${USER_FIELDS}
    }
  }
`;

export const DEACTIVATE_USER = gql`
  mutation DeactivateUser($id: ID!) {
    deactivateUser(id: $id) {
      ${USER_FIELDS}
    }
  }
`;

export const REACTIVATE_USER = gql`
  mutation ReactivateUser($id: ID!) {
    reactivateUser(id: $id) {
      ${USER_FIELDS}
    }
  }
`;

export const FORCE_PASSWORD_RESET = gql`
  mutation ForcePasswordReset($id: ID!) {
    forcePasswordReset(id: $id) {
      ${USER_FIELDS}
    }
  }
`;

export const UNLOCK_USER = gql`
  mutation UnlockUser($id: ID!) {
    unlockUser(id: $id) {
      ${USER_FIELDS}
    }
  }
`;

export const UPDATE_MY_PROFILE = gql`
  mutation UpdateMyProfile($input: UpdateMyProfileInput!) {
    updateMyProfile(input: $input) {
      ${USER_FIELDS}
    }
  }
`;

export const UPDATE_SYSTEM_CONFIG = gql`
  mutation UpdateSystemConfig($input: UpdateSystemConfigInput!) {
    updateSystemConfig(input: $input) {
      lockoutThreshold
      ssoMode
      cognitoUserPoolId
      cognitoClientId
      cognitoDomain
      updatedAt
    }
  }
`;
