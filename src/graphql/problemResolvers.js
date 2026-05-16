import { getReadDb, getWriteDb } from '../db/pool.js';
import { ForbiddenError } from '../errors/index.js';
import { problemStatusFromGraphql } from '../constants/problemStatuses.js';
import {
  assignProblemOwner,
  createProblemRecord,
  getProblemRecord,
  linkTicketToProblem,
  listProblemRecords,
  reopenProblem,
  transitionProblemStatus,
  unlinkTicketFromProblem,
  updateProblemRecord,
} from '../services/problem/problemRecordService.js';
import { mapProblemFilterInput } from '../services/problem/problemSearchService.js';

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

export const problemResolvers = {
  Query: {
    problemRecord(_p, { id }, { user }) {
      requireAgentAdminOrReadOnly(user);
      return getProblemRecord(getReadDb(), id);
    },

    problemRecords(_p, { filter, search, page }, { user }) {
      requireAgentAdminOrReadOnly(user);
      return listProblemRecords(getReadDb(), {
        search: search ?? undefined,
        filter: mapProblemFilterInput(filter),
        page: page ?? {},
      });
    },
  },

  Mutation: {
    createProblemRecord(_p, { input }, { user }) {
      requireAuth(user);
      return createProblemRecord(getWriteDb(), actorFromUser(user), {
        title: input.title,
        description: input.description,
        categoryId: input.categoryId,
      });
    },

    updateProblemRecord(_p, { id, input }, { user }) {
      requireAuth(user);
      return updateProblemRecord(getWriteDb(), actorFromUser(user), id, {
        title: input.title ?? undefined,
        description: input.description ?? undefined,
        workaround: input.workaround ?? undefined,
        rootCause: input.rootCause ?? undefined,
      });
    },

    transitionProblemStatus(_p, { id, status, rootCause, resolutionDescription }, { user }) {
      requireAuth(user);
      return transitionProblemStatus(
        getWriteDb(),
        actorFromUser(user),
        id,
        problemStatusFromGraphql(status),
        {
          rootCause: rootCause ?? undefined,
          resolutionDescription: resolutionDescription ?? undefined,
        },
      );
    },

    reopenProblem(_p, { id }, { user }) {
      requireAuth(user);
      return reopenProblem(getWriteDb(), actorFromUser(user), id);
    },

    assignProblemOwner(_p, { id, agentId }, { user }) {
      requireAuth(user);
      if (user.role !== 'admin') {
        throw new ForbiddenError('Administrator access required');
      }
      return assignProblemOwner(getWriteDb(), user.sub, id, agentId);
    },

    linkTicketToProblem(_p, { problemId, ticketId }, { user }) {
      requireAuth(user);
      return linkTicketToProblem(getWriteDb(), actorFromUser(user), problemId, ticketId);
    },

    unlinkTicketFromProblem(_p, { problemId, ticketId }, { user }) {
      requireAuth(user);
      return unlinkTicketFromProblem(getWriteDb(), actorFromUser(user), problemId, ticketId);
    },
  },
};
