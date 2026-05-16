import { getReadDb, getWriteDb } from '../db/pool.js';
import { ForbiddenError } from '../errors/index.js';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from '../services/notification/notificationRecordService.js';

function requireAuth(user) {
  if (!user) throw new ForbiddenError('Authentication required');
}

function mapFilter(filter) {
  if (!filter) return {};
  return {
    read: filter.read ?? undefined,
    eventType: filter.eventType ?? undefined,
    search: filter.search ?? undefined,
  };
}

export const notificationResolvers = {
  Query: {
    notifications(_p, { filter, page }, { user }) {
      requireAuth(user);
      const db = getReadDb();
      const p = page ?? {};
      return listNotifications(db, user.sub, {
        ...mapFilter(filter),
        page: p.page ?? 1,
        pageSize: p.pageSize ?? 25,
      });
    },
  },

  Mutation: {
    markNotificationRead(_p, { id }, { user }) {
      requireAuth(user);
      const db = getWriteDb();
      return markNotificationRead(db, user.sub, id);
    },

    markAllNotificationsRead(_p, _args, { user }) {
      requireAuth(user);
      const db = getWriteDb();
      return markAllNotificationsRead(db, user.sub);
    },
  },

  Notification: {
    userId(parent) {
      return parent.userId;
    },
    eventType(parent) {
      return parent.eventType;
    },
    isRead(parent) {
      return parent.isRead;
    },
    createdAt(parent) {
      return parent.createdAt;
    },
  },
};
