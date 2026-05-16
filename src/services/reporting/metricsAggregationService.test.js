import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { runPendingMigrations } from '../../db/migrate-lib.js';
import {
  dashboardMetrics,
  ticketVolumeReport,
  slaPerformanceReport,
  agentPerformanceReport,
  qualityReport,
  kbUsageReport,
} from './metricsAggregationService.js';

const dbFile = path.join(os.tmpdir(), `report-metrics-${randomUUID()}.db`);
process.env.DB_PATH = dbFile;

describe('metricsAggregationService', () => {
  let db;
  let openStatusId;
  let closedStatusId;
  let mediumPriorityId;
  let categoryId;
  let agentId;

  before(async () => {
    fs.rmSync(dbFile, { force: true });
    const { getWriteDb } = await import('../../db/pool.js');
    db = getWriteDb();
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);

    openStatusId = db.prepare(`SELECT id FROM ticket_status WHERE code = 'OPEN'`).get().id;
    closedStatusId = db.prepare(`SELECT id FROM ticket_status WHERE code = 'CLOSED'`).get().id;
    mediumPriorityId = db.prepare(`SELECT id FROM ticket_priority WHERE code = 'MEDIUM'`).get().id;
    categoryId = 'cat-report';
    agentId = randomUUID();

    db.prepare(
      `INSERT INTO ticket_category (id, name, slug, is_active) VALUES (?, 'Report Cat', 'report-cat', 1)`,
    ).run(categoryId);
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'agent-r@test.com', 'Report Agent', 'agent', 'active')`,
    ).run(agentId);

    const ticketId = randomUUID();
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO ticket (
        id, public_number, title, description, submitter_ref, status_id, priority_id,
        category_id, assigned_to, created_at, updated_at, closed_at, resolved_at,
        sla_responded_at, closure_number
      ) VALUES (?, 'TKT-9001', 'Closed ticket', 'd', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    ).run(
      ticketId,
      agentId,
      closedStatusId,
      mediumPriorityId,
      categoryId,
      agentId,
      now,
      now,
      now,
      now,
      now,
    );

    db.prepare(
      `INSERT INTO ticket (
        id, public_number, title, description, submitter_ref, status_id, priority_id,
        category_id, created_at, updated_at
      ) VALUES (?, 'TKT-9002', 'Open ticket', 'd', ?, ?, ?, ?, ?, ?)`,
    ).run(randomUUID(), agentId, openStatusId, mediumPriorityId, categoryId, now, now);

    db.prepare(
      `INSERT INTO csat_response (id, ticket_id, closure_number, rating, submitted_at)
       VALUES (?, ?, 1, 5, ?)`,
    ).run(randomUUID(), ticketId, now);
  });

  after(async () => {
    const { closeAll } = await import('../../db/pool.js');
    closeAll();
    fs.rmSync(dbFile, { force: true });
  });

  it('dashboardMetrics returns counts', () => {
    const m = dashboardMetrics(db, 'LAST_30_DAYS');
    assert.ok(m.openTicketCount >= 1);
    assert.equal(m.backlogSize, m.openTicketCount);
    assert.ok(m.ticketsCreatedInPeriod >= 1);
    assert.ok(typeof m.slaComplianceRate === 'number');
  });

  it('ticketVolumeReport includes trend buckets', () => {
    const r = ticketVolumeReport(db, { dateRangePreset: 'LAST_30_DAYS' });
    assert.ok(r.totalSubmitted >= 1);
    assert.ok(Array.isArray(r.trend));
  });

  it('slaPerformanceReport returns compliance fields', () => {
    const r = slaPerformanceReport(db, { dateRangePreset: 'LAST_30_DAYS' });
    assert.ok(typeof r.complianceRate === 'number');
    assert.ok(Array.isArray(r.byPriority));
  });

  it('agentPerformanceReport lists active agents', () => {
    const r = agentPerformanceReport(db, { dateRangePreset: 'LAST_30_DAYS', agentId });
    assert.equal(r.agents.length, 1);
    assert.equal(r.agents[0].agentId, agentId);
    assert.ok(r.agents[0].ticketsResolved >= 1);
  });

  it('qualityReport returns rates and CSAT', () => {
    const r = qualityReport(db, { dateRangePreset: 'LAST_30_DAYS' });
    assert.ok(typeof r.fcrRate === 'number');
    assert.ok(r.overallCsatScore >= 4);
    assert.ok(r.csatResponses.length >= 1);
  });

  it('kbUsageReport aggregates deflections and views', () => {
    const articleId = randomUUID();
    const userId = randomUUID();
    const kbCatId = randomUUID();
    db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, 'kb-u@test.com', 'KB User', 'user', 'active')`,
    ).run(userId);
    db.prepare(`INSERT INTO kb_category (id, name, slug) VALUES (?, 'KB Report', 'kb-report')`).run(kbCatId);
    db.prepare(
      `INSERT INTO kb_article (
        id, number, title, body, article_type, category_id, tags_json, status, author_id
      ) VALUES (?, 'KB-9001', 'Help', 'body', 'FAQ', ?, '[]', 'Published', ?)`,
    ).run(articleId, kbCatId, agentId);
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO kb_article_view (id, article_id, user_id, viewed_at) VALUES (?, ?, ?, ?)`,
    ).run(randomUUID(), articleId, userId, now);
    db.prepare(
      `INSERT INTO deflection_event (id, user_id, article_id, query_text, occurred_at)
       VALUES (?, ?, ?, 'vpn', ?)`,
    ).run(randomUUID(), userId, articleId, now);

    const r = kbUsageReport(db, { dateRangePreset: 'LAST_30_DAYS' });
    assert.equal(r.deflectionCount, 1);
    assert.equal(r.topViewedArticles[0].articleId, articleId);
  });
});
