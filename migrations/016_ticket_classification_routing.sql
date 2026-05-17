-- WO-40: Routing rules, ticket triage flags, and AI priority suggestions.

CREATE TABLE routing_rule (
  id TEXT PRIMARY KEY,
  category_id TEXT NOT NULL UNIQUE,
  assignee_id TEXT,
  team_name TEXT,
  is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (category_id) REFERENCES ticket_category (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (assignee_id) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (
    (assignee_id IS NOT NULL)
    OR (team_name IS NOT NULL AND length(trim(team_name)) > 0)
  )
);

CREATE INDEX ix_routing_rule_enabled ON routing_rule (is_enabled, category_id);

ALTER TABLE ticket ADD COLUMN needs_manual_triage INTEGER NOT NULL DEFAULT 0
  CHECK (needs_manual_triage IN (0, 1));

ALTER TABLE ticket ADD COLUMN ai_suggested_priority_id INTEGER
  REFERENCES ticket_priority (id) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE ticket ADD COLUMN ai_suggested_priority_confidence REAL;

ALTER TABLE ticket ADD COLUMN routed_team_name TEXT;

CREATE INDEX ix_ticket_needs_triage ON ticket (needs_manual_triage, created_at DESC);
