import { getReadDb, getWriteDb } from '../db/pool.js';
import { ForbiddenError } from '../errors/index.js';
import {
  createRoutingRule,
  deleteRoutingRule,
  listRoutingRules,
  setRoutingRuleEnabled,
  updateRoutingRule,
} from '../services/routing/routingRuleService.js';

function requireAdmin(user) {
  if (!user) throw new ForbiddenError('Authentication required');
  if (user.role !== 'admin') {
    throw new ForbiddenError('Only administrators may manage routing rules');
  }
}

export const routingResolvers = {
  Query: {
    routingRules(_p, _args, { user }) {
      requireAdmin(user);
      return listRoutingRules(getReadDb());
    },
  },

  Mutation: {
    createRoutingRule(_p, { input }, { user }) {
      requireAdmin(user);
      return createRoutingRule(getWriteDb(), user.sub, input);
    },

    updateRoutingRule(_p, { id, input }, { user }) {
      requireAdmin(user);
      return updateRoutingRule(getWriteDb(), user.sub, id, input);
    },

    deleteRoutingRule(_p, { id }, { user }) {
      requireAdmin(user);
      return deleteRoutingRule(getWriteDb(), user.sub, id);
    },

    enableRoutingRule(_p, { id }, { user }) {
      requireAdmin(user);
      return setRoutingRuleEnabled(getWriteDb(), user.sub, id, true);
    },

    disableRoutingRule(_p, { id }, { user }) {
      requireAdmin(user);
      return setRoutingRuleEnabled(getWriteDb(), user.sub, id, false);
    },
  },
};
