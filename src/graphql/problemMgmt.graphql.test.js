import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { ApolloServer } from '@apollo/server';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { runPendingMigrations } from '../db/migrate-lib.js';

const dbFile = path.join(os.tmpdir(), `prob-gql-${randomUUID()}.db`);
process.env.DB_PATH = dbFile;

const [{ typeDefs, resolvers }] = await Promise.all([import('./schema.js')]);

const LIST = `
  query Problems {
    problemRecords(page: { page: 1, pageSize: 10 }) {
      totalCount
      items { id publicNumber status }
    }
  }
`;

const CREATE = `
  mutation CreateProblem($input: CreateProblemRecordInput!) {
    createProblemRecord(input: $input) {
      id
      publicNumber
      status
    }
  }
`;

describe('Problem management GraphQL', () => {
  let server = null;
  let agentId = '';
  let readOnlyId = '';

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
    readOnlyId = randomUUID();
    server = new ApolloServer({ typeDefs, resolvers });
    await server.start();
    const { getWriteDb } = await import('../db/pool.js');
    const db = getWriteDb();
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    db.prepare(
      `INSERT OR IGNORE INTO ticket_category (id, name, slug, is_active) VALUES ('cat-general', 'General', 'general', 1)`,
    ).run();
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'ag@test.com', 'Ag', 'agent', 'active')`,
    ).run(agentId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'ro@test.com', 'RO', 'read_only', 'active')`,
    ).run(readOnlyId);
  });

  after(async () => {
    if (server) await server.stop();
    const { closeAll } = await import('../db/pool.js');
    closeAll();
    fs.rmSync(dbFile, { force: true });
  });

  it('read_only can list but not create', async () => {
    const listed = await gql({ sub: readOnlyId, role: 'read_only' }, LIST);
    assert.ifError(listed.errors);

    const created = await gql(
      { sub: readOnlyId, role: 'read_only' },
      CREATE,
      { input: { title: 'X', description: 'Y', categoryId: 'cat-general' } },
    );
    assert.ok(created.errors?.length);
    assert.equal(created.errors?.[0].extensions?.code, 'FORBIDDEN');
  });

  it('agent can create problem', async () => {
    const created = await gql(
      { sub: agentId, role: 'agent' },
      CREATE,
      { input: { title: 'GQL Problem', description: 'From test', categoryId: 'cat-general' } },
    );
    assert.ifError(created.errors);
    assert.match(created.data?.createProblemRecord?.publicNumber ?? '', /^PRB-/);
  });
});
