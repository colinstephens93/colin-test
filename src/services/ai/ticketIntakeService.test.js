import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'crypto';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import { runPostCreateClassificationAndRouting } from './ticketIntakeService.js';
import { createRoutingRule } from '../routing/routingRuleService.js';

function mockLlm(json) {
  return {
    async embed() {
      return new Float32Array(8);
    },
    async generate() {
      return { content: json };
    },
  };
}

describe('ticketIntakeService', () => {
  function setup() {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    const submitterId = randomUUID();
    const adminId = randomUUID();
    const agentId = randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'u@test.com', 'User', 'user', 'active')`,
    ).run(submitterId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'adm@test.com', 'Adm', 'admin', 'active')`,
    ).run(adminId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'ag@test.com', 'Agent', 'agent', 'active')`,
    ).run(agentId);
    db.prepare(`INSERT INTO ticket_category (id, name, slug) VALUES ('c-soft', 'Software', 'sw')`).run();
    createRoutingRule(db, adminId, { categoryId: 'c-soft', assigneeId: agentId });

    const statusId = db.prepare(`SELECT id FROM ticket_status WHERE code = 'OPEN'`).get().id;
    const priorityId = db.prepare(`SELECT id FROM ticket_priority WHERE code = 'MEDIUM'`).get().id;
    const ticketId = randomUUID();
    db.prepare(
      `INSERT INTO ticket (id, public_number, title, description, submitter_ref, status_id, priority_id)
       VALUES (?, 'HD-9', 'Outlook crash', 'App will not start', ?, ?, ?)`,
    ).run(ticketId, submitterId, statusId, priorityId);
    return { db, ticketId, agentId };
  }

  it('auto-assigns category and routes when confidence is high', async () => {
    const { db, ticketId, agentId } = setup();
    const llm = mockLlm(
      '{"categoryId":"c-soft","categoryName":"Software","confidence":0.92,"suggestedPriority":"HIGH","suggestedPriorityConfidence":0.8}',
    );
    await runPostCreateClassificationAndRouting(db, llm, ticketId, {
      title: 'Outlook crash',
      description: 'App will not start',
    });
    const row = db
      .prepare(
        `SELECT category_id, assigned_to, needs_manual_triage,
                asp.code AS suggested_priority
         FROM ticket t
         LEFT JOIN ticket_priority asp ON asp.id = t.ai_suggested_priority_id
         WHERE t.id = ?`,
      )
      .get(ticketId);
    assert.equal(row.category_id, 'c-soft');
    assert.equal(row.assigned_to, agentId);
    assert.equal(row.needs_manual_triage, 0);
    assert.equal(row.suggested_priority, 'HIGH');
  });

  it('flags manual triage when confidence is low', async () => {
    const { db, ticketId } = setup();
    const llm = mockLlm(
      '{"categoryId":"c-soft","categoryName":"Software","confidence":0.4,"suggestedPriority":"LOW","suggestedPriorityConfidence":0.5}',
    );
    await runPostCreateClassificationAndRouting(db, llm, ticketId, {
      title: 'Unclear issue',
      description: 'help',
    });
    const row = db.prepare('SELECT category_id, needs_manual_triage FROM ticket WHERE id = ?').get(ticketId);
    assert.equal(row.category_id, null);
    assert.equal(row.needs_manual_triage, 1);
  });
});
