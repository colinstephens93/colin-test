import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'crypto';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import { createConversationFlow } from './conversationFlowService.js';
import { startVirtualAgentSession } from './virtualAgentSessionService.js';
import { handleVirtualAgentMessage } from './virtualAgentOrchestrator.js';

function mockLlm() {
  return {
    async embed() {
      return new Float32Array(8);
    },
    async generate() {
      return { content: 'RAG fallback answer from KB.' };
    },
  };
}

describe('virtualAgentOrchestrator', () => {
  it('runs scripted flow before RAG', async () => {
    const db = new DatabaseSync(':memory:');
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    const adminId = randomUUID();
    const userId = randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'adm@test.com', 'Adm', 'admin', 'active')`,
    ).run(adminId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'u@test.com', 'User', 'user', 'active')`,
    ).run(userId);

    createConversationFlow(db, adminId, {
      name: 'Password reset',
      intentKeywords: ['password reset'],
      steps: [
        { prompt: 'Step 1', response: 'Visit the portal to reset your password.' },
        { prompt: 'Step 2', response: 'Confirm via MFA.' },
      ],
    });

    const session = startVirtualAgentSession(db, userId);
    const r1 = await handleVirtualAgentMessage(
      db,
      mockLlm(),
      session.id,
      'I need a password reset',
    );
    assert.match(r1.answer, /portal/i);
    assert.equal(r1.activeFlow?.name, 'Password reset');

    const r2 = await handleVirtualAgentMessage(db, mockLlm(), session.id, 'ok');
    assert.match(r2.answer, /MFA/i);
  });
});
