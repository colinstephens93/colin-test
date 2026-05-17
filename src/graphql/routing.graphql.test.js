import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { ApolloServer } from '@apollo/server';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { runPendingMigrations } from '../db/migrate-lib.js';

const dbFile = path.join(os.tmpdir(), `routing-gql-${randomUUID()}.db`);
process.env.DB_PATH = dbFile;

const [{ typeDefs, resolvers }] = await Promise.all([import('./schema.js')]);

const LIST = `
  query Rules {
    routingRules {
      id
      isEnabled
      category { id name }
      assignee { id email }
      teamName
    }
  }
`;

const CREATE = `
  mutation CreateRule($input: CreateRoutingRuleInput!) {
    createRoutingRule(input: $input) {
      id
      category { id }
      assignee { id }
    }
  }
`;

describe('Routing rules GraphQL', () => {
  let server = null;
  let adminId = '';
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
    adminId = randomUUID();
    agentId = randomUUID();
    userId = randomUUID();
    server = new ApolloServer({ typeDefs, resolvers });
    await server.start();
    const { getWriteDb } = await import('../db/pool.js');
    const db = getWriteDb();
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'adm-r@test.com', 'Admin', 'admin', 'active')`,
    ).run(adminId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'ag-r@test.com', 'Agent', 'agent', 'active')`,
    ).run(agentId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'u-r@test.com', 'User', 'user', 'active')`,
    ).run(userId);
    db.prepare(`INSERT INTO ticket_category (id, name, slug) VALUES ('cat-gql', 'General', 'general')`).run();
  });

  after(async () => {
    if (server) await server.stop();
    const { closeAll } = await import('../db/pool.js');
    closeAll();
    fs.rmSync(dbFile, { force: true });
  });

  it('denies routingRules for non-admin', async () => {
    const result = await gql({ sub: agentId, role: 'agent' }, LIST);
    assert.ok(result.errors?.length);
    assert.equal(result.errors?.[0].extensions?.code, 'FORBIDDEN');
  });

  it('admin can create and list routing rules', async () => {
    const created = await gql(
      { sub: adminId, role: 'admin' },
      CREATE,
      { input: { categoryId: 'cat-gql', assigneeId: agentId } },
    );
    assert.ok(created.data?.createRoutingRule?.id);

    const listed = await gql({ sub: adminId, role: 'admin' }, LIST);
    assert.equal(listed.data?.routingRules?.length, 1);
    assert.equal(listed.data?.routingRules?.[0]?.assignee?.id, agentId);
  });
});
