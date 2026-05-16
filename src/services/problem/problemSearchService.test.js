import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { openDatabase } from '../../db/openDatabase.js';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import { createProblemRecord } from './problemRecordService.js';
import { searchProblemIds, tokenizeProblemQuery, buildProblemFtsClause } from './problemSearchService.js';

const dbFile = path.join(os.tmpdir(), `prob-fts-${randomUUID()}.db`);

describe('problemSearchService', () => {
  let db;
  let agentId;

  before(() => {
    fs.rmSync(dbFile, { force: true });
    db = openDatabase(dbFile);
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    db.prepare(
      `INSERT OR IGNORE INTO ticket_category (id, name, slug, is_active) VALUES ('cat-general', 'General', 'general', 1)`,
    ).run();
    agentId = randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'a@test.com', 'A', 'agent', 'active')`,
    ).run(agentId);
    createProblemRecord(db, { id: agentId, role: 'agent' }, {
      title: 'Database connection pool exhausted',
      description: 'Timeouts under peak load',
      categoryId: 'cat-general',
    });
    createProblemRecord(db, { id: agentId, role: 'agent' }, {
      title: 'Printer offline',
      description: 'Unrelated issue',
      categoryId: 'cat-general',
    });
  });

  after(() => {
    db.close();
    fs.rmSync(dbFile, { force: true });
  });

  it('builds AND fts clause', () => {
    const tokens = tokenizeProblemQuery('database pool');
    const clause = buildProblemFtsClause(tokens);
    assert.ok(clause?.includes('AND'));
  });

  it('finds problems by search term', () => {
    const result = searchProblemIds(db, { search: 'database pool', page: { page: 1, pageSize: 10 } });
    assert.ok(result.totalCount >= 1);
    assert.ok(result.ids.length >= 1);
  });
});
