import { randomUUID } from 'crypto';
import { NotFoundError, ForbiddenError } from '../../errors/index.js';

const RETENTION_DAYS = 90;

export function createNotification(db, {
  userId,
  eventType,
  summary,
  entityId,
  entityType,
  recordLink,
}) {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO notification (
      id, user_id, event_type, summary, entity_id, entity_type, record_link, is_read, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, datetime('now'))`,
  ).run(id, userId, eventType, summary, entityId, entityType, recordLink);
  return getNotificationById(db, id);
}

export function getNotificationById(db, id) {
  const row = db.prepare('SELECT * FROM notification WHERE id = ?').get(id);
  if (!row) return null;
  return mapNotification(row);
}

function mapNotification(row) {
  return {
    id: row.id,
    userId: row.user_id,
    eventType: row.event_type,
    summary: row.summary,
    entityId: row.entity_id,
    entityType: row.entity_type,
    recordLink: row.record_link,
    isRead: row.is_read === 1,
    createdAt: row.created_at,
  };
}

export function listNotifications(db, userId, { read, eventType, search, page = 1, pageSize = 25 } = {}) {
  const clauses = ['user_id = ?'];
  const params = [userId];

  if (read === true) {
    clauses.push('is_read = 1');
  } else if (read === false) {
    clauses.push('is_read = 0');
  }

  if (eventType) {
    clauses.push('event_type = ?');
    params.push(eventType);
  }

  if (search?.trim()) {
    const q = `%${search.trim()}%`;
    clauses.push('(summary LIKE ? OR IFNULL(entity_id, \'\') LIKE ?)');
    params.push(q, q);
  }

  const where = clauses.join(' AND ');
  const totalCount = db.prepare(
    `SELECT COUNT(*) AS c FROM notification WHERE ${where}`,
  ).get(...params)?.c ?? 0;

  const safePage = Math.max(1, page);
  const safeSize = Math.min(100, Math.max(1, pageSize));
  const offset = (safePage - 1) * safeSize;

  const items = db.prepare(
    `SELECT * FROM notification WHERE ${where}
     ORDER BY created_at DESC
     LIMIT ? OFFSET ?`,
  ).all(...params, safeSize, offset).map(mapNotification);

  return {
    items,
    totalCount,
    page: safePage,
    pageSize: safeSize,
  };
}

export function markNotificationRead(db, userId, notificationId) {
  const row = db.prepare('SELECT * FROM notification WHERE id = ?').get(notificationId);
  if (!row) throw new NotFoundError('Notification not found');
  if (row.user_id !== userId) throw new ForbiddenError('Cannot access this notification');
  if (row.is_read === 0) {
    db.prepare('UPDATE notification SET is_read = 1 WHERE id = ?').run(notificationId);
  }
  return getNotificationById(db, notificationId);
}

export function markAllNotificationsRead(db, userId) {
  db.prepare(
    `UPDATE notification SET is_read = 1 WHERE user_id = ? AND is_read = 0`,
  ).run(userId);
  return true;
}

export function purgeExpiredNotifications(db) {
  db.prepare(
    `DELETE FROM notification
     WHERE created_at < datetime('now', '-' || ? || ' days')`,
  ).run(RETENTION_DAYS);
}
