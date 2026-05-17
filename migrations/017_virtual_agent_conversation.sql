-- WO-42: Conversation flows and virtual agent session lifecycle.

CREATE TABLE conversation_flow (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  intent_keywords TEXT NOT NULL,
  steps TEXT NOT NULL,
  is_enabled INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX ix_conversation_flow_enabled ON conversation_flow (is_enabled, name ASC);

CREATE TABLE virtual_agent_session (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  outcome TEXT CHECK (outcome IS NULL OR outcome IN ('resolved', 'escalated', 'abandoned')),
  ticket_id TEXT,
  conversation_flow_id TEXT,
  flow_step_index INTEGER,
  session_transcript TEXT NOT NULL,
  deflection_event_id TEXT,
  started_at TEXT NOT NULL DEFAULT (datetime('now')),
  ended_at TEXT,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (ticket_id) REFERENCES ticket (id) ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (conversation_flow_id) REFERENCES conversation_flow (id) ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (deflection_event_id) REFERENCES deflection_event (id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX ix_va_session_user_started ON virtual_agent_session (user_id, started_at DESC);
CREATE INDEX ix_va_session_outcome_started ON virtual_agent_session (outcome, started_at DESC);
