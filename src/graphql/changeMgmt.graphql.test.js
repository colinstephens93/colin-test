import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { ApolloServer } from '@apollo/server';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { runPendingMigrations } from '../db/migrate-lib.js';

const dbFile = path.join(os.tmpdir(), `chg-gql-${randomUUID()}.db`);
process.env.DB_PATH = dbFile;

const [{ typeDefs, resolvers }] = await Promise.all([import('./schema.js')]);

const LIST = `
  query Changes {
    changeRequests(page: { page: 1, pageSize: 10 }) {
      totalCount
      items { id publicNumber status }
    }
  }
`;

const CREATE = `
  mutation CreateChange($input: CreateChangeRequestInput!) {
    createChangeRequest(input: $input) {
      id
      publicNumber
      status
      changeType
    }
  }
`;

describe('Change management GraphQL', () => {
  let server = null;
  let agentId = '';
  let userId = '';

  async function gql(user, doc, variables = {}) {
    const ctx = user !== undefined ? { user } : {};
    const out = await server.executeOperation({ query: doc, variables }, { contextValue: ctx });
    const body = /** @type {any} */ (out.body);
    assert.equal(body.kind, 'single');
    return body.singleResult;
  }

  before(async () => {
    fs.rmSync(dbFile, { force: true });
    agentId = randomUUID();
    userId = randomUUID();
    server = new ApolloServer({ typeDefs, resolvers });
    await server.start();
    const { getWriteDb } = await import('../db/pool.js');
    const db = getWriteDb();
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'ag-gql@test.com', 'Agent', 'agent', 'active')`,
    ).run(agentId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'u-gql@test.com', 'User', 'user', 'active')`,
    ).run(userId);
  });

  after(async () => {
    if (server) await server.stop();
    const { closeAll } = await import('../db/pool.js');
    closeAll();
    fs.rmSync(dbFile, { force: true });
  });

  it('denies list for end-user role', async () => {
    const result = await gql({ sub: userId, role: 'user' }, LIST);
    assert.ok(result.errors?.length);
    assert.equal(result.errors?.[0].extensions?.code, 'FORBIDDEN');
  });

  it('agent can create and list changes', async () => {
    const created = await gql(
      { sub: agentId, role: 'agent' },
      CREATE,
      {
        input: {
          title: 'GQL Change',
          description: 'Via test',
          changeType: 'STANDARD',
          reason: 'Testing',
          plannedStart: '2026-07-01T10:00:00Z',
          plannedEnd: '2026-07-01T18:00:00Z',
        },
      },
    );
    assert.ifError(created.errors);
    assert.match(created.data?.createChangeRequest?.publicNumber ?? '', /^CHG-/);

    const listed = await gql({ sub: agentId, role: 'agent' }, LIST);
    assert.ifError(listed.errors);
    assert.ok(listed.data?.changeRequests?.totalCount >= 1);
  });
});
