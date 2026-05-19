import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { ApolloServer } from '@apollo/server';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { runPendingMigrations } from '../db/migrate-lib.js';

const dbFile = path.join(os.tmpdir(), `user-mgmt-gql-${randomUUID()}.db`);
process.env.DB_PATH = dbFile;
process.env.SES_DISABLED = '1';
process.env.NODE_ENV = 'test';

const [{ typeDefs, resolvers }] = await Promise.all([import('./schema.js')]);

const LIST_USERS = `
  query Users {
    users(page: { page: 1, pageSize: 10 }) {
      totalCount
      items { id email role status }
    }
  }
`;

const REQUEST_RESET = `
  mutation RequestReset($email: String!) {
    requestPasswordReset(email: $email)
  }
`;

const CREATE_USER = `
  mutation CreateUser($input: CreateUserInput!) {
    createUser(input: $input) {
      id
      email
      role
      status
    }
  }
`;

const USER_BY_ID = `
  query UserById($id: ID!) {
    user(id: $id) {
      id
      email
      name
    }
  }
`;

describe('User management GraphQL', () => {
  /** @type {ApolloServer | null} */
  let server = null;
  let adminId = '';

  async function gql(user, doc, variables = {}) {
    assert.ok(server);
    const ctx = {};
    if (user !== undefined) ctx.user = user;
    const out = await server.executeOperation({ query: doc, variables }, { contextValue: ctx });
    const body = /** @type {any} */ (out.body);
    assert.equal(body.kind, 'single');
    return body.singleResult;
  }

  before(async () => {
    fs.rmSync(dbFile, { force: true });
    adminId = randomUUID();
    server = new ApolloServer({ typeDefs, resolvers });
    await server.start();

    const { getWriteDb } = await import('../db/pool.js');
    const db = getWriteDb();
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    db.prepare(`
      INSERT INTO users (id, email, password_hash, name, role, status)
      VALUES (?, 'admin-gql@test.com', NULL, 'GQL Admin', 'admin', 'active')
    `).run(adminId);
  });

  after(async () => {
    if (server) {
      await server.stop();
      server = null;
    }
    const { closeAll } = await import('../db/pool.js');
    closeAll();
    fs.rmSync(dbFile, { force: true });
  });

  it('denies users query for non-admin', async () => {
    const result = await gql({ sub: 'u1', role: 'user' }, LIST_USERS);
    assert.ok(result.errors?.length);
    assert.equal(result.errors?.[0].extensions?.code, 'FORBIDDEN');
  });

  it('allows admin directory query and public password reset', async () => {
    const listed = await gql({ sub: adminId, role: 'admin' }, LIST_USERS);
    assert.ifError(listed.errors);
    assert.ok(listed.data?.users?.totalCount >= 1);

    const reset = await gql(undefined, REQUEST_RESET, { email: 'admin-gql@test.com' });
    assert.ifError(reset.errors);
    assert.equal(reset.data?.requestPasswordReset, true);
  });

  it('allows a user to read their own profile', async () => {
    const userId = randomUUID();
    const { getWriteDb } = await import('../db/pool.js');
    const db = getWriteDb();
    db.prepare(`
      INSERT INTO users (id, email, password_hash, name, role, status)
      VALUES (?, 'self@test.com', NULL, 'Self User', 'user', 'active')
    `).run(userId);

    const own = await gql({ sub: userId, role: 'user' }, USER_BY_ID, { id: userId });
    assert.ifError(own.errors);
    assert.equal(own.data?.user?.email, 'self@test.com');

    const other = await gql({ sub: userId, role: 'user' }, USER_BY_ID, { id: adminId });
    assert.ok(other.errors?.length);
    assert.equal(other.errors?.[0].extensions?.code, 'FORBIDDEN');
  });

  it('admin can create a user', async () => {
    const email = `new-${randomUUID().slice(0, 8)}@test.com`;
    const created = await gql(
      { sub: adminId, role: 'admin' },
      CREATE_USER,
      {
        input: {
          name: 'New User',
          email,
          role: 'USER',
          password: 'Welcome123!',
        },
      },
    );
    assert.ifError(created.errors);
    assert.equal(created.data?.createUser?.email, email);
    assert.equal(created.data?.createUser?.role, 'USER');
  });
});
