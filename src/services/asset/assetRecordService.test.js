import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import { createAsset, deleteAsset, listAssets } from './assetRecordService.js';
import { assignAsset } from './assetAssignmentService.js';
import { linkAssetToTicket } from './assetLinkService.js';

const dbFile = path.join(os.tmpdir(), `asset-rec-${randomUUID()}.db`);
process.env.DB_PATH = dbFile;
process.env.SES_DISABLED = '1';

describe('assetRecordService', () => {
  let db;
  let adminId;
  let agentId;
  let ticketId;

  before(async () => {
    fs.rmSync(dbFile, { force: true });
    const { getWriteDb } = await import('../../db/pool.js');
    db = getWriteDb();
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    adminId = randomUUID();
    agentId = randomUUID();
    ticketId = randomUUID();
    const openStatus = db.prepare(`SELECT id FROM ticket_status WHERE code = 'OPEN'`).get().id;
    const medPri = db.prepare(`SELECT id FROM ticket_priority WHERE code = 'MEDIUM'`).get().id;
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'adm-a@test.com', 'Admin', 'admin', 'active')`,
    ).run(adminId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'ag-a@test.com', 'Agent', 'agent', 'active')`,
    ).run(agentId);
    db.prepare(
      `INSERT INTO ticket_category (id, name, slug, is_active) VALUES ('cat-t', 'General', 'general', 1)`,
    ).run();
    db.prepare(
      `INSERT INTO ticket (id, public_number, title, description, submitter_ref, status_id, priority_id, category_id)
       VALUES (?, 'TKT-A1', 'T', 'd', ?, ?, ?, 'cat-t')`,
    ).run(ticketId, adminId, openStatus, medPri);
  });

  after(async () => {
    const { closeAll } = await import('../../db/pool.js');
    closeAll();
    fs.rmSync(dbFile, { force: true });
  });

  it('creates asset with system id and duplicate warning', () => {
    const first = createAsset(db, adminId, {
      name: 'Laptop',
      categoryId: 'cat-asset-uncategorized',
      uniqueIdentifier: 'TAG-100',
      manufacturer: 'Lenovo',
      model: 'T14',
      lifecycleStatus: 'IN_STOCK',
    });
    assert.match(first.asset.systemAssetId, /^AST-/);
    assert.ifError(first.duplicateWarning);

    const second = createAsset(db, adminId, {
      name: 'Laptop 2',
      categoryId: 'cat-asset-uncategorized',
      uniqueIdentifier: 'TAG-100',
      manufacturer: 'Lenovo',
      model: 'T14',
      lifecycleStatus: 'IN_STOCK',
    });
    assert.ok(second.duplicateWarning);
  });

  it('assigns and links to ticket', () => {
    const { asset } = createAsset(db, adminId, {
      name: 'Monitor',
      categoryId: 'cat-asset-uncategorized',
      uniqueIdentifier: 'TAG-200',
      manufacturer: 'Dell',
      model: 'U2720',
      lifecycleStatus: 'IN_STOCK',
    });
    assignAsset(db, adminId, asset.id, { userId: agentId });
    linkAssetToTicket(db, { id: agentId, role: 'agent' }, ticketId, asset.id);
    const listed = listAssets(db, {
      filter: { assignedUserId: agentId },
    });
    assert.ok(listed.items.some((a) => a.id === asset.id));
    assert.equal(listed.items[0].linkedTickets.length, 1);
  });

  it('soft deletes asset', () => {
    const { asset } = createAsset(db, adminId, {
      name: 'To Delete',
      categoryId: 'cat-asset-uncategorized',
      uniqueIdentifier: 'TAG-300',
      manufacturer: 'HP',
      model: 'X',
      lifecycleStatus: 'IN_STOCK',
    });
    deleteAsset(db, adminId, asset.id);
    const active = listAssets(db, {});
    assert.ok(!active.items.some((a) => a.id === asset.id));
  });
});
