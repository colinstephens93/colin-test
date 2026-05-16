import { randomUUID } from 'crypto';
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import { ESCALATION_EVENTS } from '../../constants/notificationEvents.js';
import { getEmailPreference } from './notificationPreferenceService.js';
import { getTemplate, renderTemplate } from './notificationTemplateService.js';

let _sesClient;

function getSesClient() {
  if (!_sesClient) {
    _sesClient = new SESClient({
      region: process.env.SES_REGION ?? process.env.AWS_REGION ?? 'us-east-1',
    });
  }
  return _sesClient;
}

function shouldSkipSes() {
  return process.env.SES_DISABLED === '1' || process.env.NODE_ENV === 'test';
}

export function queueDigestEmail(db, userId, notificationId) {
  db.prepare(
    `INSERT INTO email_digest_queue (id, user_id, notification_id) VALUES (?, ?, ?)`,
  ).run(randomUUID(), userId, notificationId);
}

/**
 * Send or queue email for a notification. Never throws.
 */
export async function deliverEmail(db, { userId, eventType, templateVars, notificationId }) {
  try {
    const user = db.prepare('SELECT email FROM users WHERE id = ? AND status = \'active\'').get(userId);
    if (!user?.email) return;

    const isEscalation = ESCALATION_EVENTS.has(eventType);
    const pref = getEmailPreference(db, userId, eventType);

    if (!isEscalation && !pref.emailEnabled) return;

    const template = getTemplate(db, eventType);
    const { subject, body } = template
      ? renderTemplate(template, templateVars)
      : {
        subject: templateVars.summary ?? 'Notification',
        body: templateVars.recordLink ?? '',
      };

    if (!isEscalation && pref.deliveryMode === 'digest') {
      queueDigestEmail(db, userId, notificationId);
      return;
    }

    if (shouldSkipSes()) {
      console.info(`[notification-email] To ${user.email}: ${subject}`);
      return;
    }

    const from = process.env.SES_FROM_ADDRESS;
    if (!from) {
      console.warn('[notification-email] SES_FROM_ADDRESS not set; logging only');
      console.info(`[notification-email] To ${user.email}: ${subject}\n${body}`);
      return;
    }

    await getSesClient().send(new SendEmailCommand({
      Source: from,
      Destination: { ToAddresses: [user.email] },
      Message: {
        Subject: { Data: subject },
        Body: { Text: { Data: body } },
      },
    }));
  } catch (err) {
    console.error('[notification-email] delivery failed:', err?.message ?? err);
  }
}

export async function flushDigestEmails(db) {
  const users = db.prepare(
    `SELECT DISTINCT user_id FROM email_digest_queue`,
  ).all();

  for (const { user_id: userId } of users) {
    try {
      const user = db.prepare('SELECT email FROM users WHERE id = ?').get(userId);
      if (!user?.email) continue;

      const rows = db.prepare(
        `SELECT n.summary, n.record_link, q.id AS queue_id
         FROM email_digest_queue q
         INNER JOIN notification n ON n.id = q.notification_id
         WHERE q.user_id = ?
         ORDER BY q.queued_at ASC`,
      ).all(userId);

      if (rows.length === 0) continue;

      const body = rows.map((r) => `- ${r.summary}${r.record_link ? `\n  ${r.record_link}` : ''}`).join('\n\n');
      const subject = `Notification digest (${rows.length} items)`;

      if (shouldSkipSes()) {
        console.info(`[notification-digest] To ${user.email}: ${subject}\n${body}`);
      } else {
        const from = process.env.SES_FROM_ADDRESS;
        if (from) {
          await getSesClient().send(new SendEmailCommand({
            Source: from,
            Destination: { ToAddresses: [user.email] },
            Message: {
              Subject: { Data: subject },
              Body: { Text: { Data: body } },
            },
          }));
        }
      }

      const queueIds = rows.map((r) => r.queue_id);
      const placeholders = queueIds.map(() => '?').join(',');
      db.prepare(`DELETE FROM email_digest_queue WHERE id IN (${placeholders})`).run(...queueIds);
    } catch (err) {
      console.error('[notification-digest] flush failed:', err?.message ?? err);
    }
  }
}
