import { getReadDb, getWriteDb } from '../db/pool.js';
import { ForbiddenError } from '../errors/index.js';
import {
  changeStatusFromGraphql,
  changeTypeFromGraphql,
} from '../constants/changeTypes.js';
import {
  approveChangeRequest,
  rejectChangeRequest,
} from '../services/change/changeApprovalService.js';
import {
  getChangeApproverConfig,
  setEmergencyApprovers,
  setNormalApprovers,
} from '../services/change/changeApproverConfigService.js';
import {
  beginImplementation,
  closeChangeRequest,
  createChangeRequest,
  getChangeRequest,
  linkAssetToChangeRecord,
  listChangeRequests,
  submitChangeRequest,
  unlinkAssetFromChangeRecord,
  updateChangeRequest,
} from '../services/change/changeRequestService.js';
import {
  createChangeTemplate,
  listChangeTemplates,
  templatePrefill,
  updateChangeTemplate,
} from '../services/change/changeTemplateService.js';

function requireAuth(user) {
  if (!user) throw new ForbiddenError('Authentication required');
}

function requireAgentAdminOrReadOnly(user) {
  requireAuth(user);
  if (!['agent', 'admin', 'read_only'].includes(user.role)) {
    throw new ForbiddenError('Insufficient permissions');
  }
}

function actorFromUser(user) {
  return { id: user.sub, role: user.role };
}

function mapFilter(filter) {
  if (!filter) return {};
  return {
    search: filter.search ?? undefined,
    status: filter.status ? changeStatusFromGraphql(filter.status) : undefined,
    changeType: filter.changeType ? changeTypeFromGraphql(filter.changeType) : undefined,
    requestorId: filter.requestorId ?? undefined,
    plannedStartFrom: filter.plannedStartFrom ?? undefined,
    plannedStartTo: filter.plannedStartTo ?? undefined,
  };
}

function mapSort(sort) {
  if (!sort) return null;
  return { field: sort.field, direction: sort.direction };
}

export const changeResolvers = {
  Query: {
    changeRequest(_p, { id }, { user }) {
      requireAgentAdminOrReadOnly(user);
      return getChangeRequest(getReadDb(), id, user.sub);
    },

    changeRequests(_p, { filter, sort, page }, { user }) {
      requireAgentAdminOrReadOnly(user);
      return listChangeRequests(getReadDb(), {
        filter: mapFilter(filter),
        sort: mapSort(sort),
        page: page ?? {},
      });
    },

    changeTemplates(_p, _args, { user }) {
      requireAuth(user);
      if (user.role === 'read_only' || user.role === 'user') {
        throw new ForbiddenError('Insufficient permissions');
      }
      return listChangeTemplates(getReadDb());
    },

    changeTemplatePrefill(_p, { templateId }, { user }) {
      requireAuth(user);
      if (user.role === 'read_only' || user.role === 'user') {
        throw new ForbiddenError('Insufficient permissions');
      }
      return templatePrefill(getReadDb(), templateId);
    },

    changeApproverConfig(_p, _args, { user }) {
      requireAuth(user);
      if (user.role !== 'admin') {
        throw new ForbiddenError('Administrator access required');
      }
      return getChangeApproverConfig(getReadDb());
    },
  },

  Mutation: {
    createChangeRequest(_p, { input }, { user }) {
      requireAuth(user);
      const db = getWriteDb();
      return createChangeRequest(db, actorFromUser(user), {
        title: input.title,
        description: input.description,
        changeType: changeTypeFromGraphql(input.changeType),
        reason: input.reason,
        riskAssessment: input.riskAssessment ?? null,
        rollbackPlan: input.rollbackPlan ?? null,
        plannedStart: input.plannedStart,
        plannedEnd: input.plannedEnd,
        templateId: input.templateId ?? null,
      });
    },

    updateChangeRequest(_p, { id, input }, { user }) {
      requireAuth(user);
      const db = getWriteDb();
      return updateChangeRequest(db, actorFromUser(user), id, {
        title: input.title ?? undefined,
        description: input.description ?? undefined,
        reason: input.reason ?? undefined,
        riskAssessment: input.riskAssessment ?? undefined,
        rollbackPlan: input.rollbackPlan ?? undefined,
        plannedStart: input.plannedStart ?? undefined,
        plannedEnd: input.plannedEnd ?? undefined,
      });
    },

    submitChangeRequest(_p, { id }, { user }) {
      requireAuth(user);
      return submitChangeRequest(getWriteDb(), actorFromUser(user), id);
    },

    approveChangeRequest(_p, { id }, { user }) {
      requireAuth(user);
      const db = getWriteDb();
      approveChangeRequest(db, id, user.sub);
      return getChangeRequest(db, id, user.sub);
    },

    rejectChangeRequest(_p, { id, reason }, { user }) {
      requireAuth(user);
      const db = getWriteDb();
      rejectChangeRequest(db, id, user.sub, reason);
      return getChangeRequest(db, id, user.sub);
    },

    beginImplementation(_p, { id }, { user }) {
      requireAuth(user);
      return beginImplementation(getWriteDb(), actorFromUser(user), id);
    },

    closeChangeRequest(_p, { id, outcomeNotes }, { user }) {
      requireAuth(user);
      return closeChangeRequest(getWriteDb(), actorFromUser(user), id, outcomeNotes);
    },

    linkAssetToChangeRecord(_p, { changeId, assetId }, { user }) {
      requireAuth(user);
      return linkAssetToChangeRecord(getWriteDb(), actorFromUser(user), changeId, assetId);
    },

    unlinkAssetFromChangeRecord(_p, { changeId, assetId }, { user }) {
      requireAuth(user);
      return unlinkAssetFromChangeRecord(getWriteDb(), actorFromUser(user), changeId, assetId);
    },

    createChangeTemplate(_p, { input }, { user }) {
      requireAuth(user);
      if (user.role !== 'admin') throw new ForbiddenError('Administrator access required');
      return createChangeTemplate(getWriteDb(), user.sub, input);
    },

    updateChangeTemplate(_p, { id, input }, { user }) {
      requireAuth(user);
      if (user.role !== 'admin') throw new ForbiddenError('Administrator access required');
      return updateChangeTemplate(getWriteDb(), user.sub, id, input);
    },

    setNormalChangeApprovers(_p, { userIds, approvalThreshold }, { user }) {
      requireAuth(user);
      if (user.role !== 'admin') throw new ForbiddenError('Administrator access required');
      return setNormalApprovers(getWriteDb(), user.sub, { userIds, approvalThreshold });
    },

    setEmergencyChangeApprovers(_p, { userIds }, { user }) {
      requireAuth(user);
      if (user.role !== 'admin') throw new ForbiddenError('Administrator access required');
      return setEmergencyApprovers(getWriteDb(), user.sub, { userIds });
    },
  },
};
