import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import { Events } from '../../constants/notificationEvents.js';
import { dispatchNotification } from './dispatcher.js';

const dbFile = path.join(os.tmpdir(), `notif-dispatch-${randomUUID()}.db`);
process.env.DB_PATH = dbFile;
process.env.SES_DISABLED = '1';

describe('notification dispatcher', () => {
  let db;
  let submitterId;
  let agentId;

  before(async () => {
    fs.rmSync(dbFile, { force: true });
    const { getWriteDb } = await import('../../db/pool.js');
    db = getWriteDb();
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    submitterId = randomUUID();
    agentId = randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'sub@test.com', 'Sub', 'user', 'active')`,
    ).run(submitterId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'ag@test.com', 'Agent', 'agent', 'active')`,
    ).run(agentId);
  });

  after(async () => {
    const { closeAll } = await import('../../db/pool.js');
    closeAll();
    fs.rmSync(dbFile, { force: true });
  });

  it('persists in-app notification for ticket.created', () => {
    const ticketId = randomUUID();
    dispatchNotification(Events.TICKET_CREATED, {
      ticketId,
      publicNumber: 'TKT-100',
      submitterId,
      title: 'Help',
    });

    const row = db.prepare(
      `SELECT * FROM notification WHERE user_id = ? AND event_type = ?`,
    ).get(submitterId, Events.TICKET_CREATED);
    assert.ok(row);
    assert.match(row.summary, /TKT-100/);
  });

  it('notifies assignee on ticket.assigned', () => {
    const ticketId = randomUUID();
    dispatchNotification(Events.TICKET_ASSIGNED, {
      ticketId,
      publicNumber: 'TKT-101',
      assignedTo: agentId,
      title: 'VPN',
      priority: 'HIGH',
    });

    const row = db.prepare(
      `SELECT 1 FROM notification WHERE user_id = ? AND event_type = ?`,
    ).get(agentId, Events.TICKET_ASSIGNED);
    assert.ok(row);
  });
});
