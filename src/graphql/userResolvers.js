import { getReadDb, getWriteDb } from '../db/pool.js';
import { ForbiddenError } from '../errors/index.js';
import { roleFromGraphql, statusFromGraphql, ssoModeFromGraphql } from '../constants/userRoles.js';
import {
  createUser,
  deactivateUser as deactivateUserAccount,
  getUserById,
  listUsers,
  reactivateUser as reactivateUserAccount,
  updateMyProfile,
  updateUser,
} from '../services/user/userService.js';
import {
  createPasswordResetToken,
  forcePasswordReset,
  redeemPasswordResetToken,
  unlockUser,
} from '../services/user/passwordService.js';
import {
  getSystemConfigGraphql,
  updateSystemConfig,
} from '../services/user/systemConfigService.js';

function requireAuth(user) {
  if (!user) throw new ForbiddenError('Authentication required');
}

function requireAdmin(user) {
  requireAuth(user);
  if (user.role !== 'admin') {
    throw new ForbiddenError(`Role '${user.role}' is not permitted to perform this action`);
  }
}

function mapFilter(filter) {
  if (!filter) return {};
  return {
    search: filter.search ?? undefined,
    role: filter.role ? roleFromGraphql(filter.role) : undefined,
    status: filter.status ? statusFromGraphql(filter.status) : undefined,
  };
}

function mapSort(sort) {
  if (!sort) return null;
  return { field: sort.field, direction: sort.direction };
}

export const userResolvers = {
  Query: {
    users(_parent, { filter, sort, page }, { user }) {
      requireAdmin(user);
      const db = getReadDb();
      return listUsers(db, {
        filter: mapFilter(filter),
        sort: mapSort(sort),
        page: page ?? {},
      });
    },

    user(_parent, { id }, { user }) {
      requireAuth(user);
      if (user.role !== 'admin' && user.sub !== id) {
        throw new ForbiddenError(`Role '${user.role}' is not permitted to perform this action`);
      }
      const db = getReadDb();
      return getUserById(db, id);
    },

    systemConfig(_parent, _args, { user }) {
      requireAdmin(user);
      const db = getReadDb();
      return getSystemConfigGraphql(db);
    },
  },

  Mutation: {
    async createUser(_parent, { input }, { user }) {
      requireAdmin(user);
      const db = getWriteDb();
      return createUser(db, user.sub, {
        name: input.name,
        email: input.email,
        role: roleFromGraphql(input.role),
        password: input.password ?? undefined,
      });
    },

    async updateUser(_parent, { id, input }, { user }) {
      requireAdmin(user);
      const db = getWriteDb();
      return updateUser(db, user.sub, id, {
        name: input.name ?? undefined,
        email: input.email ?? undefined,
        role: input.role ? roleFromGraphql(input.role) : undefined,
      }, user.sub);
    },

    deactivateUser(_parent, { id }, { user }) {
      requireAdmin(user);
      const db = getWriteDb();
      return deactivateUserAccount(db, user.sub, id, user.sub);
    },

    reactivateUser(_parent, { id }, { user }) {
      requireAdmin(user);
      const db = getWriteDb();
      return reactivateUserAccount(db, user.sub, id);
    },

    forcePasswordReset(_parent, { id }, { user }) {
      requireAdmin(user);
      const db = getWriteDb();
      forcePasswordReset(db, user.sub, id);
      return getUserById(db, id);
    },

    unlockUser(_parent, { id }, { user }) {
      requireAdmin(user);
      const db = getWriteDb();
      unlockUser(db, user.sub, id);
      return getUserById(db, id);
    },

    updateMyProfile(_parent, { input }, { user }) {
      requireAuth(user);
      const db = getWriteDb();
      return updateMyProfile(db, user.sub, {
        name: input.name ?? undefined,
        timezone: input.timezone ?? undefined,
      });
    },

    updateSystemConfig(_parent, { input }, { user }) {
      requireAdmin(user);
      const db = getWriteDb();
      return updateSystemConfig(db, user.sub, {
        lockoutThreshold: input.lockoutThreshold ?? undefined,
        ssoMode: input.ssoMode ? ssoModeFromGraphql(input.ssoMode) : undefined,
        cognitoUserPoolId: input.cognitoUserPoolId ?? undefined,
        cognitoClientId: input.cognitoClientId ?? undefined,
        cognitoDomain: input.cognitoDomain ?? undefined,
      });
    },

    async requestPasswordReset(_parent, { email }) {
      const db = getWriteDb();
      await createPasswordResetToken(db, email);
      return true;
    },

    async resetPassword(_parent, { token, newPassword }) {
      const db = getWriteDb();
      await redeemPasswordResetToken(db, token, newPassword);
      return true;
    },
  },
};
