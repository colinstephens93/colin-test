import { RETIRED_OR_DISPOSED } from '../../constants/assetStatuses.js';
import { NotFoundError, ValidationError } from '../../errors/index.js';
import { dispatch, Events } from '../notificationDispatcher.js';
import { audit } from '../auditContext.js';
import { getAssetRecord, loadAssetRow } from './assetRecordService.js';

function assertAssignable(asset) {
  if (RETIRED_OR_DISPOSED.has(asset.lifecycle_status)) {
    throw new ValidationError('Retired or disposed assets cannot be assigned');
  }
}

export function assignAsset(db, actorId, assetId, { userId = null, departmentId = null } = {}) {
  if (!userId && !departmentId) {
    throw new ValidationError('Provide userId or departmentId');
  }
  if (userId && departmentId) {
    throw new ValidationError('Assign to a user or department, not both');
  }

  const asset = loadAssetRow(db, assetId);
  if (!asset || asset.deleted_at) throw new NotFoundError('Asset not found');
  assertAssignable(asset);

  if (userId) {
    const user = db.prepare(
      `SELECT id FROM users WHERE id = ? AND status = 'active'`,
    ).get(userId);
    if (!user) throw new ValidationError('Assigned user not found or inactive');
  }
  if (departmentId) {
    const dept = db.prepare('SELECT id FROM department WHERE id = ?').get(departmentId);
    if (!dept) throw new ValidationError('Department not found');
  }

  const prev = {
    assignedUserId: asset.assigned_user_id,
    assignedDepartmentId: asset.assigned_department_id,
    lifecycleStatus: asset.lifecycle_status,
  };

  const nextStatus = userId || departmentId ? 'In Use' : asset.lifecycle_status;

  db.prepare(`
    UPDATE asset
    SET assigned_user_id = ?,
        assigned_department_id = ?,
        assigned_at = datetime('now'),
        assigned_by = ?,
        lifecycle_status = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(userId, departmentId, actorId, nextStatus, assetId);

  audit(db, {
    entityType: 'Asset',
    entityId: assetId,
    action: 'asset_assigned',
    actorId,
    previousValues: prev,
    newValues: { assignedUserId: userId, assignedDepartmentId: departmentId, lifecycleStatus: nextStatus },
  });

  if (userId) {
    dispatch(Events.ASSET_ASSIGNED, {
      assetId,
      assetNumber: asset.system_asset_id,
      assetName: asset.name,
      assignedUserId: userId,
    });
  }

  return getAssetRecord(db, assetId);
}

export function unassignAsset(db, actorId, assetId) {
  const asset = loadAssetRow(db, assetId);
  if (!asset || asset.deleted_at) throw new NotFoundError('Asset not found');

  const prev = {
    assignedUserId: asset.assigned_user_id,
    assignedDepartmentId: asset.assigned_department_id,
    lifecycleStatus: asset.lifecycle_status,
  };

  const nextStatus = asset.lifecycle_status === 'In Use' ? 'In Stock' : asset.lifecycle_status;

  db.prepare(`
    UPDATE asset
    SET assigned_user_id = NULL,
        assigned_department_id = NULL,
        assigned_at = NULL,
        assigned_by = NULL,
        lifecycle_status = ?,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(nextStatus, assetId);

  audit(db, {
    entityType: 'Asset',
    entityId: assetId,
    action: 'asset_unassigned',
    actorId,
    previousValues: prev,
    newValues: {
      assignedUserId: null,
      assignedDepartmentId: null,
      lifecycleStatus: nextStatus,
    },
  });

  return getAssetRecord(db, assetId);
}
