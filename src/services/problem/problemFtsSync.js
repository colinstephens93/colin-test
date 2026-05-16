/**
 * Maintains FTS5 problems_fts rows for WO-32 search.
 *
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} problemId
 */
export function rebuildProblemFts(db, problemId) {
  const row = db.prepare(
    `SELECT id, title, description FROM problem_record WHERE id = ?`,
  ).get(problemId);
  db.prepare('DELETE FROM problems_fts WHERE problem_id = ?').run(problemId);
  if (!row) return;
  const doc = `${row.title}\n${row.description ?? ''}`.trim();
  db.prepare(
    `INSERT INTO problems_fts (problem_id, title, doc) VALUES (?, ?, ?)`,
  ).run(problemId, row.title, doc);
}

export function rebuildAllProblemFts(db) {
  const ids = db.prepare('SELECT id FROM problem_record').all();
  for (const { id } of ids) rebuildProblemFts(db, id);
}
