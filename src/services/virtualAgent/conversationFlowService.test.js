import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'crypto';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import {
  createConversationFlow,
  listConversationFlows,
  setConversationFlowEnabled,
} from './conversationFlowService.js';

describe('conversationFlowService', () => {
  it('creates and lists flows', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    const adminId = randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'a@test.com', 'Admin', 'admin', 'active')`,
    ).run(adminId);

    const flow = createConversationFlow(db, adminId, {
      name: 'Password reset',
      intentKeywords: ['password', 'reset'],
      steps: [{ prompt: 'Need help?', response: 'Use the self-service portal.' }],
    });
    assert.equal(flow.steps.length, 1);
    assert.equal(listConversationFlows(db).length, 1);

    setConversationFlowEnabled(db, adminId, flow.id, false);
    assert.equal(listConversationFlows(db)[0].isEnabled, false);
  });
});
