import { randomUUID } from 'crypto';
import { ValidationError } from '../../errors/index.js';
import { audit } from '../auditContext.js';

export function listAssetCategories(db) {
  return db.prepare(
    `SELECT id, name, created_at FROM asset_category ORDER BY name ASC`,
  ).all().map((r) => ({
    id: r.id,
    name: r.name,
    createdAt: r.created_at,
  }));
}

export function createAssetCategory(db, actorId, name) {
  const trimmed = (name ?? '').trim();
  if (!trimmed) throw new ValidationError('Category name is required');
  const id = randomUUID();
  try {
    db.prepare(
      `INSERT INTO asset_category (id, name, created_by) VALUES (?, ?, ?)`,
    ).run(id, trimmed, actorId);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      throw new ValidationError('Category name already exists');
    }
    throw e;
  }
  audit(db, {
    entityType: 'AssetCategory',
    entityId: id,
    action: 'asset_category_created',
    actorId,
    previousValues: {},
    newValues: { name: trimmed },
  });
  return { id, name: trimmed, createdAt: new Date().toISOString() };
}

export function updateAssetCategory(db, actorId, id, name) {
  const trimmed = (name ?? '').trim();
  if (!trimmed) throw new ValidationError('Category name is required');
  const prev = db.prepare('SELECT name FROM asset_category WHERE id = ?').get(id);
  if (!prev) throw new ValidationError('Category not found');
  try {
    db.prepare('UPDATE asset_category SET name = ? WHERE id = ?').run(trimmed, id);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      throw new ValidationError('Category name already exists');
    }
    throw e;
  }
  audit(db, {
    entityType: 'AssetCategory',
    entityId: id,
    action: 'asset_category_renamed',
    actorId,
    previousValues: { name: prev.name },
    newValues: { name: trimmed },
  });
  return { id, name: trimmed };
}

export function deleteAssetCategory(db, actorId, id) {
  if (id === 'cat-asset-uncategorized') {
    throw new ValidationError('Cannot delete the default category');
  }
  const inUse = db.prepare(
    'SELECT COUNT(*) AS c FROM asset WHERE category_id = ? AND deleted_at IS NULL',
  ).get(id)?.c ?? 0;
  if (inUse > 0) {
    throw new ValidationError('Category is in use by active assets');
  }
  const info = db.prepare('DELETE FROM asset_category WHERE id = ?').run(id);
  if (!info.changes) throw new ValidationError('Category not found');
  audit(db, {
    entityType: 'AssetCategory',
    entityId: id,
    action: 'asset_category_deleted',
    actorId,
    previousValues: {},
    newValues: {},
  });
  return true;
}
