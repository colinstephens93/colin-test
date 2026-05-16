import { createHash, randomBytes, randomUUID } from 'crypto';
import bcrypt from 'bcryptjs';
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import { ValidationError } from '../../errors/index.js';
import { getSystemConfig } from './systemConfigService.js';
import { audit } from '../auditContext.js';

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const BCRYPT_ROUNDS = 12;

const COMPLEXITY = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/;

let _sesClient = null;

function getSesClient() {
  if (!_sesClient) {
    _sesClient = new SESClient({ region: process.env.SES_REGION ?? process.env.AWS_REGION ?? 'us-east-1' });
  }
  return _sesClient;
}

export function validatePasswordComplexity(password) {
  if (typeof password !== 'string' || !COMPLEXITY.test(password)) {
    throw new ValidationError(
      'Password must be at least 8 characters and include uppercase, lowercase, number, and special character',
    );
  }
}

export async function hashPassword(password) {
  validatePasswordComplexity(password);
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(password, passwordHash) {
  if (!passwordHash) return false;
  return bcrypt.compare(password, passwordHash);
}

function hashToken(rawToken) {
  return createHash('sha256').update(rawToken).digest('hex');
}

function generateRawToken() {
  return randomBytes(32).toString('hex');
}

export function assertUserCanAuthenticate(user, { ssoMode, authMethod }) {
  if (!user) return { ok: false, code: 401, message: 'Invalid email or password' };
  if (user.status === 'deactivated') {
    return { ok: false, code: 403, message: 'Account is deactivated' };
  }
  if (user.locked_at) {
    return { ok: false, code: 403, message: 'Account is locked' };
  }
  if (authMethod === 'password' && ssoMode === 'sole_method') {
    return { ok: false, code: 403, message: 'Password login is disabled' };
  }
  if (authMethod === 'password' && user.force_reset_at) {
    return {
      ok: false,
      code: 403,
      errorCode: 'PASSWORD_RESET_REQUIRED',
      message: 'Password reset required',
    };
  }
  return { ok: true };
}

export function recordFailedLogin(db, userId) {
  const config = getSystemConfig(db);
  const user = db.prepare(
    'SELECT id, failed_login_count FROM users WHERE id = ?',
  ).get(userId);
  if (!user) return;

  const nextCount = (user.failed_login_count ?? 0) + 1;
  const now = new Date().toISOString();

  if (nextCount >= config.lockout_threshold) {
    db.prepare(`
      UPDATE users
      SET failed_login_count = ?, locked_at = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(nextCount, now, userId);

    audit(db, {
      entityType: 'User',
      entityId: userId,
      action: 'user_locked',
      actorId: userId,
      previousValues: { failed_login_count: user.failed_login_count, locked_at: null },
      newValues: { failed_login_count: nextCount, locked_at: now },
    });
    return;
  }

  db.prepare(`
    UPDATE users SET failed_login_count = ?, updated_at = datetime('now') WHERE id = ?
  `).run(nextCount, userId);
}

export function clearFailedLogins(db, userId) {
  db.prepare(`
    UPDATE users
    SET failed_login_count = 0, locked_at = NULL, updated_at = datetime('now')
    WHERE id = ?
  `).run(userId);
}

export async function sendPasswordResetEmail(email, rawToken) {
  const frontendUrl = process.env.FRONTEND_URL ?? 'http://localhost:5173';
  const resetUrl = `${frontendUrl}/reset-password?token=${encodeURIComponent(rawToken)}`;

  if (process.env.SES_DISABLED === '1' || process.env.NODE_ENV === 'test') {
    console.info(`[password-reset] Reset link for ${email}: ${resetUrl}`);
    return;
  }

  const from = process.env.SES_FROM_ADDRESS;
  if (!from) {
    console.warn('[password-reset] SES_FROM_ADDRESS not set; logging link only');
    console.info(`[password-reset] Reset link for ${email}: ${resetUrl}`);
    return;
  }

  const client = getSesClient();
  await client.send(new SendEmailCommand({
    Source: from,
    Destination: { ToAddresses: [email] },
    Message: {
      Subject: { Data: 'Reset your password' },
      Body: {
        Text: {
          Data: `Use this link to reset your password (valid for 1 hour):\n\n${resetUrl}\n`,
        },
      },
    },
  }));
}

export async function createPasswordResetToken(db, email) {
  const normalized = email.toLowerCase().trim();
  const user = db.prepare(
    'SELECT id, email, status FROM users WHERE email = ?',
  ).get(normalized);

  if (!user || user.status !== 'active') {
    return null;
  }

  db.prepare(
    `UPDATE password_reset_token SET used_at = datetime('now')
     WHERE user_id = ? AND used_at IS NULL`,
  ).run(user.id);

  const rawToken = generateRawToken();
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS).toISOString();
  const id = randomUUID();

  db.prepare(`
    INSERT INTO password_reset_token (id, user_id, token_hash, expires_at)
    VALUES (?, ?, ?, ?)
  `).run(id, user.id, tokenHash, expiresAt);

  await sendPasswordResetEmail(user.email, rawToken);
  return { userId: user.id, rawToken };
}

export async function redeemPasswordResetToken(db, rawToken, newPassword) {
  const tokenHash = hashToken(rawToken);
  const row = db.prepare(`
    SELECT prt.*, u.email
    FROM password_reset_token prt
    JOIN users u ON u.id = prt.user_id
    WHERE prt.token_hash = ? AND prt.used_at IS NULL
    ORDER BY prt.created_at DESC
    LIMIT 1
  `).get(tokenHash);

  if (!row) {
    throw new ValidationError('Invalid or expired reset token');
  }

  if (new Date(row.expires_at).getTime() < Date.now()) {
    throw new ValidationError('Invalid or expired reset token');
  }

  const passwordHash = await hashPassword(newPassword);
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE password_reset_token SET used_at = datetime('now') WHERE id = ?
  `).run(row.id);

  db.prepare(`
    UPDATE users
    SET password_hash = ?, force_reset_at = NULL, failed_login_count = 0,
        locked_at = NULL, updated_at = datetime('now')
    WHERE id = ?
  `).run(passwordHash, row.user_id);

  audit(db, {
    entityType: 'User',
    entityId: row.user_id,
    action: 'password_reset_completed',
    actorId: row.user_id,
    previousValues: {},
    newValues: { password_reset_at: now },
  });

  return row.user_id;
}

export function forcePasswordReset(db, adminId, userId) {
  const user = db.prepare('SELECT id, force_reset_at FROM users WHERE id = ?').get(userId);
  if (!user) {
    throw new ValidationError('User not found');
  }

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE users SET force_reset_at = ?, updated_at = datetime('now') WHERE id = ?
  `).run(now, userId);

  audit(db, {
    entityType: 'User',
    entityId: userId,
    action: 'password_reset_forced',
    actorId: adminId,
    previousValues: { force_reset_at: user.force_reset_at },
    newValues: { force_reset_at: now },
  });
}

export function unlockUser(db, adminId, userId) {
  const user = db.prepare(
    'SELECT id, locked_at, failed_login_count FROM users WHERE id = ?',
  ).get(userId);
  if (!user) {
    throw new ValidationError('User not found');
  }

  db.prepare(`
    UPDATE users
    SET locked_at = NULL, failed_login_count = 0, updated_at = datetime('now')
    WHERE id = ?
  `).run(userId);

  audit(db, {
    entityType: 'User',
    entityId: userId,
    action: 'user_unlocked',
    actorId: adminId,
    previousValues: { locked_at: user.locked_at, failed_login_count: user.failed_login_count },
    newValues: { locked_at: null, failed_login_count: 0 },
  });
}
