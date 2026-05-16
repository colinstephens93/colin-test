-- WO-15: In-app notifications, preferences, templates, watchers, digest queue.

CREATE TABLE notification (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  summary TEXT NOT NULL,
  entity_id TEXT,
  entity_type TEXT,
  record_link TEXT,
  is_read INTEGER NOT NULL DEFAULT 0 CHECK (is_read IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX ix_notification_user_created ON notification (user_id, created_at DESC);
CREATE INDEX ix_notification_user_unread ON notification (user_id, is_read, created_at DESC);

CREATE TRIGGER notification_update_guard
BEFORE UPDATE ON notification
BEGIN
  SELECT CASE
    WHEN NEW.id != OLD.id
      OR NEW.user_id != OLD.user_id
      OR NEW.event_type != OLD.event_type
      OR NEW.summary != OLD.summary
      OR IFNULL(NEW.entity_id, '') != IFNULL(OLD.entity_id, '')
      OR IFNULL(NEW.entity_type, '') != IFNULL(OLD.entity_type, '')
      OR IFNULL(NEW.record_link, '') != IFNULL(OLD.record_link, '')
      OR NEW.created_at != OLD.created_at
    THEN RAISE(ABORT, 'notification rows are immutable except is_read')
  END;
  SELECT CASE
    WHEN OLD.is_read = 1 AND NEW.is_read = 0
    THEN RAISE(ABORT, 'notification cannot be marked unread')
  END;
END;

CREATE TABLE notification_preference (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  email_enabled INTEGER NOT NULL DEFAULT 1 CHECK (email_enabled IN (0, 1)),
  delivery_mode TEXT NOT NULL DEFAULT 'realtime'
    CHECK (delivery_mode IN ('realtime', 'digest')),
  UNIQUE (user_id, event_type),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE notification_template (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL UNIQUE,
  subject_template TEXT NOT NULL,
  body_template TEXT NOT NULL,
  required_variables_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(required_variables_json)),
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (updated_by) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE notification_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  digest_send_time_utc TEXT NOT NULL DEFAULT '08:00',
  digest_timezone TEXT NOT NULL DEFAULT 'UTC'
);

INSERT INTO notification_config (id) VALUES (1);

CREATE TABLE watcher_subscription (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('Ticket', 'ProblemRecord')),
  entity_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (user_id, entity_type, entity_id),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX ix_watcher_entity ON watcher_subscription (entity_type, entity_id);

CREATE TABLE email_digest_queue (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  notification_id TEXT NOT NULL,
  queued_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (notification_id) REFERENCES notification (id) ON DELETE CASCADE
);

CREATE INDEX ix_digest_user ON email_digest_queue (user_id, queued_at);

ALTER TABLE ticket ADD COLUMN sla_warning_notified_at TEXT;
ALTER TABLE ticket ADD COLUMN unassigned_escalation_notified_at TEXT;

-- Default templates (subject + body with {{variables}})
INSERT INTO notification_template (id, event_type, subject_template, body_template, required_variables_json) VALUES
  ('tpl-ticket-created', 'ticket.created', 'Ticket {{publicNumber}} submitted', 'Your ticket {{publicNumber}} "{{title}}" was submitted.\n\n{{recordLink}}', '["publicNumber","title","recordLink"]'),
  ('tpl-ticket-assigned', 'ticket.assigned', 'Ticket {{publicNumber}} assigned to you', 'You were assigned ticket {{publicNumber}} "{{title}}" ({{priority}}).\n\n{{recordLink}}', '["publicNumber","title","priority","recordLink"]'),
  ('tpl-ticket-reassigned', 'ticket.reassigned', 'Ticket {{publicNumber}} reassigned', 'Ticket {{publicNumber}} was reassigned.\n\n{{recordLink}}', '["publicNumber","recordLink"]'),
  ('tpl-ticket-status', 'ticket.status_changed', 'Ticket {{publicNumber}} status: {{newStatus}}', 'Ticket {{publicNumber}} is now {{newStatus}}.\n\n{{recordLink}}', '["publicNumber","newStatus","recordLink"]'),
  ('tpl-ticket-comment', 'ticket.comment_added', 'Update on ticket {{publicNumber}}', 'A new comment was added to ticket {{publicNumber}}.\n\n{{preview}}\n\n{{recordLink}}', '["publicNumber","preview","recordLink"]'),
  ('tpl-ticket-reply', 'ticket.submitter_replied', 'Submitter replied on {{publicNumber}}', '{{submitterName}} replied on ticket {{publicNumber}}.\n\n{{recordLink}}', '["publicNumber","submitterName","recordLink"]'),
  ('tpl-ticket-priority', 'ticket.priority_changed', 'Ticket {{publicNumber}} priority changed', 'Priority changed from {{previousPriority}} to {{newPriority}} on {{publicNumber}}.\n\n{{recordLink}}', '["publicNumber","previousPriority","newPriority","recordLink"]'),
  ('tpl-ticket-resolved', 'ticket.resolved', 'Ticket {{publicNumber}} resolved', 'Ticket {{publicNumber}} was resolved.\n\n{{recordLink}}', '["publicNumber","recordLink"]'),
  ('tpl-ticket-closed', 'ticket.closed', 'Ticket {{publicNumber}} closed', 'Ticket {{publicNumber}} was closed.\n\n{{recordLink}}', '["publicNumber","recordLink"]'),
  ('tpl-sla-warning', 'sla.warning', 'SLA warning: {{publicNumber}}', 'Ticket {{publicNumber}} is approaching SLA threshold ({{slaDetail}}).\n\n{{recordLink}}', '["publicNumber","slaDetail","recordLink"]'),
  ('tpl-sla-breach', 'sla.breach', 'SLA breached: {{publicNumber}}', 'Ticket {{publicNumber}} has breached SLA ({{slaDetail}}).\n\n{{recordLink}}', '["publicNumber","slaDetail","recordLink"]'),
  ('tpl-unassigned', 'ticket.unassigned_escalation', 'Unassigned ticket {{publicNumber}}', 'Ticket {{publicNumber}} has been unassigned beyond the threshold.\n\n{{recordLink}}', '["publicNumber","recordLink"]'),
  ('tpl-change-review', 'change.submitted_for_review', 'Change {{publicNumber}} needs approval', 'Change request {{publicNumber}} "{{title}}" is awaiting your approval.\n\n{{recordLink}}', '["publicNumber","title","recordLink"]'),
  ('tpl-change-approved', 'change.approved', 'Change {{publicNumber}} approved', 'Your change request {{publicNumber}} was approved.\n\n{{recordLink}}', '["publicNumber","recordLink"]'),
  ('tpl-change-rejected', 'change.rejected', 'Change {{publicNumber}} rejected', 'Your change request {{publicNumber}} was rejected: {{reason}}\n\n{{recordLink}}', '["publicNumber","reason","recordLink"]'),
  ('tpl-problem-linked', 'problem.linked_to_ticket', 'Problem linked to {{publicNumber}}', 'Problem {{problemNumber}} was linked to ticket {{publicNumber}}.\n\n{{recordLink}}', '["publicNumber","problemNumber","recordLink"]'),
  ('tpl-problem-resolved', 'problem.resolved', 'Problem {{problemNumber}} resolved', 'Problem record {{problemNumber}} was resolved.\n\n{{recordLink}}', '["problemNumber","recordLink"]'),
  ('tpl-problem-assigned', 'problem.assigned', 'Problem {{problemNumber}} assigned', 'You were assigned problem {{problemNumber}}.\n\n{{recordLink}}', '["problemNumber","recordLink"]'),
  ('tpl-kb-stale', 'kb.article_ticket_link_stale', 'KB article inactive for {{publicNumber}}', 'A linked KB article is no longer active for ticket {{publicNumber}}.\n\n{{recordLink}}', '["publicNumber","recordLink"]'),
  ('tpl-kb-rejected', 'kb.article_rejected_for_author', 'KB article rejected', 'Your KB article "{{title}}" was rejected.\n\n{{recordLink}}', '["title","recordLink"]'),
  ('tpl-kb-review-due', 'kb.article_review_due', 'KB review due', 'KB article "{{title}}" is due for review.\n\n{{recordLink}}', '["title","recordLink"]'),
  ('tpl-asset-assigned', 'asset.assigned', 'Asset {{assetNumber}} assigned', 'Asset {{assetNumber}} "{{assetName}}" was assigned to you.\n\n{{recordLink}}', '["assetNumber","assetName","recordLink"]');
