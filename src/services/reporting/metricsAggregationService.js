import { getGlobalConfig } from '../slaConfigService.js';
import {
  bucketExpr,
  normalizeReportFilters,
  resolveReportWindow,
  ticketScopeSql,
} from './reportFilterUtils.js';

function avgMinutesBetween(startCol, endCol, extraWhere, params) {
  return `(SELECT AVG(
    (julianday(${endCol}) - julianday(${startCol})) * 24 * 60
  ) FROM ticket t
  INNER JOIN ticket_status ts ON ts.id = t.status_id
  LEFT JOIN ticket_priority tp ON tp.id = t.priority_id
  WHERE ${extraWhere}
    AND ${startCol} IS NOT NULL AND ${endCol} IS NOT NULL
  )`;
}

export function dashboardMetrics(db, periodGql) {
  const window = resolveReportWindow({ period: periodGql });
  const closedId = db.prepare(`SELECT id FROM ticket_status WHERE code = 'CLOSED'`).get()?.id;
  const openStatuses = db.prepare(
    `SELECT id FROM ticket_status WHERE code != 'CLOSED'`,
  ).all().map((r) => r.id);

  const openPlaceholders = openStatuses.map(() => '?').join(',');
  const openParams = [...openStatuses];

  const openTicketCount = db.prepare(
    `SELECT COUNT(*) AS c FROM ticket t WHERE t.status_id IN (${openPlaceholders})`,
  ).get(...openParams)?.c ?? 0;

  const backlogSize = openTicketCount;

  const created = db.prepare(
    `SELECT COUNT(*) AS c FROM ticket t
     WHERE datetime(t.created_at) >= datetime(?) AND datetime(t.created_at) <= datetime(?)`,
  ).get(window.startIso, window.endIso)?.c ?? 0;

  const closed = closedId
    ? db.prepare(
      `SELECT COUNT(*) AS c FROM ticket t
       WHERE t.status_id = ?
         AND t.closed_at IS NOT NULL
         AND datetime(t.closed_at) >= datetime(?)
         AND datetime(t.closed_at) <= datetime(?)`,
    ).get(closedId, window.startIso, window.endIso)?.c ?? 0
    : 0;

  const avgFirstResponseTime = db.prepare(
    `SELECT AVG((julianday(t.sla_responded_at) - julianday(t.created_at)) * 24 * 60) AS m
     FROM ticket t
     WHERE t.sla_responded_at IS NOT NULL
       AND datetime(t.created_at) >= datetime(?) AND datetime(t.created_at) <= datetime(?)`,
  ).get(window.startIso, window.endIso)?.m;

  const avgMttr = db.prepare(
    `SELECT AVG((julianday(t.resolved_at) - julianday(t.created_at)) * 24 * 60) AS m
     FROM ticket t
     WHERE t.resolved_at IS NOT NULL
       AND datetime(t.resolved_at) >= datetime(?) AND datetime(t.resolved_at) <= datetime(?)`,
  ).get(window.startIso, window.endIso)?.m;

  const slaRow = db.prepare(
    `SELECT
       SUM(CASE WHEN t.sla_resolution_breached_at IS NULL AND t.sla_response_due_at IS NOT NULL THEN 1 ELSE 0 END) AS ok,
       COUNT(*) AS total
     FROM ticket t
     WHERE datetime(t.created_at) >= datetime(?) AND datetime(t.created_at) <= datetime(?)`,
  ).get(window.startIso, window.endIso);
  const slaComplianceRate = slaRow?.total
    ? (slaRow.ok ?? 0) / slaRow.total
    : 1;

  const unassignedTicketCount = db.prepare(
    `SELECT COUNT(*) AS c FROM ticket t
     INNER JOIN ticket_status ts ON ts.id = t.status_id
     WHERE ts.code != 'CLOSED' AND (t.assigned_to IS NULL OR t.assigned_to = '')`,
  ).get()?.c ?? 0;

  return {
    openTicketCount,
    backlogSize,
    ticketsCreatedInPeriod: created,
    ticketsClosedInPeriod: closed,
    avgFirstResponseTime: avgFirstResponseTime ?? null,
    avgMttr: avgMttr ?? null,
    slaComplianceRate,
    unassignedTicketCount,
  };
}

export function ticketVolumeReport(db, filterInput) {
  const window = normalizeReportFilters(filterInput);
  const scope = ticketScopeSql(window);
  const closedId = db.prepare(`SELECT id FROM ticket_status WHERE code = 'CLOSED'`).get()?.id;

  const totalSubmitted = db.prepare(
    `SELECT COUNT(*) AS c FROM ticket t
     LEFT JOIN ticket_priority tp ON tp.id = t.priority_id
     WHERE ${scope.where}`,
  ).get(...scope.params)?.c ?? 0;

  const closedScope = ticketScopeSql(window, { dateColumn: 'closed_at' });
  const totalClosed = closedId
    ? db.prepare(
      `SELECT COUNT(*) AS c FROM ticket t
       LEFT JOIN ticket_priority tp ON tp.id = t.priority_id
       WHERE t.status_id = ? AND t.closed_at IS NOT NULL AND ${closedScope.where}`,
    ).get(closedId, ...closedScope.params)?.c ?? 0
    : 0;

  const openStatuses = db.prepare(`SELECT id FROM ticket_status WHERE code != 'CLOSED'`).all();
  const backlogSize = db.prepare(
    `SELECT COUNT(*) AS c FROM ticket t WHERE t.status_id IN (${openStatuses.map(() => '?').join(',')})`,
  ).get(...openStatuses.map((r) => r.id))?.c ?? 0;

  const bucket = bucketExpr(window.bucketMode, 't.created_at');
  const createdTrend = db.prepare(
    `SELECT ${bucket} AS bucket, COUNT(*) AS created
     FROM ticket t
     LEFT JOIN ticket_priority tp ON tp.id = t.priority_id
     WHERE ${scope.where}
     GROUP BY bucket ORDER BY bucket`,
  ).all(...scope.params);

  const closedTrend = closedId
    ? db.prepare(
      `SELECT ${bucketExpr(window.bucketMode, 't.closed_at')} AS bucket, COUNT(*) AS closed
       FROM ticket t
       LEFT JOIN ticket_priority tp ON tp.id = t.priority_id
       WHERE t.status_id = ? AND t.closed_at IS NOT NULL AND ${closedScope.where}
       GROUP BY bucket ORDER BY bucket`,
    ).all(closedId, ...closedScope.params)
    : [];

  const bucketMap = new Map();
  for (const r of createdTrend) {
    bucketMap.set(r.bucket, { bucket: r.bucket, created: r.created, closed: 0 });
  }
  for (const r of closedTrend) {
    const cur = bucketMap.get(r.bucket) ?? { bucket: r.bucket, created: 0, closed: 0 };
    cur.closed = r.closed;
    bucketMap.set(r.bucket, cur);
  }

  return {
    totalSubmitted,
    totalClosed,
    backlogSize,
    trend: [...bucketMap.values()].sort((a, b) => a.bucket.localeCompare(b.bucket)),
  };
}

export function slaPerformanceReport(db, filterInput) {
  const window = normalizeReportFilters(filterInput);
  const scope = ticketScopeSql(window);
  const config = getGlobalConfig(db);
  const threshold = config.escalation_threshold_percent / 100;

  const agg = db.prepare(
    `SELECT
       COUNT(*) AS total,
       SUM(CASE WHEN t.sla_resolution_breached_at IS NOT NULL
                OR t.sla_response_breached_at IS NOT NULL THEN 1 ELSE 0 END) AS breached,
       SUM(CASE WHEN t.sla_resolution_breached_at IS NULL
                AND t.sla_resolution_due_at IS NOT NULL
                AND t.sla_paused_at IS NULL
                AND datetime(t.sla_resolution_due_at) > datetime('now')
                AND (julianday(t.sla_resolution_due_at) - julianday('now')) * 24 * 60
                  < (julianday(t.sla_resolution_due_at) - julianday(t.created_at)) * 24 * 60 * ?
             THEN 1 ELSE 0 END) AS at_risk
     FROM ticket t
     LEFT JOIN ticket_priority tp ON tp.id = t.priority_id
     WHERE ${scope.where}`,
  ).get(1 - threshold, ...scope.params);

  const total = agg?.total ?? 0;
  const breachCount = agg?.breached ?? 0;
  const complianceRate = total ? (total - breachCount) / total : 1;

  const avgFirstResponseTime = db.prepare(
    `SELECT AVG((julianday(t.sla_responded_at) - julianday(t.created_at)) * 24 * 60) AS m
     FROM ticket t
     LEFT JOIN ticket_priority tp ON tp.id = t.priority_id
     WHERE ${scope.where} AND t.sla_responded_at IS NOT NULL`,
  ).get(...scope.params)?.m;

  const avgResolutionTime = db.prepare(
    `SELECT AVG((julianday(t.resolved_at) - julianday(t.created_at)) * 24 * 60) AS m
     FROM ticket t
     LEFT JOIN ticket_priority tp ON tp.id = t.priority_id
     WHERE ${scope.where} AND t.resolved_at IS NOT NULL`,
  ).get(...scope.params)?.m;

  const byPriority = db.prepare(
    `SELECT tp.code AS priority,
       COUNT(*) AS total,
       SUM(CASE WHEN t.sla_resolution_breached_at IS NOT NULL
                OR t.sla_response_breached_at IS NOT NULL THEN 1 ELSE 0 END) AS breached
     FROM ticket t
     INNER JOIN ticket_priority tp ON tp.id = t.priority_id
     WHERE ${scope.where}
     GROUP BY tp.code
     ORDER BY tp.sort_order`,
  ).all(...scope.params).map((r) => ({
    priority: r.priority,
    complianceRate: r.total ? (r.total - r.breached) / r.total : 1,
    breachCount: r.breached,
  }));

  const breachedTickets = db.prepare(
    `SELECT t.id, t.title, tp.code AS priority,
       COALESCE(t.sla_resolution_breached_at, t.sla_response_breached_at) AS breached_at
     FROM ticket t
     INNER JOIN ticket_priority tp ON tp.id = t.priority_id
     WHERE ${scope.where}
       AND (t.sla_resolution_breached_at IS NOT NULL OR t.sla_response_breached_at IS NOT NULL)
     ORDER BY breached_at DESC
     LIMIT 50`,
  ).all(...scope.params).map((r) => ({
    id: r.id,
    title: r.title,
    priority: r.priority,
    breachedAt: r.breached_at,
  }));

  return {
    complianceRate,
    breachCount,
    atRiskCount: agg?.at_risk ?? 0,
    avgFirstResponseTime: avgFirstResponseTime ?? null,
    avgResolutionTime: avgResolutionTime ?? null,
    byPriority,
    breachedTickets,
  };
}

export function agentPerformanceReport(db, filterInput) {
  const window = normalizeReportFilters(filterInput);
  const closedId = db.prepare(`SELECT id FROM ticket_status WHERE code = 'CLOSED'`).get()?.id;
  const openStatuses = db.prepare(`SELECT id FROM ticket_status WHERE code != 'CLOSED'`).all();

  let agentFilter = '';
  const params = [];
  if (window.agentId) {
    agentFilter = 'AND u.id = ?';
    params.push(window.agentId);
  }

  const agents = db.prepare(
    `SELECT u.id AS agent_id, u.name AS agent_name
     FROM users u
     WHERE u.role = 'agent' AND u.status = 'active' ${agentFilter}
     ORDER BY u.name ASC, u.email ASC`,
  ).all(...params);

  return {
    agents: agents.map((agent) => {
      const agentId = agent.agent_id;
      const resolved = closedId
        ? db.prepare(
          `SELECT COUNT(*) AS c FROM ticket t
           WHERE t.assigned_to = ? AND t.status_id = ?
             AND t.closed_at IS NOT NULL
             AND datetime(t.closed_at) >= datetime(?) AND datetime(t.closed_at) <= datetime(?)`,
        ).get(agentId, closedId, window.startIso, window.endIso)?.c ?? 0
        : 0;

      const avgMttr = db.prepare(
        `SELECT AVG((julianday(t.resolved_at) - julianday(t.created_at)) * 24 * 60) AS m
         FROM ticket t
         WHERE t.assigned_to = ? AND t.resolved_at IS NOT NULL
           AND datetime(t.resolved_at) >= datetime(?) AND datetime(t.resolved_at) <= datetime(?)`,
      ).get(agentId, window.startIso, window.endIso)?.m;

      const avgHandleTime = avgMttr;

      const avgCsat = db.prepare(
        `SELECT AVG(c.rating) AS m FROM csat_response c
         INNER JOIN ticket t ON t.id = c.ticket_id
         WHERE t.assigned_to = ?
           AND datetime(c.submitted_at) >= datetime(?) AND datetime(c.submitted_at) <= datetime(?)`,
      ).get(agentId, window.startIso, window.endIso)?.m;

      const openTicketCount = db.prepare(
        `SELECT COUNT(*) AS c FROM ticket t
         WHERE t.assigned_to = ? AND t.status_id IN (${openStatuses.map(() => '?').join(',')})`,
      ).get(agentId, ...openStatuses.map((r) => r.id))?.c ?? 0;

      return {
        agentId,
        agentName: agent.agent_name || agentId,
        ticketsResolved: resolved,
        avgHandleTime: avgHandleTime ?? null,
        avgMttr: avgMttr ?? null,
        avgCsatScore: avgCsat ?? null,
        openTicketCount,
      };
    }),
  };
}

export function qualityReport(db, filterInput) {
  const window = normalizeReportFilters(filterInput);
  const scope = ticketScopeSql(window);
  const closedId = db.prepare(`SELECT id FROM ticket_status WHERE code = 'CLOSED'`).get()?.id;

  const closedInPeriod = closedId
    ? db.prepare(
      `SELECT COUNT(*) AS c FROM ticket t
       LEFT JOIN ticket_priority tp ON tp.id = t.priority_id
       WHERE t.status_id = ? AND t.closed_at IS NOT NULL
         AND datetime(t.closed_at) >= datetime(?) AND datetime(t.closed_at) <= datetime(?)`,
    ).get(closedId, window.startIso, window.endIso)?.c ?? 0
    : 0;

  const fcrCount = closedId
    ? db.prepare(
      `SELECT COUNT(*) AS c FROM ticket t
       LEFT JOIN ticket_priority tp ON tp.id = t.priority_id
       WHERE t.status_id = ? AND t.closure_number = 1
         AND datetime(t.closed_at) >= datetime(?) AND datetime(t.closed_at) <= datetime(?)`,
    ).get(closedId, window.startIso, window.endIso)?.c ?? 0
    : 0;

  const reopenCount = db.prepare(
    `SELECT COUNT(DISTINCT entity_id) AS c FROM audit_entries
     WHERE entity_type = 'Ticket' AND action = 'reopened'
       AND datetime(occurred_at) >= datetime(?) AND datetime(occurred_at) <= datetime(?)`,
  ).get(window.startIso, window.endIso)?.c ?? 0;

  const escalationCount = db.prepare(
    `SELECT COUNT(DISTINCT entity_id) AS c FROM audit_entries
     WHERE entity_type = 'Ticket' AND action = 'priority_changed'
       AND datetime(occurred_at) >= datetime(?) AND datetime(occurred_at) <= datetime(?)`,
  ).get(window.startIso, window.endIso)?.c ?? 0;

  const createdCount = db.prepare(
    `SELECT COUNT(*) AS c FROM ticket t
     LEFT JOIN ticket_priority tp ON tp.id = t.priority_id
     WHERE ${scope.where}`,
  ).get(...scope.params)?.c ?? 0;

  const overallCsat = db.prepare(
    `SELECT AVG(rating) AS m FROM csat_response
     WHERE datetime(submitted_at) >= datetime(?) AND datetime(submitted_at) <= datetime(?)`,
  ).get(window.startIso, window.endIso)?.m;

  const bucket = bucketExpr(window.bucketMode, 'submitted_at');
  const csatTrend = db.prepare(
    `SELECT ${bucket} AS bucket, AVG(rating) AS avg_score
     FROM csat_response
     WHERE datetime(submitted_at) >= datetime(?) AND datetime(submitted_at) <= datetime(?)
     GROUP BY bucket ORDER BY bucket`,
  ).all(window.startIso, window.endIso).map((r) => ({
    bucket: r.bucket,
    avgScore: r.avg_score,
  }));

  const categories = db.prepare(
    `SELECT tc.name AS category FROM ticket_category tc WHERE tc.is_active = 1 ORDER BY tc.name`,
  ).all();

  const categoryBreakdown = categories.map((cat) => {
    const rows = db.prepare(
      `SELECT t.id, t.closure_number, t.closed_at
       FROM ticket t
       INNER JOIN ticket_category tc ON tc.id = t.category_id
       WHERE tc.name = ?
         AND datetime(t.created_at) >= datetime(?) AND datetime(t.created_at) <= datetime(?)`,
    ).all(cat.category, window.startIso, window.endIso);

    const closedRows = closedId
      ? rows.filter((r) => r.closed_at)
      : [];
    const fcr = closedRows.filter((r) => r.closure_number === 1).length;
    const reopens = db.prepare(
      `SELECT COUNT(DISTINCT a.entity_id) AS c FROM audit_entries a
       INNER JOIN ticket t ON t.id = a.entity_id
       INNER JOIN ticket_category tc ON tc.id = t.category_id
       WHERE tc.name = ? AND a.action = 'reopened'
         AND datetime(a.occurred_at) >= datetime(?) AND datetime(a.occurred_at) <= datetime(?)`,
    ).get(cat.category, window.startIso, window.endIso)?.c ?? 0;

    const esc = db.prepare(
      `SELECT COUNT(DISTINCT a.entity_id) AS c FROM audit_entries a
       INNER JOIN ticket t ON t.id = a.entity_id
       INNER JOIN ticket_category tc ON tc.id = t.category_id
       WHERE tc.name = ? AND a.action = 'priority_changed'
         AND datetime(a.occurred_at) >= datetime(?) AND datetime(a.occurred_at) <= datetime(?)`,
    ).get(cat.category, window.startIso, window.endIso)?.c ?? 0;

    const denom = rows.length || 1;
    return {
      category: cat.category,
      fcrRate: closedRows.length ? fcr / closedRows.length : 0,
      reopenRate: reopens / denom,
      escalationRate: esc / denom,
    };
  });

  const csatResponses = db.prepare(
    `SELECT c.ticket_id, c.rating, c.comment, c.submitted_at
     FROM csat_response c
     WHERE datetime(c.submitted_at) >= datetime(?) AND datetime(c.submitted_at) <= datetime(?)
     ORDER BY c.submitted_at DESC
     LIMIT 100`,
  ).all(window.startIso, window.endIso).map((r) => ({
    ticketId: r.ticket_id,
    rating: r.rating,
    comment: r.comment,
    submittedAt: r.submitted_at,
  }));

  return {
    fcrRate: closedInPeriod ? fcrCount / closedInPeriod : 0,
    reopenRate: closedInPeriod ? reopenCount / closedInPeriod : 0,
    escalationRate: createdCount ? escalationCount / createdCount : 0,
    overallCsatScore: overallCsat ?? null,
    csatTrend,
    categoryBreakdown,
    csatResponses,
  };
}

export function kbUsageReport(db, filterInput) {
  const window = normalizeReportFilters(filterInput);

  const deflectionCount = db.prepare(
    `SELECT COUNT(*) AS c FROM deflection_event
     WHERE datetime(occurred_at) >= datetime(?) AND datetime(occurred_at) <= datetime(?)`,
  ).get(window.startIso, window.endIso)?.c ?? 0;

  const topViewedArticles = db.prepare(
    `SELECT a.id AS article_id, a.title, COUNT(*) AS view_count
     FROM kb_article_view v
     INNER JOIN kb_article a ON a.id = v.article_id
     WHERE datetime(v.viewed_at) >= datetime(?) AND datetime(v.viewed_at) <= datetime(?)
     GROUP BY a.id, a.title
     ORDER BY view_count DESC
     LIMIT 20`,
  ).all(window.startIso, window.endIso).map((r) => ({
    articleId: r.article_id,
    title: r.title,
    viewCount: r.view_count,
  }));

  const bucket = bucketExpr(window.bucketMode, 'created_at');
  const feedbackTrend = db.prepare(
    `SELECT ${bucket} AS bucket,
       AVG(CASE WHEN rating = 'helpful' THEN 5.0 ELSE 1.0 END) AS avg_rating
     FROM kb_article_feedback
     WHERE datetime(created_at) >= datetime(?) AND datetime(created_at) <= datetime(?)
     GROUP BY bucket ORDER BY bucket`,
  ).all(window.startIso, window.endIso).map((r) => ({
    bucket: r.bucket,
    avgRating: r.avg_rating,
  }));

  const lowPerformingArticles = db.prepare(
    `SELECT a.id AS article_id, a.title,
       (SELECT COUNT(*) FROM kb_article_view v
        WHERE v.article_id = a.id
          AND datetime(v.viewed_at) >= datetime(?) AND datetime(v.viewed_at) <= datetime(?)) AS view_count,
       AVG(CASE WHEN f.rating = 'helpful' THEN 5.0 ELSE 1.0 END) AS avg_rating
     FROM kb_article a
     LEFT JOIN kb_article_feedback f ON f.article_id = a.id
       AND datetime(f.created_at) >= datetime(?) AND datetime(f.created_at) <= datetime(?)
     WHERE a.status = 'Published'
     GROUP BY a.id, a.title
     HAVING SUM(CASE WHEN f.rating = 'not_helpful' THEN 1 ELSE 0 END) >= 2
     ORDER BY avg_rating ASC
     LIMIT 15`,
  ).all(window.startIso, window.endIso, window.startIso, window.endIso).map((r) => ({
    articleId: r.article_id,
    title: r.title,
    viewCount: r.view_count ?? 0,
    avgRating: r.avg_rating,
  }));

  return {
    topViewedArticles,
    deflectionCount,
    feedbackTrend,
    lowPerformingArticles,
  };
}
