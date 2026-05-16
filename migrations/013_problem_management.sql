-- WO-32: Problem records, ticket links, FTS search.

CREATE TABLE problem_record_number_seq (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_seq INTEGER NOT NULL DEFAULT 0
);

INSERT INTO problem_record_number_seq (id, next_seq) VALUES (1, 0);

CREATE TABLE problem_record (
  id TEXT PRIMARY KEY,
  public_number TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Open'
    CHECK (status IN ('Open', 'Under Investigation', 'Known Error', 'Resolved', 'Closed')),
  creator_id TEXT NOT NULL,
  owner_id TEXT,
  root_cause TEXT,
  workaround TEXT,
  resolution_description TEXT,
  status_changed_at TEXT,
  status_changed_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (category_id) REFERENCES ticket_category (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (creator_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (status_changed_by) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX ix_problem_record_status ON problem_record (status);
CREATE INDEX ix_problem_record_category ON problem_record (category_id);
CREATE INDEX ix_problem_record_owner ON problem_record (owner_id);
CREATE INDEX ix_problem_record_created ON problem_record (created_at DESC);

CREATE TABLE ticket_problem (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL,
  problem_id TEXT NOT NULL,
  linked_at TEXT NOT NULL DEFAULT (datetime('now')),
  linked_by_user_id TEXT NOT NULL,
  UNIQUE (ticket_id, problem_id),
  FOREIGN KEY (ticket_id) REFERENCES ticket (id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (problem_id) REFERENCES problem_record (id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (linked_by_user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX ix_ticket_problem_ticket ON ticket_problem (ticket_id);
CREATE INDEX ix_ticket_problem_problem ON ticket_problem (problem_id);

CREATE VIRTUAL TABLE problems_fts USING fts5 (
  problem_id UNINDEXED,
  title,
  doc,
  tokenize = 'unicode61 remove_diacritics 1'
);
