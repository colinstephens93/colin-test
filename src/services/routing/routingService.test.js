import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'crypto';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import { applyRouting } from './routingService.js';
import { createRoutingRule } from './routingRuleService.js';

describe('routingService', () => {
  function seedTicket(db, submitterId) {
    const ticketId = randomUUID();
    const statusId = db.prepare(`SELECT id FROM ticket_status WHERE code = 'OPEN'`).get().id;
    const priorityId = db.prepare(`SELECT id FROM ticket_priority WHERE code = 'MEDIUM'`).get().id;
    db.prepare(
      `INSERT INTO ticket (id, public_number, title, description, submitter_ref, status_id, priority_id)
       VALUES (?, 'HD-1', 'VPN issue', 'Cannot connect', ?, ?, ?)`,
    ).run(ticketId, submitterId, statusId, priorityId);
    return ticketId;
  }

  it('assigns agent when rule has assignee', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    const adminId = randomUUID();
    const agentId = randomUUID();
    const submitterId = randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'u@test.com', 'U', 'user', 'active')`,
    ).run(submitterId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'a@test.com', 'A', 'agent', 'active')`,
    ).run(agentId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'adm@test.com', 'Adm', 'admin', 'active')`,
    ).run(adminId);
    db.prepare(`INSERT INTO ticket_category (id, name, slug) VALUES ('c-net', 'Network', 'net')`).run();
    createRoutingRule(db, adminId, { categoryId: 'c-net', assigneeId: agentId });

    const ticketId = seedTicket(db, submitterId);
    db.prepare(`UPDATE ticket SET category_id = 'c-net' WHERE id = ?`).run(ticketId);

    const result = applyRouting(db, ticketId, 'c-net');
    assert.equal(result.assignedTo, agentId);
    const row = db.prepare('SELECT assigned_to FROM ticket WHERE id = ?').get(ticketId);
    assert.equal(row.assigned_to, agentId);
    const audit = db
      .prepare(`SELECT action FROM audit_entries WHERE entity_id = ? AND action = 'ticket_routed'`)
      .get(ticketId);
    assert.ok(audit);
  });

  it('records team name without assigning agent', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    const adminId = randomUUID();
    const submitterId = randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'u2@test.com', 'U', 'user', 'active')`,
    ).run(submitterId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'adm@test.com', 'Adm', 'admin', 'active')`,
    ).run(adminId);
    db.prepare(`INSERT INTO ticket_category (id, name, slug) VALUES ('c-net', 'Network', 'net')`).run();
    createRoutingRule(db, adminId, { categoryId: 'c-net', teamName: 'Network Team' });

    const ticketId = seedTicket(db, submitterId);
    applyRouting(db, ticketId, 'c-net');
    const row = db.prepare('SELECT assigned_to, routed_team_name FROM ticket WHERE id = ?').get(ticketId);
    assert.equal(row.assigned_to, null);
    assert.equal(row.routed_team_name, 'Network Team');
  });
});
