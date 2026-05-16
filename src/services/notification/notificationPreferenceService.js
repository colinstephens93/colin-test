export function getEmailPreference(db, userId, eventType) {
  const row = db.prepare(
    `SELECT email_enabled, delivery_mode FROM notification_preference
     WHERE user_id = ? AND event_type = ?`,
  ).get(userId, eventType);

  return {
    emailEnabled: row ? row.email_enabled === 1 : true,
    deliveryMode: row?.delivery_mode ?? 'realtime',
  };
}
