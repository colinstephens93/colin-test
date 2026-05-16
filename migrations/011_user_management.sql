-- WO-34: User management columns, password reset tokens, system config singleton.

CREATE TABLE users_new (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'user'
    CHECK (role IN ('admin', 'agent', 'user', 'read_only')),
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'deactivated')),
  sso_subject TEXT UNIQUE,
  force_reset_at TEXT,
  locked_at TEXT,
  failed_login_count INTEGER NOT NULL DEFAULT 0,
  timezone TEXT NOT NULL DEFAULT 'UTC',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (created_by) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE
);

INSERT INTO users_new (
  id, email, password_hash, name, role, status, sso_subject,
  force_reset_at, locked_at, failed_login_count, timezone, created_by,
  created_at, updated_at
)
SELECT
  id,
  email,
  password_hash,
  CASE
    WHEN instr(email, '@') > 1 THEN substr(email, 1, instr(email, '@') - 1)
    ELSE email
  END,
  role,
  'active',
  sso_subject,
  NULL,
  NULL,
  0,
  'UTC',
  NULL,
  created_at,
  updated_at
FROM users;

DROP TABLE users;
ALTER TABLE users_new RENAME TO users;

CREATE INDEX ix_users_email ON users (email);
CREATE INDEX ix_users_sso_subject ON users (sso_subject) WHERE sso_subject IS NOT NULL;
CREATE INDEX ix_users_status ON users (status);
CREATE INDEX ix_users_role ON users (role);

CREATE TRIGGER users_no_delete
BEFORE DELETE ON users
BEGIN
  SELECT RAISE(ABORT, 'users cannot be deleted');
END;

CREATE TABLE password_reset_token (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX ix_password_reset_token_user ON password_reset_token (user_id, created_at DESC);
CREATE INDEX ix_password_reset_token_hash ON password_reset_token (token_hash);

CREATE TABLE system_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  lockout_threshold INTEGER NOT NULL DEFAULT 5
    CHECK (lockout_threshold >= 1),
  sso_mode TEXT NOT NULL DEFAULT 'alongside_password'
    CHECK (sso_mode IN ('disabled', 'alongside_password', 'sole_method')),
  cognito_user_pool_id TEXT,
  cognito_client_id TEXT,
  cognito_domain TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO system_config (id, lockout_threshold, sso_mode)
VALUES (1, 5, 'alongside_password');
