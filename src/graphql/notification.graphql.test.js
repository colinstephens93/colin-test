import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { ApolloServer } from '@apollo/server';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { runPendingMigrations } from '../db/migrate-lib.js';
import { Events } from '../constants/notificationEvents.js';
import { dispatchNotification } from '../services/notification/dispatcher.js';

const dbFile = path.join(os.tmpdir(), `notif-gql-${randomUUID()}.db`);
process.env.DB_PATH = dbFile;
process.env.SES_DISABLED = '1';

const [{ typeDefs, resolvers }] = await Promise.all([import('./schema.js')]);

const LIST = `
  query Notifications($filter: NotificationFilterInput, $page: PaginationInput) {
    notifications(filter: $filter, page: $page) {
      totalCount
      items { id summary isRead eventType }
    }
  }
`;

const MARK_ALL = `mutation { markAllNotificationsRead }`;

describe('Notification GraphQL', () => {
  let server;
  let userId;
  let otherId;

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
    userId = randomUUID();
    otherId = randomUUID();
    server = new ApolloServer({ typeDefs, resolvers });
    await server.start();
    const { getWriteDb } = await import('../db/pool.js');
    const db = getWriteDb();
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'me@test.com', 'Me', 'user', 'active')`,
    ).run(userId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'other@test.com', 'Other', 'user', 'active')`,
    ).run(otherId);

    dispatchNotification(Events.TICKET_CREATED, {
      ticketId: randomUUID(),
      publicNumber: 'TKT-500',
      submitterId: userId,
      title: 'Mine',
    });
    dispatchNotification(Events.TICKET_CREATED, {
      ticketId: randomUUID(),
      publicNumber: 'TKT-501',
      submitterId: otherId,
      title: 'Theirs',
    });
  });

  after(async () => {
    if (server) await server.stop();
    const { closeAll } = await import('../db/pool.js');
    closeAll();
    fs.rmSync(dbFile, { force: true });
  });

  it('returns only caller notifications', async () => {
    const res = await gql({ sub: userId, role: 'user' }, LIST, { page: { page: 1, pageSize: 10 } });
    assert.ifError(res.errors);
    assert.equal(res.data?.notifications?.totalCount, 1);
    assert.match(res.data?.notifications?.items?.[0]?.summary ?? '', /TKT-500/);
  });

  it('markAllNotificationsRead clears unread', async () => {
    const marked = await gql({ sub: userId, role: 'user' }, MARK_ALL);
    assert.ifError(marked.errors);
    assert.equal(marked.data?.markAllNotificationsRead, true);

    const res = await gql(
      { sub: userId, role: 'user' },
      LIST,
      { filter: { read: false }, page: { page: 1, pageSize: 10 } },
    );
    assert.ifError(res.errors);
    assert.equal(res.data?.notifications?.totalCount, 0);
  });
});
