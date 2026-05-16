import { getReadDb, getWriteDb } from '../db/pool.js';
import { ForbiddenError } from '../errors/index.js';
import { assignAsset, unassignAsset } from '../services/asset/assetAssignmentService.js';
import {
  createAssetCategory,
  deleteAssetCategory,
  listAssetCategories,
  updateAssetCategory,
} from '../services/asset/assetCategoryService.js';
import {
  createDepartment,
  listDepartments,
  updateDepartment,
} from '../services/asset/departmentService.js';
import {
  linkAssetToTicket,
  unlinkAssetFromTicket,
} from '../services/asset/assetLinkService.js';
import { mapAssetFilterInput } from '../services/asset/assetSearchService.js';
import {
  createAsset,
  deleteAsset,
  getAssetRecord,
  listAssets,
  updateAsset,
} from '../services/asset/assetRecordService.js';
function requireAuth(user) {
  if (!user) throw new ForbiddenError('Authentication required');
}

function requireAdmin(user) {
  requireAuth(user);
  if (user.role !== 'admin') {
    throw new ForbiddenError('Insufficient permissions');
  }
}

function requireAgentAdminOrReadOnly(user) {
  requireAuth(user);
  if (!['agent', 'admin', 'read_only'].includes(user.role)) {
    throw new ForbiddenError('Insufficient permissions');
  }
}

function requireAgentOrAdmin(user) {
  requireAuth(user);
  if (!['agent', 'admin'].includes(user.role)) {
    throw new ForbiddenError('Insufficient permissions');
  }
}

function actorFromUser(user) {
  return { id: user.sub, role: user.role };
}

export const assetResolvers = {
  Query: {
    assets(_p, { filter, sort, page }, { user }) {
      requireAgentAdminOrReadOnly(user);
      const db = getReadDb();
      const mapped = mapAssetFilterInput(filter);
      if (user.role !== 'admin') {
        mapped.includeDeleted = false;
      }
      return listAssets(db, {
        search: filter?.search,
        filter: mapped,
        sort: sort ?? null,
        page: page ?? {},
      });
    },

    asset(_p, { id }, { user }) {
      requireAgentAdminOrReadOnly(user);
      const db = getReadDb();
      return getAssetRecord(db, id, { allowDeleted: user.role === 'admin' });
    },

    assetCategories(_p, _args, { user }) {
      requireAgentAdminOrReadOnly(user);
      return listAssetCategories(getReadDb());
    },

    departments(_p, _args, { user }) {
      requireAgentAdminOrReadOnly(user);
      return listDepartments(getReadDb());
    },
  },

  Mutation: {
    createAsset(_p, { input }, { user }) {
      requireAdmin(user);
      return createAsset(getWriteDb(), user.sub, input);
    },

    updateAsset(_p, { id, input }, { user }) {
      requireAdmin(user);
      return updateAsset(getWriteDb(), user.sub, id, input);
    },

    deleteAsset(_p, { id }, { user }) {
      requireAdmin(user);
      const asset = deleteAsset(getWriteDb(), user.sub, id);
      return { asset, duplicateWarning: null };
    },

    assignAsset(_p, { assetId, userId, departmentId }, { user }) {
      requireAdmin(user);
      const asset = assignAsset(getWriteDb(), user.sub, assetId, { userId, departmentId });
      return { asset, duplicateWarning: null };
    },

    unassignAsset(_p, { assetId }, { user }) {
      requireAdmin(user);
      const asset = unassignAsset(getWriteDb(), user.sub, assetId);
      return { asset, duplicateWarning: null };
    },

    linkAssetToTicket(_p, { assetId, ticketId }, { user }) {
      requireAgentOrAdmin(user);
      linkAssetToTicket(getWriteDb(), actorFromUser(user), ticketId, assetId);
      return getAssetRecord(getWriteDb(), assetId);
    },

    unlinkAssetFromTicket(_p, { assetId, ticketId }, { user }) {
      requireAgentOrAdmin(user);
      unlinkAssetFromTicket(getWriteDb(), actorFromUser(user), ticketId, assetId);
      return true;
    },

    createAssetCategory(_p, { name }, { user }) {
      requireAdmin(user);
      return createAssetCategory(getWriteDb(), user.sub, name);
    },

    updateAssetCategory(_p, { id, name }, { user }) {
      requireAdmin(user);
      return updateAssetCategory(getWriteDb(), user.sub, id, name);
    },

    deleteAssetCategory(_p, { id }, { user }) {
      requireAdmin(user);
      return deleteAssetCategory(getWriteDb(), user.sub, id);
    },

    createDepartment(_p, { name }, { user }) {
      requireAdmin(user);
      return createDepartment(getWriteDb(), user.sub, name);
    },

    updateDepartment(_p, { id, name }, { user }) {
      requireAdmin(user);
      return updateDepartment(getWriteDb(), user.sub, id, name);
    },
  },

  AssetMutationPayload: {
    asset(parent) {
      return parent.asset;
    },
    duplicateWarning(parent) {
      return parent.duplicateWarning;
    },
  },
};
