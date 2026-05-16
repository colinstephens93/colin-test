import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { ApolloServer } from '@apollo/server';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { runPendingMigrations } from '../db/migrate-lib.js';

const dbFile = path.join(os.tmpdir(), `asset-gql-${randomUUID()}.db`);
process.env.DB_PATH = dbFile;
process.env.SES_DISABLED = '1';

const [{ typeDefs, resolvers }] = await Promise.all([import('./schema.js')]);

const CREATE = `
  mutation CreateAsset($input: CreateAssetInput!) {
    createAsset(input: $input) {
      asset { id systemAssetId name }
      duplicateWarning
    }
  }
`;

const LIST = `
  query Assets {
    assets(page: { page: 1, pageSize: 10 }) {
      totalCount
      items { id name }
    }
  }
`;

describe('Asset GraphQL', () => {
  let server;
  let adminId;
  let userId;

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
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'adm-gql@test.com', 'Admin', 'admin', 'active')`,
    ).run(adminId);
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

  it('user role cannot list assets', async () => {
    const res = await gql({ sub: userId, role: 'user' }, LIST);
    assert.ok(res.errors?.length);
    assert.equal(res.errors?.[0].extensions?.code, 'FORBIDDEN');
  });

  it('admin can create asset', async () => {
    const res = await gql(
      { sub: adminId, role: 'admin' },
      CREATE,
      {
        input: {
          name: 'GQL Asset',
          categoryId: 'cat-asset-uncategorized',
          uniqueIdentifier: 'GQL-1',
          manufacturer: 'Acme',
          model: 'X1',
          lifecycleStatus: 'IN_STOCK',
        },
      },
    );
    assert.ifError(res.errors);
    assert.match(res.data?.createAsset?.asset?.systemAssetId ?? '', /^AST-/);
  });
});
