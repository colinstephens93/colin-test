import { getWriteDb } from '../../db/pool.js';
import { buildNotificationContent } from './notificationSummaryBuilder.js';
import { createNotification } from './notificationRecordService.js';
import { deliverEmail } from './emailService.js';
import { resolveRecipients } from './recipientResolver.js';

/**
 * Dispatch a notification event: persist in-app rows and send/queue email.
 * Fire-and-forget — never throws.
 *
 * @param {string} eventType
 * @param {object} payload
 */
export function dispatchNotification(eventType, payload = {}) {
  try {
    const db = getWriteDb();
    const recipients = resolveRecipients(db, eventType, payload);
    if (recipients.length === 0) return;

    const content = buildNotificationContent(eventType, payload);

    for (const userId of recipients) {
      const row = createNotification(db, {
        userId,
        eventType,
        summary: content.summary,
        entityId: content.entityId,
        entityType: content.entityType,
        recordLink: content.recordLink,
      });

      void deliverEmail(db, {
        userId,
        eventType,
        templateVars: { ...content.templateVars, summary: content.summary },
        notificationId: row.id,
      });
    }
  } catch (err) {
    console.error('[NotificationDispatcher] dispatch failed:', err?.message ?? err);
  }
}
