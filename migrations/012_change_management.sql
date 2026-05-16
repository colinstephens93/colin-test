-- WO-30: Change management schema, minimal asset stub for linking, approver config, templates.

CREATE TABLE change_request_number_seq (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_seq INTEGER NOT NULL DEFAULT 0
);

INSERT INTO change_request_number_seq (id, next_seq) VALUES (1, 0);

CREATE TABLE asset (
  id TEXT PRIMARY KEY,
  asset_number TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT '',
  lifecycle_status TEXT NOT NULL DEFAULT 'Active'
    CHECK (lifecycle_status IN ('Active', 'In Maintenance', 'Retired', 'Disposed')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX ix_asset_lifecycle ON asset (lifecycle_status);
CREATE INDEX ix_asset_number ON asset (asset_number);

CREATE TABLE change_template (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL DEFAULT '',
  risk_assessment TEXT,
  rollback_plan TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE change_approver_group (
  id TEXT PRIMARY KEY,
  change_type TEXT NOT NULL UNIQUE
    CHECK (change_type IN ('normal', 'emergency')),
  approval_threshold INTEGER NOT NULL DEFAULT 1 CHECK (approval_threshold >= 1),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO change_approver_group (id, change_type, approval_threshold)
VALUES ('normal', 'normal', 2), ('emergency', 'emergency', 1);

CREATE TABLE change_approver_member (
  group_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  PRIMARY KEY (group_id, user_id),
  FOREIGN KEY (group_id) REFERENCES change_approver_group (id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE change_request (
  id TEXT PRIMARY KEY,
  public_number TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  change_type TEXT NOT NULL
    CHECK (change_type IN ('standard', 'normal', 'emergency')),
  reason TEXT NOT NULL,
  risk_assessment TEXT,
  rollback_plan TEXT,
  planned_start TEXT NOT NULL,
  planned_end TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Draft'
    CHECK (status IN (
      'Draft', 'Submitted', 'Under Review', 'Approved', 'Rejected',
      'In Implementation', 'Closed'
    )),
  requestor_id TEXT NOT NULL,
  template_id TEXT,
  outcome_notes TEXT,
  submitted_at TEXT,
  status_changed_at TEXT,
  status_changed_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (requestor_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (template_id) REFERENCES change_template (id) ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (status_changed_by) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX ix_change_request_status ON change_request (status);
CREATE INDEX ix_change_request_type ON change_request (change_type);
CREATE INDEX ix_change_request_requestor ON change_request (requestor_id);
CREATE INDEX ix_change_request_planned ON change_request (planned_start, planned_end);

CREATE TABLE change_approval (
  id TEXT PRIMARY KEY,
  change_request_id TEXT NOT NULL,
  approver_id TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected')),
  reason TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (change_request_id) REFERENCES change_request (id) ON DELETE CASCADE,
  FOREIGN KEY (approver_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX ix_change_approval_request ON change_approval (change_request_id, created_at DESC);

CREATE TABLE change_request_asset (
  id TEXT PRIMARY KEY,
  change_request_id TEXT NOT NULL,
  asset_id TEXT NOT NULL,
  linked_at TEXT NOT NULL DEFAULT (datetime('now')),
  linked_by_user_id TEXT NOT NULL,
  UNIQUE (change_request_id, asset_id),
  FOREIGN KEY (change_request_id) REFERENCES change_request (id) ON DELETE CASCADE,
  FOREIGN KEY (asset_id) REFERENCES asset (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (linked_by_user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX ix_change_request_asset_change ON change_request_asset (change_request_id);
