/**
 * @param {import('node:sqlite').DatabaseSync} db
 * @param {string} assetId
 */
export function rebuildAssetFts(db, assetId) {
  const row = db.prepare(
    `SELECT id, name, unique_identifier, deleted_at FROM asset WHERE id = ?`,
  ).get(assetId);
  db.prepare('DELETE FROM assets_fts WHERE asset_id = ?').run(assetId);
  if (!row || row.deleted_at) return;
  db.prepare(
    `INSERT INTO assets_fts (asset_id, name, unique_identifier) VALUES (?, ?, ?)`,
  ).run(assetId, row.name, row.unique_identifier);
}
