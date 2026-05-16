import { getReadDb } from '../db/pool.js';
import { ForbiddenError } from '../errors/index.js';
import {
  agentPerformanceReport,
  dashboardMetrics,
  kbUsageReport,
  qualityReport,
  slaPerformanceReport,
  ticketVolumeReport,
} from '../services/reporting/metricsAggregationService.js';
function requireAuth(user) {
  if (!user) throw new ForbiddenError('Authentication required');
}

function requireAdminAgentOrReadOnly(user) {
  requireAuth(user);
  if (!['admin', 'agent', 'read_only'].includes(user.role)) {
    throw new ForbiddenError('Insufficient permissions');
  }
}

function requireAdminOrAgent(user) {
  requireAuth(user);
  if (!['admin', 'agent'].includes(user.role)) {
    throw new ForbiddenError('Insufficient permissions');
  }
}

function requireAdmin(user) {
  requireAuth(user);
  if (user.role !== 'admin') {
    throw new ForbiddenError('Insufficient permissions');
  }
}

export const reportingResolvers = {
  Query: {
    dashboard(_p, { period }, { user }) {
      requireAdminAgentOrReadOnly(user);
      const db = getReadDb();
      return dashboardMetrics(db, period);
    },
    ticketVolumeReport(_p, { filters }, { user }) {
      requireAdminAgentOrReadOnly(user);
      const db = getReadDb();
      return ticketVolumeReport(db, filters ?? {});
    },
    slaPerformanceReport(_p, { filters }, { user }) {
      requireAdminAgentOrReadOnly(user);
      const db = getReadDb();
      return slaPerformanceReport(db, filters ?? {});
    },
    agentPerformanceReport(_p, { filters }, { user }) {
      requireAdminOrAgent(user);
      const input = { ...(filters ?? {}) };
      if (user.role === 'agent') {
        if (input.agentId && input.agentId !== user.sub) {
          throw new ForbiddenError('Agents may only view their own performance');
        }
        input.agentId = user.sub;
      }
      const db = getReadDb();
      return agentPerformanceReport(db, input);
    },
    qualityReport(_p, { filters }, { user }) {
      requireAdminAgentOrReadOnly(user);
      const db = getReadDb();
      return qualityReport(db, filters ?? {});
    },
    kbUsageReport(_p, { filters }, { user }) {
      requireAdmin(user);
      const db = getReadDb();
      return kbUsageReport(db, filters ?? {});
    },
  },
};
