import fs from 'fs';
import os from 'os';
import path from 'path';
import { randomUUID } from 'crypto';
import { ApolloServer } from '@apollo/server';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { runPendingMigrations } from '../db/migrate-lib.js';

const dbFile = path.join(os.tmpdir(), `report-gql-${randomUUID()}.db`);
process.env.DB_PATH = dbFile;

const [{ typeDefs, resolvers }] = await Promise.all([import('./schema.js')]);

const DASHBOARD = `
  query Dashboard($period: ReportPeriod!) {
    dashboard(period: $period) {
      openTicketCount
      slaComplianceRate
    }
  }
`;

const AGENT_PERF = `
  query AgentPerf($filters: ReportFilterInput!) {
    agentPerformanceReport(filters: $filters) {
      agents { agentId agentName }
    }
  }
`;

const KB_USAGE = `
  query KbUsage($filters: ReportFilterInput!) {
    kbUsageReport(filters: $filters) {
      deflectionCount
    }
  }
`;

describe('Reporting GraphQL', () => {
  let server = null;
  let adminId = '';
  let agentId = '';
  let otherAgentId = '';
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
    adminId = randomUUID();
    agentId = randomUUID();
    otherAgentId = randomUUID();
    readOnlyId = randomUUID();
    server = new ApolloServer({ typeDefs, resolvers });
    await server.start();
    const { getWriteDb } = await import('../db/pool.js');
    const db = getWriteDb();
    db.exec('PRAGMA foreign_keys = ON;');
    runPendingMigrations(db);
    const insertUser = db.prepare(
      `INSERT INTO users (id, email, name, role, status) VALUES (?, ?, ?, ?, 'active')`,
    );
    insertUser.run(adminId, 'admin-r@test.com', 'Admin', 'admin');
    insertUser.run(agentId, 'agent-r@test.com', 'Agent', 'agent');
    insertUser.run(otherAgentId, 'agent2-r@test.com', 'Agent2', 'agent');
    insertUser.run(readOnlyId, 'ro-r@test.com', 'RO', 'read_only');
  });

  after(async () => {
    if (server) await server.stop();
    const { closeAll } = await import('../db/pool.js');
    closeAll();
    fs.rmSync(dbFile, { force: true });
  });

  it('read_only can query dashboard', async () => {
    const res = await gql(
      { sub: readOnlyId, role: 'read_only' },
      DASHBOARD,
      { period: 'LAST_30_DAYS' },
    );
    assert.ifError(res.errors);
    assert.ok(res.data?.dashboard?.openTicketCount >= 0);
  });

  it('read_only cannot query agent performance', async () => {
    const res = await gql(
      { sub: readOnlyId, role: 'read_only' },
      AGENT_PERF,
      { filters: { dateRangePreset: 'LAST_30_DAYS' } },
    );
    assert.ok(res.errors?.length);
    assert.equal(res.errors?.[0].extensions?.code, 'FORBIDDEN');
  });

  it('agent is scoped to own performance', async () => {
    const own = await gql(
      { sub: agentId, role: 'agent' },
      AGENT_PERF,
      { filters: { dateRangePreset: 'LAST_30_DAYS' } },
    );
    assert.ifError(own.errors);
    assert.ok(own.data?.agentPerformanceReport?.agents?.every((a) => a.agentId === agentId));

    const other = await gql(
      { sub: agentId, role: 'agent' },
      AGENT_PERF,
      { filters: { dateRangePreset: 'LAST_30_DAYS', agentId: otherAgentId } },
    );
    assert.ok(other.errors?.length);
    assert.equal(other.errors?.[0].extensions?.code, 'FORBIDDEN');
  });

  it('admin can query kb usage; agent cannot', async () => {
    const adminRes = await gql(
      { sub: adminId, role: 'admin' },
      KB_USAGE,
      { filters: { dateRangePreset: 'LAST_30_DAYS' } },
    );
    assert.ifError(adminRes.errors);
    assert.equal(adminRes.data?.kbUsageReport?.deflectionCount, 0);

    const agentRes = await gql(
      { sub: agentId, role: 'agent' },
      KB_USAGE,
      { filters: { dateRangePreset: 'LAST_30_DAYS' } },
    );
    assert.ok(agentRes.errors?.length);
    assert.equal(agentRes.errors?.[0].extensions?.code, 'FORBIDDEN');
  });
});
