import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import {
  createNotification,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from './notificationRecordService.js';
import { Events } from '../../constants/notificationEvents.js';

const dbFile = path.join(os.tmpdir(), `notif-rec-${randomUUID()}.db`);
process.env.DB_PATH = dbFile;

describe('notificationRecordService', () => {
  let db;
  let userId;

  before(async () => {
    fs.rmSync(dbFile, { force: true });
    const { getWriteDb } = await import('../../db/pool.js');
    db = getWriteDb();
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    userId = randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'n@test.com', 'Notifier', 'user', 'active')`,
    ).run(userId);
  });

  after(async () => {
    const { closeAll } = await import('../../db/pool.js');
    closeAll();
    fs.rmSync(dbFile, { force: true });
  });

  it('creates and lists notifications', () => {
    createNotification(db, {
      userId,
      eventType: Events.TICKET_CREATED,
      summary: 'Test notification',
      entityId: 't1',
      entityType: 'Ticket',
      recordLink: 'http://localhost/tickets/t1',
    });

    const page = listNotifications(db, userId, {});
    assert.equal(page.totalCount, 1);
    assert.equal(page.items[0].isRead, false);
  });

  it('marks one and all read', () => {
    const n = createNotification(db, {
      userId,
      eventType: Events.TICKET_ASSIGNED,
      summary: 'Assigned',
      entityId: null,
      entityType: null,
      recordLink: null,
    });
    markNotificationRead(db, userId, n.id);
    assert.equal(listNotifications(db, userId, { read: true }).totalCount, 1);

    createNotification(db, {
      userId,
      eventType: Events.TICKET_CLOSED,
      summary: 'Closed',
      entityId: null,
      entityType: null,
      recordLink: null,
    });
    markAllNotificationsRead(db, userId);
    assert.equal(listNotifications(db, userId, { read: false }).totalCount, 0);
  });
});
