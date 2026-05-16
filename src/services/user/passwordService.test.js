import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import bcrypt from 'bcryptjs';
import { openDatabase } from '../../db/openDatabase.js';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import {
  validatePasswordComplexity,
  createPasswordResetToken,
  redeemPasswordResetToken,
  recordFailedLogin,
  hashPassword,
} from './passwordService.js';
import { getSystemConfig } from './systemConfigService.js';

const dbFile = path.join(os.tmpdir(), `pwd-svc-${randomUUID()}.db`);
process.env.SES_DISABLED = '1';
process.env.NODE_ENV = 'test';

describe('passwordService', () => {
  /** @type {import('node:sqlite').DatabaseSync} */
  let db;

  before(async () => {
    fs.rmSync(dbFile, { force: true });
    db = openDatabase(dbFile);
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
  });

  after(() => {
    db.close();
    fs.rmSync(dbFile, { force: true });
  });

  it('rejects weak passwords', () => {
    assert.throws(() => validatePasswordComplexity('short'), /Password must be at least 8/);
  });

  it('locks account after threshold failed logins', async () => {
    const userId = randomUUID();
    const email = `lock-${userId.slice(0, 8)}@test.com`;
    const hash = await bcrypt.hash('Test1234!', 4);
    db.prepare(`
      INSERT INTO users (id, email, password_hash, name, role, status)
      VALUES (?, ?, ?, 'Lock Test', 'user', 'active')
    `).run(userId, email, hash);

    const threshold = getSystemConfig(db).lockout_threshold;
    for (let i = 0; i < threshold; i += 1) {
      recordFailedLogin(db, userId);
    }

    const row = db.prepare('SELECT locked_at, failed_login_count FROM users WHERE id = ?').get(userId);
    assert.ok(row.locked_at);
    assert.equal(row.failed_login_count, threshold);
  });

  it('creates and redeems a reset token', async () => {
    const userId = randomUUID();
    const email = `reset-${userId.slice(0, 8)}@test.com`;
    db.prepare(`
      INSERT INTO users (id, email, password_hash, name, role, status)
      VALUES (?, ?, ?, 'Reset Test', 'user', 'active')
    `).run(userId, email, await bcrypt.hash('OldPass123!', 4));

    await createPasswordResetToken(db, email);
    const tokenRow = db.prepare(
      'SELECT token_hash FROM password_reset_token WHERE user_id = ? AND used_at IS NULL',
    ).get(userId);
    assert.ok(tokenRow);

    // We cannot recover raw token from hash; create a fresh flow by mocking hash path
    const raw = 'known-reset-token-for-test';
    const { createHash } = await import('crypto');
    const tokenHash = createHash('sha256').update(raw).digest('hex');
    db.prepare('UPDATE password_reset_token SET token_hash = ? WHERE user_id = ?').run(tokenHash, userId);

    await redeemPasswordResetToken(db, raw, 'NewPass123!');
    const user = db.prepare('SELECT password_hash, force_reset_at FROM users WHERE id = ?').get(userId);
    assert.equal(user.force_reset_at, null);
    assert.ok(await bcrypt.compare('NewPass123!', user.password_hash));
  });

  it('hashes valid passwords', async () => {
    const hash = await hashPassword('ValidPass1!');
    assert.ok(hash.startsWith('$2'));
  });
});
