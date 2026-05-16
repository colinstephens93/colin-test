import { assetLifecycleFromGraphql } from '../../constants/assetStatuses.js';

const MAX_QUERY_LEN = 380;

export function tokenizeAssetQuery(raw) {
  const s = (raw ?? '').slice(0, MAX_QUERY_LEN);
  /** @type {string[]} */
  const out = [];
  const re = /[\p{L}\p{N}][\p{L}\p{N}_-]*/gu;
  let m;
  while ((m = re.exec(s)) !== null && out.length < 24) {
    const t = m[0].toLowerCase();
    if (t.length <= 72) out.push(t);
  }
  return out;
}

export function buildAssetFtsClause(tokens) {
  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${t.replace(/"/g, '""')}"*`).join(' AND ');
}

function whereClauses(filter = {}, { includeDeleted = false } = {}) {
  const clauses = [];
  const params = [];

  if (!includeDeleted && !filter.includeDeleted) {
    clauses.push('a.deleted_at IS NULL');
  } else if (filter.includeDeleted === false) {
    clauses.push('a.deleted_at IS NULL');
  }

  if (filter.categoryId) {
    clauses.push('a.category_id = ?');
    params.push(filter.categoryId);
  }
  if (filter.lifecycleStatus) {
    clauses.push('a.lifecycle_status = ?');
    params.push(
      typeof filter.lifecycleStatus === 'string' && filter.lifecycleStatus.includes('_')
        ? assetLifecycleFromGraphql(filter.lifecycleStatus)
        : filter.lifecycleStatus,
    );
  }
  if (filter.assignedUserId) {
    clauses.push('a.assigned_user_id = ?');
    params.push(filter.assignedUserId);
  }
  if (filter.assignedDepartmentId) {
    clauses.push('a.assigned_department_id = ?');
    params.push(filter.assignedDepartmentId);
  }

  if (clauses.length === 0) clauses.push('1=1');

  return { where: clauses.join(' AND '), params };
}

const SORT_MAP = {
  NAME: 'a.name ASC',
  CATEGORY: 'ac.name ASC, a.name ASC',
  STATUS: 'a.lifecycle_status ASC, a.name ASC',
  ASSIGNED_USER: 'u.name ASC, a.name ASC',
  UPDATED_AT: 'a.updated_at DESC',
};

/**
 * @returns {{ ids: string[], totalCount: number }}
 */
export function searchAssetIds(db, { search, filter = {}, sort = null, page = {} } = {}) {
  const { where, params } = whereClauses(filter);
  const pageNum = Math.max(1, page.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, page.pageSize ?? 20));
  const offset = (pageNum - 1) * pageSize;
  const orderBy = SORT_MAP[sort?.field] ?? 'a.updated_at DESC';
  const orderDir = sort?.direction === 'ASC' && sort?.field === 'UPDATED_AT'
    ? 'a.updated_at ASC'
    : orderBy;

  const tokens = tokenizeAssetQuery(search);
  const ftsClause = buildAssetFtsClause(tokens);

  const baseFrom = `
    FROM asset a
    LEFT JOIN asset_category ac ON ac.id = a.category_id
    LEFT JOIN users u ON u.id = a.assigned_user_id
  `;

  if (ftsClause) {
    const countRow = db.prepare(`
      SELECT COUNT(*) AS c
      ${baseFrom}
      INNER JOIN assets_fts f ON f.asset_id = a.id
      WHERE assets_fts MATCH ? AND ${where}
    `).get(ftsClause, ...params);
    const rows = db.prepare(`
      SELECT a.id
      ${baseFrom}
      INNER JOIN assets_fts f ON f.asset_id = a.id
      WHERE assets_fts MATCH ? AND ${where}
      ORDER BY rank, ${orderDir}
      LIMIT ? OFFSET ?
    `).all(ftsClause, ...params, pageSize, offset);
    return { ids: rows.map((r) => r.id), totalCount: countRow?.c ?? 0 };
  }

  const countRow = db.prepare(
    `SELECT COUNT(*) AS c ${baseFrom} WHERE ${where}`,
  ).get(...params);
  const rows = db.prepare(`
    SELECT a.id
    ${baseFrom}
    WHERE ${where}
    ORDER BY ${orderDir}
    LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset);

  return { ids: rows.map((r) => r.id), totalCount: countRow?.c ?? 0 };
}

export function mapAssetFilterInput(filter) {
  if (!filter) return {};
  return {
    categoryId: filter.categoryId ?? undefined,
    lifecycleStatus: filter.lifecycleStatus
      ? assetLifecycleFromGraphql(filter.lifecycleStatus)
      : undefined,
    assignedUserId: filter.assignedUserId ?? undefined,
    assignedDepartmentId: filter.assignedDepartmentId ?? undefined,
    includeDeleted: filter.includeDeleted ?? undefined,
    search: filter.search ?? undefined,
  };
}

export function mapAssetSortInput(sort) {
  if (!sort) return null;
  return { field: sort.field, direction: sort.direction };
}
