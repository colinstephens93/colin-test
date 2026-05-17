import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'crypto';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import {
  createRoutingRule,
  deleteRoutingRule,
  listRoutingRules,
  setRoutingRuleEnabled,
  updateRoutingRule,
} from './routingRuleService.js';

describe('routingRuleService', () => {
  function setup() {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    const adminId = randomUUID();
    const agentId = randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'admin@test.com', 'Admin', 'admin', 'active')`,
    ).run(adminId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'agent@test.com', 'Agent', 'agent', 'active')`,
    ).run(agentId);
    db.prepare(`INSERT INTO ticket_category (id, name, slug) VALUES ('c1', 'Hardware', 'hw')`).run();
    db.prepare(`INSERT INTO ticket_category (id, name, slug) VALUES ('c2', 'Software', 'sw')`).run();
    return { db, adminId, agentId };
  }

  it('creates and lists routing rules', () => {
    const { db, adminId, agentId } = setup();
    const rule = createRoutingRule(db, adminId, {
      categoryId: 'c1',
      assigneeId: agentId,
    });
    assert.equal(rule.category.id, 'c1');
    assert.equal(rule.assignee.id, agentId);
    assert.equal(listRoutingRules(db).length, 1);
  });

  it('rejects duplicate category rules', () => {
    const { db, adminId, agentId } = setup();
    createRoutingRule(db, adminId, { categoryId: 'c1', assigneeId: agentId });
    assert.throws(
      () => createRoutingRule(db, adminId, { categoryId: 'c1', teamName: 'Network Team' }),
      /already exists/i,
    );
  });

  it('updates, disables, and deletes', () => {
    const { db, adminId, agentId } = setup();
    const created = createRoutingRule(db, adminId, { categoryId: 'c2', assigneeId: agentId });
    const updated = updateRoutingRule(db, adminId, created.id, { teamName: 'Apps Team', assigneeId: null });
    assert.equal(updated.teamName, 'Apps Team');
    assert.equal(updated.assignee, null);

    const disabled = setRoutingRuleEnabled(db, adminId, created.id, false);
    assert.equal(disabled.isEnabled, false);

    assert.equal(deleteRoutingRule(db, adminId, created.id), true);
    assert.equal(listRoutingRules(db).length, 0);
  });
});
