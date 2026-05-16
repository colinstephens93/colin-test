import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { openDatabase } from '../../db/openDatabase.js';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import {
  createProblemRecord,
  transitionProblemStatus,
  linkTicketToProblem,
  mapTicketProblemLinksForGraphql,
} from './problemRecordService.js';
import { ForbiddenError, ValidationError } from '../../errors/index.js';

const dbFile = path.join(os.tmpdir(), `prob-svc-${randomUUID()}.db`);

describe('problemRecordService', () => {
  /** @type {import('node:sqlite').DatabaseSync} */
  let db;
  let agentId;
  let adminId;
  let categoryId;
  let ticketId;

  before(() => {
    fs.rmSync(dbFile, { force: true });
    db = openDatabase(dbFile);
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    agentId = randomUUID();
    adminId = randomUUID();
    categoryId = 'cat-general';
    db.prepare(
      `INSERT OR IGNORE INTO ticket_category (id, name, slug, is_active) VALUES (?, 'General', 'general', 1)`,
    ).run(categoryId);
    ticketId = randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'ag@test.com', 'Ag', 'agent', 'active')`,
    ).run(agentId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'adm@test.com', 'Adm', 'admin', 'active')`,
    ).run(adminId);
    db.prepare(
      `INSERT INTO ticket (id, public_number, title, description, submitter_ref, status_id, priority_id)
       VALUES (?, 'TKT-9999', 'Linked ticket', 'desc', ?, 1, 3)`,
    ).run(ticketId, agentId);
  });

  after(() => {
    db.close();
    fs.rmSync(dbFile, { force: true });
  });

  it('creates problem with PRB number', () => {
    const p = createProblemRecord(db, { id: agentId, role: 'agent' }, {
      title: 'VPN outage',
      description: 'Many users affected',
      categoryId,
    });
    assert.match(p.publicNumber, /^PRB-/);
    assert.equal(p.status, 'OPEN');
  });

  it('transitions to known error with root cause', () => {
    const p = createProblemRecord(db, { id: agentId, role: 'agent' }, {
      title: 'Email delay',
      description: 'Queue backlog',
      categoryId,
    });
    transitionProblemStatus(db, { id: agentId, role: 'agent' }, p.id, 'Under Investigation', {});
    const known = transitionProblemStatus(db, { id: agentId, role: 'agent' }, p.id, 'Known Error', {
      rootCause: 'SMTP relay saturated',
    });
    assert.equal(known.status, 'KNOWN_ERROR');
    assert.equal(known.rootCause, 'SMTP relay saturated');
  });

  it('blocks update when resolved', () => {
    const p = createProblemRecord(db, { id: agentId, role: 'agent' }, {
      title: 'Read only',
      description: 'x',
      categoryId,
    });
    transitionProblemStatus(db, { id: agentId, role: 'agent' }, p.id, 'Under Investigation', {});
    transitionProblemStatus(db, { id: agentId, role: 'agent' }, p.id, 'Resolved', {
      resolutionDescription: 'Patched relay',
    });
    assert.throws(
      () => transitionProblemStatus(db, { id: agentId, role: 'agent' }, p.id, 'Known Error', {
        rootCause: 'late',
      }),
      (e) => e instanceof ForbiddenError,
    );
  });

  it('links ticket and exposes workaround on ticket query', () => {
    const p = createProblemRecord(db, { id: agentId, role: 'agent' }, {
      title: 'WiFi',
      description: 'Intermittent',
      categoryId,
    });
    db.prepare(`UPDATE problem_record SET workaround = ? WHERE id = ?`).run('Use wired dock', p.id);
    linkTicketToProblem(db, { id: agentId, role: 'agent' }, p.id, ticketId);
    const links = mapTicketProblemLinksForGraphql(db, ticketId);
    assert.equal(links.length, 1);
    assert.equal(links[0].workaround, 'Use wired dock');
  });

  it('requires resolution description for resolved', () => {
    const p = createProblemRecord(db, { id: agentId, role: 'agent' }, {
      title: 'Gate',
      description: 'x',
      categoryId,
    });
    transitionProblemStatus(db, { id: agentId, role: 'agent' }, p.id, 'Under Investigation', {});
    assert.throws(
      () => transitionProblemStatus(db, { id: agentId, role: 'agent' }, p.id, 'Resolved', {}),
      (e) => e instanceof ValidationError,
    );
  });
});
