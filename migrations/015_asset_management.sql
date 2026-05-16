-- WO-28: Full asset inventory, categories, departments, FTS, ticket links.

PRAGMA foreign_keys = OFF;

CREATE TABLE asset_category (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE department (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE TABLE asset_number_seq (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  next_seq INTEGER NOT NULL DEFAULT 0
);

INSERT INTO asset_number_seq (id, next_seq) VALUES (1, 0);

INSERT INTO asset_category (id, name, created_by)
VALUES ('cat-asset-uncategorized', 'Uncategorized', NULL);

INSERT INTO asset_category (id, name, created_by)
SELECT lower(hex(randomblob(16))), trim(category), NULL
FROM asset
WHERE trim(category) != ''
  AND trim(category) != 'Uncategorized'
GROUP BY trim(category);

CREATE TABLE asset_new (
  id TEXT PRIMARY KEY,
  system_asset_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category_id TEXT NOT NULL,
  unique_identifier TEXT NOT NULL,
  manufacturer TEXT NOT NULL DEFAULT '',
  model TEXT NOT NULL DEFAULT '',
  lifecycle_status TEXT NOT NULL DEFAULT 'In Stock'
    CHECK (lifecycle_status IN (
      'In Stock', 'In Use', 'Under Maintenance', 'Retired', 'Disposed'
    )),
  assigned_user_id TEXT,
  assigned_department_id TEXT,
  assigned_at TEXT,
  assigned_by TEXT,
  notes TEXT,
  deleted_at TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (category_id) REFERENCES asset_category (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (assigned_user_id) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (assigned_department_id) REFERENCES department (id) ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (assigned_by) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE,
  CHECK (
    (assigned_user_id IS NULL AND assigned_department_id IS NULL)
    OR (assigned_user_id IS NOT NULL AND assigned_department_id IS NULL)
    OR (assigned_user_id IS NULL AND assigned_department_id IS NOT NULL)
  )
);

INSERT INTO asset_new (
  id, system_asset_id, name, category_id, unique_identifier,
  manufacturer, model, lifecycle_status,
  assigned_user_id, assigned_department_id, assigned_at, assigned_by,
  notes, deleted_at, created_by, created_at, updated_at
)
SELECT
  a.id,
  a.asset_number,
  a.name,
  COALESCE(
    (SELECT ac.id FROM asset_category ac WHERE ac.name = trim(a.category) LIMIT 1),
    'cat-asset-uncategorized'
  ),
  a.asset_number,
  '',
  '',
  CASE a.lifecycle_status
    WHEN 'Active' THEN 'In Use'
    WHEN 'In Maintenance' THEN 'Under Maintenance'
    ELSE a.lifecycle_status
  END,
  NULL,
  NULL,
  NULL,
  NULL,
  NULL,
  NULL,
  NULL,
  a.created_at,
  a.updated_at
FROM asset a;

DROP TABLE asset;
ALTER TABLE asset_new RENAME TO asset;

CREATE INDEX ix_asset_system_id ON asset (system_asset_id);
CREATE INDEX ix_asset_category ON asset (category_id);
CREATE INDEX ix_asset_lifecycle ON asset (lifecycle_status);
CREATE INDEX ix_asset_assigned_user ON asset (assigned_user_id);
CREATE INDEX ix_asset_assigned_dept ON asset (assigned_department_id);
CREATE INDEX ix_asset_deleted ON asset (deleted_at);
CREATE INDEX ix_asset_updated ON asset (updated_at DESC);

CREATE TABLE ticket_asset (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL,
  asset_id TEXT NOT NULL,
  linked_at TEXT NOT NULL DEFAULT (datetime('now')),
  linked_by_user_id TEXT NOT NULL,
  UNIQUE (ticket_id, asset_id),
  FOREIGN KEY (ticket_id) REFERENCES ticket (id) ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY (asset_id) REFERENCES asset (id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (linked_by_user_id) REFERENCES users (id) ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX ix_ticket_asset_ticket ON ticket_asset (ticket_id);
CREATE INDEX ix_ticket_asset_asset ON ticket_asset (asset_id);

CREATE VIRTUAL TABLE assets_fts USING fts5 (
  asset_id UNINDEXED,
  name,
  unique_identifier,
  tokenize = 'unicode61 remove_diacritics 1'
);

INSERT INTO assets_fts (asset_id, name, unique_identifier)
SELECT id, name, unique_identifier FROM asset WHERE deleted_at IS NULL;

PRAGMA foreign_keys = ON;
