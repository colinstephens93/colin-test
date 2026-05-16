import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { openDatabase } from '../../db/openDatabase.js';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import { createChangeRequest, submitChangeRequest } from './changeRequestService.js';
import { approveChangeRequest, rejectChangeRequest } from './changeApprovalService.js';
import { setNormalApprovers } from './changeApproverConfigService.js';

const dbFile = path.join(os.tmpdir(), `chg-appr-${randomUUID()}.db`);

describe('changeApprovalService', () => {
  let db;
  let agentId;
  let approverId;

  before(() => {
    fs.rmSync(dbFile, { force: true });
    db = openDatabase(dbFile);
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    agentId = randomUUID();
    approverId = randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'ag@test.com', 'Ag', 'agent', 'active')`,
    ).run(agentId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'ap@test.com', 'Ap', 'admin', 'active')`,
    ).run(approverId);
    setNormalApprovers(db, approverId, { userIds: [approverId], approvalThreshold: 1 });
  });

  after(() => {
    db.close();
    fs.rmSync(dbFile, { force: true });
  });

  it('normal change approves when threshold met', () => {
    const chg = createChangeRequest(db, { id: agentId, role: 'agent' }, {
      title: 'Normal',
      description: 'd',
      changeType: 'normal',
      reason: 'r',
      plannedStart: '2026-06-01T09:00:00Z',
      plannedEnd: '2026-06-01T17:00:00Z',
    });
    submitChangeRequest(db, { id: agentId, role: 'agent' }, chg.id);
    const row = approveChangeRequest(db, chg.id, approverId);
    assert.equal(row.status, 'Approved');
  });

  it('reject requires reason and sets rejected', () => {
    const chg = createChangeRequest(db, { id: agentId, role: 'agent' }, {
      title: 'Reject me',
      description: 'd',
      changeType: 'normal',
      reason: 'r',
      plannedStart: '2026-06-01T09:00:00Z',
      plannedEnd: '2026-06-01T17:00:00Z',
    });
    submitChangeRequest(db, { id: agentId, role: 'agent' }, chg.id);
    const row = rejectChangeRequest(db, chg.id, approverId, 'Too risky');
    assert.equal(row.status, 'Rejected');
  });
});
