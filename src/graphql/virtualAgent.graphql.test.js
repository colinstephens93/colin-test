import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { ApolloServer } from '@apollo/server';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { runPendingMigrations } from '../db/migrate-lib.js';

const dbFile = path.join(os.tmpdir(), `va-gql-${randomUUID()}.db`);
process.env.DB_PATH = dbFile;

const [{ typeDefs, resolvers }] = await Promise.all([import('./schema.js')]);

const START = `mutation { startVirtualAgentSession { id transcript { role text } } }`;
const MSG = `
  mutation Msg($sessionId: ID!, $text: String!) {
    virtualAgentMessage(sessionId: $sessionId, text: $text) {
      answer
      flowComplete
      session { id outcome }
    }
  }
`;
const ESCALATE = `
  mutation Esc($sessionId: ID!) {
    prepareVirtualAgentEscalation(sessionId: $sessionId) {
      suggestedTicket { title description }
      session { outcome endedAt }
    }
  }
`;
const FLOWS = `query { conversationFlows { id name } }`;

describe('Virtual agent GraphQL', () => {
  let server = null;
  let adminId = '';
  let userId = '';

  async function gql(user, doc, variables = {}) {
    const out = await server.executeOperation(
      { query: doc, variables },
      { contextValue: user ? { user } : {} },
    );
    const body = /** @type {any} */ (out.body);
    assert.equal(body.kind, 'single');
    return body.singleResult;
  }

  before(async () => {
    fs.rmSync(dbFile, { force: true });
    adminId = randomUUID();
    userId = randomUUID();
    server = new ApolloServer({ typeDefs, resolvers });
    await server.start();
    const { getWriteDb } = await import('../db/pool.js');
    const db = getWriteDb();
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'adm-va@test.com', 'Admin', 'admin', 'active')`,
    ).run(adminId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'u-va@test.com', 'User', 'user', 'active')`,
    ).run(userId);
    await gql(
      { sub: adminId, role: 'admin' },
      `mutation {
        createConversationFlow(input: {
          name: "Test flow"
          intentKeywords: ["vpn down"]
          steps: [{ prompt: "?", response: "Restart VPN client." }]
        }) { id }
      }`,
    );
  });

  after(async () => {
    if (server) await server.stop();
    const { closeAll } = await import('../db/pool.js');
    closeAll();
    fs.rmSync(dbFile, { force: true });
  });

  it('denies conversationFlows for end users', async () => {
    const result = await gql({ sub: userId, role: 'user' }, FLOWS);
    assert.ok(result.errors?.length);
  });

  it('session start, flow message, and escalation draft', async () => {
    const started = await gql({ sub: userId, role: 'user' }, START);
    const sessionId = started.data?.startVirtualAgentSession?.id;
    assert.ok(sessionId);

    const msg = await gql(
      { sub: userId, role: 'user' },
      MSG,
      { sessionId, text: 'my vpn down' },
    );
    assert.match(msg.data?.virtualAgentMessage?.answer ?? '', /VPN/i);

    const esc = await gql({ sub: userId, role: 'user' }, ESCALATE, { sessionId });
    assert.equal(esc.data?.prepareVirtualAgentEscalation?.session?.outcome, 'ESCALATED');
    assert.ok(esc.data?.prepareVirtualAgentEscalation?.suggestedTicket?.title);
  });
});
