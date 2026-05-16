import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { openDatabase } from '../../db/openDatabase.js';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import {
  createUser,
  deactivateUser,
  deleteUser,
  listUsers,
  updateUser,
} from './userService.js';
import { ForbiddenError } from '../../errors/index.js';

const dbFile = path.join(os.tmpdir(), `user-svc-${randomUUID()}.db`);

describe('userService', () => {
  /** @type {import('node:sqlite').DatabaseSync} */
  let db;
  let adminId;

  before(() => {
    fs.rmSync(dbFile, { force: true });
    db = openDatabase(dbFile);
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    adminId = randomUUID();
    db.prepare(`
      INSERT INTO users (id, email, password_hash, name, role, status)
      VALUES (?, 'solo-admin@test.com', NULL, 'Solo Admin', 'admin', 'active')
    `).run(adminId);
  });

  after(() => {
    db.close();
    fs.rmSync(dbFile, { force: true });
  });

  it('creates and lists users', async () => {
    const created = await createUser(db, adminId, {
      name: 'Agent One',
      email: 'agent1@test.com',
      role: 'agent',
      password: 'AgentPass1!',
    });
    assert.equal(created.role, 'AGENT');
    const page = listUsers(db, { filter: { search: 'agent1' } });
    assert.equal(page.totalCount, 1);
    assert.equal(page.items[0].email, 'agent1@test.com');
  });

  it('prevents deactivating the only admin', () => {
    assert.throws(
      () => deactivateUser(db, adminId, adminId, adminId),
      (err) => err instanceof ForbiddenError,
    );
  });

  it('prevents hard delete', () => {
    assert.throws(() => deleteUser(db, adminId), (err) => err instanceof ForbiddenError);
  });

  it('prevents demoting the only admin', async () => {
    await assert.rejects(
      () => updateUser(db, adminId, adminId, { role: 'agent' }, adminId),
      (err) => err instanceof ForbiddenError,
    );
  });
});
