import { ValidationError } from '../../errors/index.js';

const MS_DAY = 24 * 60 * 60 * 1000;

export function priorityFromGraphql(gql) {
  if (!gql) return null;
  const map = {
    CRITICAL: 'CRITICAL',
    HIGH: 'HIGH',
    MEDIUM: 'MEDIUM',
    LOW: 'LOW',
  };
  const code = map[gql];
  if (!code) throw new ValidationError(`Invalid priority: ${gql}`);
  return code;
}

/**
 * @param {{ period?: string, startDate?: string, endDate?: string,
 *           priorityCode?: string | null, categoryId?: string | null, agentId?: string | null }} opts
 */
export function resolveReportWindow(opts = {}) {
  const period = opts.period ?? 'LAST_30_DAYS';
  const now = new Date();
  let start;
  let end = now;

  switch (period) {
    case 'TODAY':
      start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      break;
    case 'LAST_7_DAYS':
      start = new Date(now.getTime() - 7 * MS_DAY);
      break;
    case 'LAST_90_DAYS':
      start = new Date(now.getTime() - 90 * MS_DAY);
      break;
    case 'CUSTOM': {
      if (!opts.startDate || !opts.endDate) {
        throw new ValidationError('startDate and endDate are required for CUSTOM period');
      }
      start = new Date(opts.startDate);
      end = new Date(opts.endDate);
      if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
        throw new ValidationError('Invalid custom date range');
      }
      break;
    }
    case 'LAST_30_DAYS':
    default:
      start = new Date(now.getTime() - 30 * MS_DAY);
      break;
  }

  const spanDays = Math.max(1, (end.getTime() - start.getTime()) / MS_DAY);
  const bucketMode = spanDays <= 30 ? 'day' : 'week';

  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    bucketMode,
    spanDays,
    priorityCode: opts.priorityCode ?? null,
    categoryId: opts.categoryId ?? null,
    agentId: opts.agentId ?? null,
  };
}

export function normalizeReportFilters(input) {
  return resolveReportWindow({
    period: input?.dateRangePreset ?? 'LAST_30_DAYS',
    startDate: input?.startDate ?? undefined,
    endDate: input?.endDate ?? undefined,
    priorityCode: input?.priority ? priorityFromGraphql(input.priority) : null,
    categoryId: input?.categoryId ?? null,
    agentId: input?.agentId ?? null,
  });
}

/**
 * Build parameterized ticket filter clauses (alias `t`).
 * @param {ReturnType<typeof resolveReportWindow>} window
 */
export function ticketScopeSql(window, { dateColumn = 'created_at' } = {}) {
  const clauses = ['1=1'];
  const params = [];

  if (window.startIso && window.endIso && dateColumn) {
    clauses.push(`datetime(t.${dateColumn}) >= datetime(?)`);
    params.push(window.startIso);
    clauses.push(`datetime(t.${dateColumn}) <= datetime(?)`);
    params.push(window.endIso);
  }

  if (window.priorityCode) {
    clauses.push('tp.code = ?');
    params.push(window.priorityCode);
  }
  if (window.categoryId) {
    clauses.push('t.category_id = ?');
    params.push(window.categoryId);
  }
  if (window.agentId) {
    clauses.push('t.assigned_to = ?');
    params.push(window.agentId);
  }

  return { where: clauses.join(' AND '), params };
}

export function bucketExpr(bucketMode, column) {
  if (bucketMode === 'week') {
    return `strftime('%Y-W%W', ${column})`;
  }
  return `strftime('%Y-%m-%d', ${column})`;
}
