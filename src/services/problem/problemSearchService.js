import { problemStatusFromGraphql } from '../../constants/problemStatuses.js';

const MAX_QUERY_LEN = 380;

export function tokenizeProblemQuery(raw) {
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

export function buildProblemFtsClause(tokens) {
  if (tokens.length === 0) return null;
  return tokens.map((t) => `"${t.replace(/"/g, '""')}"*`).join(' AND ');
}

function whereClauses(filter = {}) {
  /** @type {string[]} */
  const clauses = ['1=1'];
  /** @type {unknown[]} */
  const params = [];

  if (filter.status) {
    clauses.push('p.status = ?');
    params.push(filter.status);
  }
  if (filter.categoryId) {
    clauses.push('p.category_id = ?');
    params.push(filter.categoryId);
  }
  if (filter.ownerId) {
    clauses.push('p.owner_id = ?');
    params.push(filter.ownerId);
  }
  if (filter.createdFrom) {
    clauses.push(`datetime(p.created_at) >= datetime(?)`);
    params.push(filter.createdFrom);
  }
  if (filter.createdTo) {
    clauses.push(`datetime(p.created_at) <= datetime(?)`);
    params.push(filter.createdTo);
  }

  return { clauses, params };
}

/**
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {{ search?: string, filter?: object, page?: object }} opts
 * @returns {{ ids: string[], totalCount: number }}
 */
export function searchProblemIds(db, { search, filter = {}, page = {} } = {}) {
  const { clauses, params } = whereClauses(filter);
  const pageNum = Math.max(1, page.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, page.pageSize ?? 20));
  const offset = (pageNum - 1) * pageSize;

  const tokens = tokenizeProblemQuery(search);
  const ftsClause = buildProblemFtsClause(tokens);

  if (ftsClause) {
    const where = clauses.join(' AND ');
    const countRow = db.prepare(`
      SELECT COUNT(*) AS c
      FROM problem_record p
      INNER JOIN problems_fts f ON f.problem_id = p.id
      WHERE problems_fts MATCH ? AND ${where}
    `).get(ftsClause, ...params);
    const rows = db.prepare(`
      SELECT p.id
      FROM problem_record p
      INNER JOIN problems_fts f ON f.problem_id = p.id
      WHERE problems_fts MATCH ? AND ${where}
      ORDER BY rank, p.updated_at DESC
      LIMIT ? OFFSET ?
    `).all(ftsClause, ...params, pageSize, offset);
    return {
      ids: rows.map((r) => r.id),
      totalCount: countRow?.c ?? 0,
      page: pageNum,
      pageSize,
    };
  }

  const where = clauses.join(' AND ');
  const countRow = db.prepare(
    `SELECT COUNT(*) AS c FROM problem_record p WHERE ${where}`,
  ).get(...params);
  const rows = db.prepare(`
    SELECT p.id FROM problem_record p
    WHERE ${where}
    ORDER BY p.updated_at DESC
    LIMIT ? OFFSET ?
  `).all(...params, pageSize, offset);

  return {
    ids: rows.map((r) => r.id),
    totalCount: countRow?.c ?? 0,
    page: pageNum,
    pageSize,
  };
}

export function mapProblemFilterInput(filter) {
  if (!filter) return {};
  return {
    status: filter.status ? problemStatusFromGraphql(filter.status) : undefined,
    categoryId: filter.categoryId ?? undefined,
    ownerId: filter.ownerId ?? undefined,
    createdFrom: filter.createdFrom ?? undefined,
    createdTo: filter.createdTo ?? undefined,
  };
}
