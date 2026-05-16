export function listWatcherUserIds(db, entityType, entityId) {
  return db.prepare(
    `SELECT user_id FROM watcher_subscription
     WHERE entity_type = ? AND entity_id = ?`,
  ).all(entityType, entityId).map((r) => r.user_id);
}
