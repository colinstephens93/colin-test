import { getWriteDb } from '../db/pool.js';
import { Events } from '../constants/notificationEvents.js';
import { dispatch } from './notificationDispatcher.js';
import { purgeExpiredNotifications } from './notification/notificationRecordService.js';
import { getGlobalConfig } from './slaConfigService.js';
import { getSLAStatus } from './slaService.js';

const POLL_INTERVAL_MS = 5 * 60 * 1000;

function listOpenTickets(db) {
  return db.prepare(
    `SELECT t.id, t.public_number, t.title, t.assigned_to, t.created_at,
            t.sla_response_due_at, t.sla_resolution_due_at,
            t.sla_responded_at, t.sla_response_breached_at, t.sla_resolution_breached_at,
            t.sla_paused_at, t.sla_warning_notified_at, t.unassigned_escalation_notified_at,
            tp.code AS priority_code, ts.code AS status_code
     FROM ticket t
     INNER JOIN ticket_status ts ON ts.id = t.status_id
     INNER JOIN ticket_priority tp ON tp.id = t.priority_id
     WHERE ts.code NOT IN ('CLOSED', 'RESOLVED')`,
  ).all();
}

export function runEscalationTick(db = getWriteDb()) {
  const config = getGlobalConfig(db);
  const thresholdPercent = config?.escalation_threshold_percent ?? 75;
  const unassignedHours = config?.unassigned_escalation_threshold_hours ?? 4;
  const now = new Date();

  for (const ticket of listOpenTickets(db)) {
    const row = { ...ticket, _priorityCode: ticket.priority_code };
    const slaStatus = getSLAStatus(row, now, thresholdPercent);

    if (
      slaStatus === 'AT_RISK'
      && !ticket.sla_warning_notified_at
      && ticket.assigned_to
    ) {
      dispatch(Events.SLA_WARNING, {
        ticketId: ticket.id,
        publicNumber: ticket.public_number,
        title: ticket.title,
        assignedTo: ticket.assigned_to,
        slaDetail: `Approaching SLA threshold (${thresholdPercent}% consumed)`,
        priority: ticket.priority_code,
      });
      db.prepare(
        `UPDATE ticket SET sla_warning_notified_at = datetime('now') WHERE id = ?`,
      ).run(ticket.id);
    }

    const breached = ticket.sla_response_breached_at || ticket.sla_resolution_breached_at;
    if (breached && ticket.assigned_to) {
      const already = db.prepare(
        `SELECT 1 FROM notification
         WHERE event_type = ? AND entity_id = ? AND created_at > datetime('now', '-1 day')
         LIMIT 1`,
      ).get(Events.SLA_BREACH, ticket.id);
      if (!already) {
        dispatch(Events.SLA_BREACH, {
          ticketId: ticket.id,
          publicNumber: ticket.public_number,
          title: ticket.title,
          assignedTo: ticket.assigned_to,
          slaDetail: 'SLA response or resolution deadline exceeded',
          priority: ticket.priority_code,
        });
      }
    }

    if (
      !ticket.assigned_to
      && !ticket.unassigned_escalation_notified_at
    ) {
      const created = new Date(ticket.created_at);
      const hoursUnassigned = (now.getTime() - created.getTime()) / (3600 * 1000);
      if (hoursUnassigned >= unassignedHours) {
        dispatch(Events.TICKET_UNASSIGNED_ESCALATION, {
          ticketId: ticket.id,
          publicNumber: ticket.public_number,
          title: ticket.title,
        });
        db.prepare(
          `UPDATE ticket SET unassigned_escalation_notified_at = datetime('now') WHERE id = ?`,
        ).run(ticket.id);
      }
    }
  }

  purgeExpiredNotifications(db);
}

export function start() {
  const intervalId = setInterval(() => {
    try {
      runEscalationTick();
    } catch (err) {
      console.error('[EscalationScheduler] tick failed:', err.message);
    }
  }, POLL_INTERVAL_MS);

  return {
    stop() {
      clearInterval(intervalId);
    },
  };
}
