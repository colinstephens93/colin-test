import { resolveReportWindow } from '../reporting/reportFilterUtils.js';
import { virtualAgentOutcomeFromGraphql } from '../../constants/virtualAgentSessionOutcomes.js';

/**
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ period?: string; startDate?: string; endDate?: string; outcome?: string | null; userId?: string | null }} opts
 */
export function buildVirtualAgentSessionReport(db, opts = {}) {
  const period = opts.period ?? 'LAST_30_DAYS';
  const { startIso, endIso } = resolveReportWindow({
    period,
    startDate: opts.startDate,
    endDate: opts.endDate,
  });

  const conditions = ['started_at >= ?', 'started_at <= ?'];
  const params = [startIso, endIso];

  if (opts.userId) {
    conditions.push('user_id = ?');
    params.push(opts.userId);
  }
  if (opts.outcome) {
    const code = virtualAgentOutcomeFromGraphql(opts.outcome);
    if (code) {
      conditions.push('outcome = ?');
      params.push(code);
    }
  }

  const where = conditions.join(' AND ');

  const totalSessions = Number(
    db.prepare(`SELECT COUNT(*) AS c FROM virtual_agent_session WHERE ${where}`).get(...params).c,
  );

  const rows = db
    .prepare(
      `SELECT outcome, COUNT(*) AS c
       FROM virtual_agent_session
       WHERE ${where} AND outcome IS NOT NULL
       GROUP BY outcome`,
    )
    .all(...params);

  let resolvedCount = 0;
  let escalatedCount = 0;
  let abandonedCount = 0;
  for (const r of rows) {
    if (r.outcome === 'resolved') resolvedCount = r.c;
    if (r.outcome === 'escalated') escalatedCount = r.c;
    if (r.outcome === 'abandoned') abandonedCount = r.c;
  }

  const closedSessions = resolvedCount + escalatedCount + abandonedCount;
  const selfResolutionRate = closedSessions > 0 ? resolvedCount / closedSessions : 0;

  return {
    period,
    totalSessions,
    resolvedCount,
    escalatedCount,
    abandonedCount,
    selfResolutionRate,
  };
}
