import { randomUUID } from 'crypto';
import { reserveNextAssetSystemId } from '../../db/asset-number.js';
import {
  assertAssetLifecycle,
  assetLifecycleFromGraphql,
  assetLifecycleToGraphql,
  RETIRED_OR_DISPOSED,
} from '../../constants/assetStatuses.js';
import { NotFoundError, ValidationError } from '../../errors/index.js';
import { audit } from '../auditContext.js';
import { rebuildAssetFts } from './assetFtsSync.js';
import {
  mapAssetFilterInput,
  mapAssetSortInput,
  searchAssetIds,
} from './assetSearchService.js';

const ASSET_COLUMNS = `
  a.id, a.system_asset_id, a.name, a.category_id, a.unique_identifier,
  a.manufacturer, a.model, a.lifecycle_status,
  a.assigned_user_id, a.assigned_department_id, a.assigned_at, a.assigned_by,
  a.notes, a.deleted_at, a.created_by, a.created_at, a.updated_at
`;

export function loadAssetRow(db, id) {
  return db.prepare(`SELECT ${ASSET_COLUMNS} FROM asset a WHERE a.id = ?`).get(id);
}

function loadCategory(db, categoryId) {
  return db.prepare('SELECT id, name FROM asset_category WHERE id = ?').get(categoryId);
}

function loadUser(db, id) {
  if (!id) return null;
  return db.prepare('SELECT id, email, name FROM users WHERE id = ?').get(id);
}

function loadDepartment(db, id) {
  if (!id) return null;
  return db.prepare('SELECT id, name FROM department WHERE id = ?').get(id);
}

function loadLinkedTickets(db, assetId) {
  return db.prepare(`
    SELECT t.id, t.public_number, t.title, ts.code AS status_code, t.created_at
    FROM ticket_asset ta
    INNER JOIN ticket t ON t.id = ta.ticket_id
    INNER JOIN ticket_status ts ON ts.id = t.status_id
    WHERE ta.asset_id = ?
    ORDER BY ta.linked_at DESC
  `).all(assetId);
}

function loadLinkedChanges(db, assetId) {
  return db.prepare(`
    SELECT cr.id, cr.public_number, cr.title, cr.status, cr.planned_start
    FROM change_request_asset cra
    INNER JOIN change_request cr ON cr.id = cra.change_request_id
    WHERE cra.asset_id = ?
    ORDER BY cra.linked_at DESC
  `).all(assetId);
}

export function mapAssetGraphql(db, row) {
  if (!row) return null;
  const category = loadCategory(db, row.category_id);
  const assignedUser = loadUser(db, row.assigned_user_id);
  const department = loadDepartment(db, row.assigned_department_id);
  const linkedTickets = loadLinkedTickets(db, row.id);
  const linkedChangeRecords = loadLinkedChanges(db, row.id);

  return {
    id: row.id,
    systemAssetId: row.system_asset_id,
    name: row.name,
    category: category
      ? { id: category.id, name: category.name }
      : { id: row.category_id, name: '' },
    uniqueIdentifier: row.unique_identifier,
    manufacturer: row.manufacturer,
    model: row.model,
    lifecycleStatus: assetLifecycleToGraphql(row.lifecycle_status),
    assignedUser: assignedUser
      ? { id: assignedUser.id, email: assignedUser.email, name: assignedUser.name }
      : null,
    department: department ? { id: department.id, name: department.name } : null,
    assignedAt: row.assigned_at,
    notes: row.notes,
    deletedAt: row.deleted_at,
    linkedTickets: linkedTickets.map((t) => ({
      id: t.id,
      publicNumber: t.public_number,
      title: t.title,
      status: t.status_code,
      createdAt: t.created_at,
    })),
    linkedChangeRecords: linkedChangeRecords.map((c) => ({
      id: c.id,
      publicNumber: c.public_number,
      title: c.title,
      status: c.status,
      plannedStart: c.planned_start,
    })),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getAssetRecord(db, id, { allowDeleted = false } = {}) {
  const row = loadAssetRow(db, id);
  if (!row) throw new NotFoundError('Asset not found');
  if (row.deleted_at && !allowDeleted) throw new NotFoundError('Asset not found');
  return mapAssetGraphql(db, row);
}

export function findDuplicateIdentifier(db, uniqueIdentifier, excludeId = null) {
  const trimmed = (uniqueIdentifier ?? '').trim();
  if (!trimmed) return null;
  if (excludeId) {
    return db.prepare(
      `SELECT id, system_asset_id FROM asset
       WHERE unique_identifier = ? AND deleted_at IS NULL AND id != ?`,
    ).get(trimmed, excludeId);
  }
  return db.prepare(
    `SELECT id, system_asset_id FROM asset
     WHERE unique_identifier = ? AND deleted_at IS NULL`,
  ).get(trimmed);
}

function validateAssetInput(input, { isCreate }) {
  const errors = [];
  if (!input.name?.trim()) errors.push('name is required');
  if (!input.categoryId) errors.push('categoryId is required');
  if (!input.uniqueIdentifier?.trim()) errors.push('uniqueIdentifier is required');
  if (!input.manufacturer?.trim()) errors.push('manufacturer is required');
  if (!input.model?.trim()) errors.push('model is required');
  if (isCreate && !input.lifecycleStatus) errors.push('lifecycleStatus is required');
  if (errors.length) throw new ValidationError(errors.join('; '));
}

export function createAsset(db, actorId, input) {
  validateAssetInput(input, { isCreate: true });
  const lifecycle = assetLifecycleFromGraphql(input.lifecycleStatus);
  assertAssetLifecycle(lifecycle);

  const category = loadCategory(db, input.categoryId);
  if (!category) throw new ValidationError('Invalid categoryId');

  const duplicate = findDuplicateIdentifier(db, input.uniqueIdentifier);
  const duplicateWarning = duplicate
    ? `Another asset (${duplicate.system_asset_id}) uses this unique identifier`
    : null;

  const id = randomUUID();
  const systemAssetId = reserveNextAssetSystemId(db);

  db.prepare(`
    INSERT INTO asset (
      id, system_asset_id, name, category_id, unique_identifier,
      manufacturer, model, lifecycle_status, notes, created_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    systemAssetId,
    input.name.trim(),
    input.categoryId,
    input.uniqueIdentifier.trim(),
    input.manufacturer.trim(),
    input.model.trim(),
    lifecycle,
    input.notes?.trim() ?? null,
    actorId,
  );

  rebuildAssetFts(db, id);

  audit(db, {
    entityType: 'Asset',
    entityId: id,
    action: 'asset_created',
    actorId,
    previousValues: {},
    newValues: { systemAssetId, name: input.name.trim(), lifecycleStatus: lifecycle },
  });

  return {
    asset: getAssetRecord(db, id),
    duplicateWarning,
  };
}

export function updateAsset(db, actorId, id, input) {
  const row = loadAssetRow(db, id);
  if (!row || row.deleted_at) throw new NotFoundError('Asset not found');

  if (input.name !== undefined && !input.name?.trim()) {
    throw new ValidationError('name cannot be empty');
  }
  if (input.categoryId) {
    const category = loadCategory(db, input.categoryId);
    if (!category) throw new ValidationError('Invalid categoryId');
  }

  let lifecycle = row.lifecycle_status;
  if (input.lifecycleStatus) {
    lifecycle = assetLifecycleFromGraphql(input.lifecycleStatus);
    assertAssetLifecycle(lifecycle);
    if (RETIRED_OR_DISPOSED.has(lifecycle)) {
      if (row.assigned_user_id || row.assigned_department_id) {
        throw new ValidationError('Clear assignment before setting Retired or Disposed');
      }
    }
  }

  const uniqueId = input.uniqueIdentifier !== undefined
    ? input.uniqueIdentifier.trim()
    : row.unique_identifier;
  const duplicate = findDuplicateIdentifier(db, uniqueId, id);
  const duplicateWarning = duplicate
    ? `Another asset (${duplicate.system_asset_id}) uses this unique identifier`
    : null;

  const prev = {
    name: row.name,
    categoryId: row.category_id,
    uniqueIdentifier: row.unique_identifier,
    manufacturer: row.manufacturer,
    model: row.model,
    lifecycleStatus: row.lifecycle_status,
    notes: row.notes,
  };

  db.prepare(`
    UPDATE asset SET
      name = COALESCE(?, name),
      category_id = COALESCE(?, category_id),
      unique_identifier = COALESCE(?, unique_identifier),
      manufacturer = COALESCE(?, manufacturer),
      model = COALESCE(?, model),
      lifecycle_status = ?,
      notes = COALESCE(?, notes),
      updated_at = datetime('now')
    WHERE id = ?
  `).run(
    input.name?.trim() ?? null,
    input.categoryId ?? null,
    input.uniqueIdentifier?.trim() ?? null,
    input.manufacturer?.trim() ?? null,
    input.model?.trim() ?? null,
    lifecycle,
    input.notes !== undefined ? (input.notes?.trim() ?? null) : null,
    id,
  );

  rebuildAssetFts(db, id);

  audit(db, {
    entityType: 'Asset',
    entityId: id,
    action: 'asset_updated',
    actorId,
    previousValues: prev,
    newValues: {
      name: input.name?.trim() ?? prev.name,
      categoryId: input.categoryId ?? prev.categoryId,
      uniqueIdentifier: uniqueId,
      lifecycleStatus: lifecycle,
    },
  });

  return {
    asset: getAssetRecord(db, id),
    duplicateWarning,
  };
}

export function deleteAsset(db, actorId, id) {
  const row = loadAssetRow(db, id);
  if (!row || row.deleted_at) throw new NotFoundError('Asset not found');

  db.prepare(`
    UPDATE asset
    SET deleted_at = datetime('now'),
        updated_at = datetime('now')
    WHERE id = ?
  `).run(id);

  rebuildAssetFts(db, id);

  audit(db, {
    entityType: 'Asset',
    entityId: id,
    action: 'asset_deleted',
    actorId,
    previousValues: { deletedAt: null },
    newValues: { deletedAt: new Date().toISOString() },
  });

  return getAssetRecord(db, id, { allowDeleted: true });
}

export function listAssets(db, { search, filter = {}, sort = null, page = {} } = {}) {
  const mappedFilter = mapAssetFilterInput(filter);
  if (search) mappedFilter.search = search;
  else if (mappedFilter.search) search = mappedFilter.search;

  const { ids, totalCount } = searchAssetIds(db, {
    search: search ?? mappedFilter.search,
    filter: mappedFilter,
    sort: mapAssetSortInput(sort),
    page,
  });

  const pageNum = Math.max(1, page.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, page.pageSize ?? 20));
  const items = ids.map((id) => getAssetRecord(db, id, {
    allowDeleted: Boolean(mappedFilter.includeDeleted),
  }));

  return {
    items,
    totalCount,
    page: pageNum,
    pageSize,
  };
}
