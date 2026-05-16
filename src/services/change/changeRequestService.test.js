import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { openDatabase } from '../../db/openDatabase.js';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import {
  createChangeRequest,
  submitChangeRequest,
  closeChangeRequest,
  linkAssetToChangeRecord,
} from './changeRequestService.js';
import { setNormalApprovers } from './changeApproverConfigService.js';
import { ValidationError } from '../../errors/index.js';

const dbFile = path.join(os.tmpdir(), `chg-req-${randomUUID()}.db`);

describe('changeRequestService', () => {
  /** @type {import('node:sqlite').DatabaseSync} */
  let db;
  let agentId;
  let adminId;
  let assetActiveId;
  let assetRetiredId;

  before(() => {
    fs.rmSync(dbFile, { force: true });
    db = openDatabase(dbFile);
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    agentId = randomUUID();
    adminId = randomUUID();
    assetActiveId = randomUUID();
    assetRetiredId = randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'a@test.com', 'Agent', 'agent', 'active')`,
    ).run(agentId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'adm@test.com', 'Admin', 'admin', 'active')`,
    ).run(adminId);
    db.prepare(
      `INSERT INTO asset (
        id, system_asset_id, name, category_id, unique_identifier,
        manufacturer, model, lifecycle_status, created_by
      ) VALUES (?, 'AST-001', 'Server', 'cat-asset-uncategorized', 'SN-001', 'Dell', 'R740', 'In Use', ?)`,
    ).run(assetActiveId, adminId);
    db.prepare(
      `INSERT INTO asset (
        id, system_asset_id, name, category_id, unique_identifier,
        manufacturer, model, lifecycle_status, created_by
      ) VALUES (?, 'AST-002', 'Old PC', 'cat-asset-uncategorized', 'SN-002', 'Dell', 'Optiplex', 'Retired', ?)`,
    ).run(assetRetiredId, adminId);
    setNormalApprovers(db, adminId, { userIds: [adminId], approvalThreshold: 1 });
  });

  after(() => {
    db.close();
    fs.rmSync(dbFile, { force: true });
  });

  it('standard change auto-approves on submit', () => {
    const created = createChangeRequest(db, { id: agentId, role: 'agent' }, {
      title: 'Patch Tuesday',
      description: 'Monthly patches',
      changeType: 'standard',
      reason: 'Security',
      plannedStart: '2026-06-01T09:00:00Z',
      plannedEnd: '2026-06-01T17:00:00Z',
    });
    assert.equal(created.status, 'DRAFT');
    const submitted = submitChangeRequest(db, { id: agentId, role: 'agent' }, created.id);
    assert.equal(submitted.status, 'APPROVED');
  });

  it('requires outcome notes to close', () => {
    const created = createChangeRequest(db, { id: agentId, role: 'agent' }, {
      title: 'Close me',
      description: 'x',
      changeType: 'standard',
      reason: 'r',
      plannedStart: '2026-06-01T09:00:00Z',
      plannedEnd: '2026-06-01T17:00:00Z',
    });
    submitChangeRequest(db, { id: agentId, role: 'agent' }, created.id);
    assert.throws(
      () => closeChangeRequest(db, { id: adminId, role: 'admin' }, created.id, '  '),
      (e) => e instanceof ValidationError,
    );
  });

  it('blocks linking retired assets', () => {
    const created = createChangeRequest(db, { id: agentId, role: 'agent' }, {
      title: 'Asset link',
      description: 'x',
      changeType: 'standard',
      reason: 'r',
      plannedStart: '2026-06-01T09:00:00Z',
      plannedEnd: '2026-06-01T17:00:00Z',
    });
    assert.throws(
      () => linkAssetToChangeRecord(
        db,
        { id: agentId, role: 'agent' },
        created.id,
        assetRetiredId,
      ),
      (e) => e instanceof ValidationError,
    );
    const linked = linkAssetToChangeRecord(
      db,
      { id: agentId, role: 'agent' },
      created.id,
      assetActiveId,
    );
    assert.equal(linked.linkedAssets.length, 1);
  });
});
