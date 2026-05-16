import { randomUUID } from 'crypto';
import { USER_ROLES, USER_STATUSES, assertValidRole, roleToGraphql, statusToGraphql } from '../../constants/userRoles.js';
import { NotFoundError, ValidationError, ForbiddenError } from '../../errors/index.js';
import { audit } from '../auditContext.js';
import { hashPassword } from './passwordService.js';

const USER_COLUMNS = `
  id, email, password_hash, name, role, status, sso_subject,
  force_reset_at, locked_at, failed_login_count, timezone, created_by,
  created_at, updated_at
`;

export function mapUserRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: roleToGraphql(row.role),
    status: statusToGraphql(row.status),
    timezone: row.timezone,
    lockedAt: row.locked_at,
    forceResetAt: row.force_reset_at,
    failedLoginCount: row.failed_login_count,
    hasPassword: Boolean(row.password_hash),
    ssoSubject: row.sso_subject,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function normalizeEmail(email) {
  if (!email || typeof email !== 'string') {
    throw new ValidationError('email is required');
  }
  const normalized = email.toLowerCase().trim();
  if (!normalized.includes('@')) {
    throw new ValidationError('email must be valid');
  }
  return normalized;
}

function countActiveAdmins(db, excludeUserId = null) {
  const row = db.prepare(`
    SELECT COUNT(*) AS c FROM users
    WHERE role = 'admin' AND status = 'active'
      AND (? IS NULL OR id != ?)
  `).get(excludeUserId, excludeUserId);
  return row?.c ?? 0;
}

export function assertLastAdminProtected(db, userId, { newRole, deactivating }) {
  const user = db.prepare('SELECT id, role, status FROM users WHERE id = ?').get(userId);
  if (!user || user.role !== 'admin' || user.status !== 'active') return;

  const wouldRemoveAdmin =
    deactivating ||
    (newRole !== undefined && newRole !== 'admin');

  if (!wouldRemoveAdmin) return;

  const remaining = countActiveAdmins(db, userId);
  if (remaining === 0) {
    throw new ForbiddenError('Cannot remove or deactivate the only active administrator');
  }
}

export function listUsers(db, { filter = {}, sort = null, page = {} } = {}) {
  const conditions = ['1=1'];
  const params = [];

  if (filter.search) {
    const term = `%${filter.search.trim()}%`;
    conditions.push('(name LIKE ? OR email LIKE ?)');
    params.push(term, term);
  }
  if (filter.role) {
    conditions.push('role = ?');
    params.push(filter.role);
  }
  if (filter.status) {
    conditions.push('status = ?');
    params.push(filter.status);
  }

  const where = conditions.join(' AND ');
  const pageNum = Math.max(1, page.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, page.pageSize ?? 20));
  const offset = (pageNum - 1) * pageSize;

  let orderBy = 'name ASC, email ASC';
  if (sort?.field === 'EMAIL') {
    orderBy = `email ${sort.direction === 'DESC' ? 'DESC' : 'ASC'}`;
  } else if (sort?.field === 'CREATED_AT') {
    orderBy = `created_at ${sort.direction === 'DESC' ? 'DESC' : 'ASC'}`;
  } else if (sort?.field === 'ROLE') {
    orderBy = `role ${sort.direction === 'DESC' ? 'DESC' : 'ASC'}`;
  }

  const total = db.prepare(`SELECT COUNT(*) AS c FROM users WHERE ${where}`).get(...params)?.c ?? 0;
  const rows = db.prepare(`
    SELECT ${USER_COLUMNS} FROM users
    WHERE ${where}
    ORDER BY ${orderBy}
    LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset);

  return {
    items: rows.map(mapUserRow),
    totalCount: total,
    page: pageNum,
    pageSize,
  };
}

export function getUserById(db, id) {
  const row = db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).get(id);
  return mapUserRow(row);
}

export async function createUser(db, adminId, { name, email, role, password }) {
  if (!name || typeof name !== 'string' || !name.trim()) {
    throw new ValidationError('name is required');
  }
  assertValidRole(role);
  const normalizedEmail = normalizeEmail(email);

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    throw new ValidationError('A user with this email already exists');
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  let passwordHash = null;
  let forceResetAt = null;

  if (password) {
    passwordHash = await hashPassword(password);
  } else {
    forceResetAt = now;
  }

  db.prepare(`
    INSERT INTO users (
      id, email, password_hash, name, role, status, force_reset_at,
      timezone, created_by, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, 'active', ?, 'UTC', ?, datetime('now'), datetime('now'))
  `).run(id, normalizedEmail, passwordHash, name.trim(), role, forceResetAt, adminId);

  audit(db, {
    entityType: 'User',
    entityId: id,
    action: 'user_created',
    actorId: adminId,
    previousValues: {},
    newValues: { email: normalizedEmail, name: name.trim(), role, status: 'active' },
  });

  return getUserById(db, id);
}

export async function updateUser(db, adminId, userId, { name, email, role }, actingUserId) {
  const current = db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).get(userId);
  if (!current) {
    throw new NotFoundError('User not found');
  }

  if (role !== undefined) {
    assertValidRole(role);
    if (role !== current.role) {
      assertLastAdminProtected(db, userId, { newRole: role });
      if (actingUserId === userId && role !== 'admin') {
        assertLastAdminProtected(db, userId, { newRole: role });
      }
    }
  }

  const newName = name !== undefined ? name.trim() : current.name;
  if (name !== undefined && !newName) {
    throw new ValidationError('name cannot be empty');
  }

  let newEmail = current.email;
  if (email !== undefined) {
    newEmail = normalizeEmail(email);
    if (newEmail !== current.email) {
      const dup = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(newEmail, userId);
      if (dup) throw new ValidationError('A user with this email already exists');
    }
  }

  const newRole = role ?? current.role;
  if (newRole !== current.role) {
    assertLastAdminProtected(db, userId, { newRole });
  }

  db.prepare(`
    UPDATE users
    SET name = ?, email = ?, role = ?, updated_at = datetime('now')
    WHERE id = ?
  `).run(newName, newEmail, newRole, userId);

  audit(db, {
    entityType: 'User',
    entityId: userId,
    action: 'user_updated',
    actorId: adminId,
    previousValues: { name: current.name, email: current.email, role: current.role },
    newValues: { name: newName, email: newEmail, role: newRole },
  });

  return getUserById(db, userId);
}

export function deactivateUser(db, adminId, userId, actingUserId) {
  const current = db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).get(userId);
  if (!current) throw new NotFoundError('User not found');
  if (current.status === 'deactivated') return mapUserRow(current);

  assertLastAdminProtected(db, userId, { deactivating: true });
  if (actingUserId === userId) {
    assertLastAdminProtected(db, userId, { deactivating: true });
  }

  db.prepare(`
    UPDATE users SET status = 'deactivated', updated_at = datetime('now') WHERE id = ?
  `).run(userId);

  audit(db, {
    entityType: 'User',
    entityId: userId,
    action: 'user_deactivated',
    actorId: adminId,
    previousValues: { status: current.status },
    newValues: { status: 'deactivated' },
  });

  return getUserById(db, userId);
}

export function reactivateUser(db, adminId, userId) {
  const current = db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).get(userId);
  if (!current) throw new NotFoundError('User not found');

  db.prepare(`
    UPDATE users SET status = 'active', updated_at = datetime('now') WHERE id = ?
  `).run(userId);

  audit(db, {
    entityType: 'User',
    entityId: userId,
    action: 'user_reactivated',
    actorId: adminId,
    previousValues: { status: current.status },
    newValues: { status: 'active' },
  });

  return getUserById(db, userId);
}

export function updateMyProfile(db, userId, { name, timezone }) {
  const current = db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE id = ?`).get(userId);
  if (!current) throw new NotFoundError('User not found');

  const newName = name !== undefined ? name.trim() : current.name;
  if (name !== undefined && !newName) {
    throw new ValidationError('name cannot be empty');
  }
  const newTimezone = timezone ?? current.timezone;
  if (!newTimezone || typeof newTimezone !== 'string') {
    throw new ValidationError('timezone is required');
  }

  db.prepare(`
    UPDATE users SET name = ?, timezone = ?, updated_at = datetime('now') WHERE id = ?
  `).run(newName, newTimezone, userId);

  audit(db, {
    entityType: 'User',
    entityId: userId,
    action: 'user_profile_updated',
    actorId: userId,
    previousValues: { name: current.name, timezone: current.timezone },
    newValues: { name: newName, timezone: newTimezone },
  });

  return getUserById(db, userId);
}

/**
 * SSO provisioning: link existing active user by email only (no auto-create).
 */
export function linkSsoUser(db, claims) {
  const { sub: ssoSubject, email } = claims;
  if (!email) {
    throw new ValidationError('Cognito token missing email claim');
  }

  const normalized = email.toLowerCase().trim();

  let user = db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE sso_subject = ?`).get(ssoSubject);
  if (user) {
    if (user.status !== 'active') {
      throw new ForbiddenError('Account is deactivated');
    }
    if (user.locked_at) {
      throw new ForbiddenError('Account is locked');
    }
    return mapUserRow(user);
  }

  const existing = db.prepare(`SELECT ${USER_COLUMNS} FROM users WHERE email = ?`).get(normalized);
  if (existing) {
    if (existing.status !== 'active') {
      throw new ForbiddenError('Account is deactivated');
    }
    if (existing.locked_at) {
      throw new ForbiddenError('Account is locked');
    }
    db.prepare(`
      UPDATE users SET sso_subject = ?, updated_at = datetime('now') WHERE id = ?
    `).run(ssoSubject, existing.id);
    return getUserById(db, existing.id);
  }

  throw new ForbiddenError(
    'No active account matches this email. Contact an administrator to complete provisioning.',
  );
}

export function deleteUser(_db, _userId) {
  throw new ForbiddenError('User accounts cannot be deleted');
}

export { USER_ROLES, USER_STATUSES };
