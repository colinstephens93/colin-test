import { randomUUID } from 'crypto';
import { RETIRED_OR_DISPOSED } from '../../constants/assetStatuses.js';
import { NotFoundError, ValidationError } from '../../errors/index.js';
import { audit } from '../auditContext.js';
import { loadAssetRow } from './assetRecordService.js';

export function assertAssetLinkable(db, assetId) {
  const asset = loadAssetRow(db, assetId);
  if (!asset || asset.deleted_at) throw new NotFoundError('Asset not found');
  if (RETIRED_OR_DISPOSED.has(asset.lifecycle_status)) {
    throw new ValidationError('Retired or disposed assets cannot be linked');
  }
  return asset;
}

export function linkAssetToTicket(db, actor, ticketId, assetId) {
  const asset = assertAssetLinkable(db, assetId);
  const ticket = db.prepare(
    `SELECT id, public_number FROM ticket WHERE id = ?`,
  ).get(ticketId);
  if (!ticket) throw new NotFoundError('Ticket not found');

  const linkId = randomUUID();
  try {
    db.prepare(
      `INSERT INTO ticket_asset (id, ticket_id, asset_id, linked_by_user_id)
       VALUES (?, ?, ?, ?)`,
    ).run(linkId, ticketId, assetId, actor.id);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      throw new ValidationError('Asset is already linked to this ticket');
    }
    throw e;
  }

  audit(db, {
    entityType: 'Ticket',
    entityId: ticketId,
    action: 'ticket_asset_linked',
    actorId: actor.id,
    previousValues: {},
    newValues: { assetId, systemAssetId: asset.system_asset_id },
  });
  audit(db, {
    entityType: 'Asset',
    entityId: assetId,
    action: 'asset_ticket_linked',
    actorId: actor.id,
    previousValues: {},
    newValues: { ticketId, ticketPublicNumber: ticket.public_number },
  });

  return true;
}

export function unlinkAssetFromTicket(db, actor, ticketId, assetId) {
  const info = db.prepare(
    'DELETE FROM ticket_asset WHERE ticket_id = ? AND asset_id = ?',
  ).run(ticketId, assetId);
  if (!info.changes) throw new NotFoundError('Asset link not found');

  audit(db, {
    entityType: 'Ticket',
    entityId: ticketId,
    action: 'ticket_asset_unlinked',
    actorId: actor.id,
    previousValues: { assetId },
    newValues: {},
  });
  audit(db, {
    entityType: 'Asset',
    entityId: assetId,
    action: 'asset_ticket_unlinked',
    actorId: actor.id,
    previousValues: { ticketId },
    newValues: {},
  });

  return true;
}

export function linkAssetToChangeRecord(db, actor, changeId, assetId) {
  const asset = assertAssetLinkable(db, assetId);
  const change = db.prepare(
    'SELECT id, public_number FROM change_request WHERE id = ?',
  ).get(changeId);
  if (!change) throw new NotFoundError('Change request not found');

  const linkId = randomUUID();
  try {
    db.prepare(
      `INSERT INTO change_request_asset (id, change_request_id, asset_id, linked_by_user_id)
       VALUES (?, ?, ?, ?)`,
    ).run(linkId, changeId, assetId, actor.id);
  } catch (e) {
    if (String(e.message).includes('UNIQUE')) {
      throw new ValidationError('Asset is already linked');
    }
    throw e;
  }

  audit(db, {
    entityType: 'ChangeRequest',
    entityId: changeId,
    action: 'change_asset_linked',
    actorId: actor.id,
    previousValues: {},
    newValues: { assetId, systemAssetId: asset.system_asset_id },
  });
  audit(db, {
    entityType: 'Asset',
    entityId: assetId,
    action: 'asset_change_linked',
    actorId: actor.id,
    previousValues: {},
    newValues: { changeId, changePublicNumber: change.public_number },
  });

  return { asset, change };
}

export function unlinkAssetFromChangeRecord(db, actor, changeId, assetId) {
  const info = db.prepare(
    'DELETE FROM change_request_asset WHERE change_request_id = ? AND asset_id = ?',
  ).run(changeId, assetId);
  if (!info.changes) throw new NotFoundError('Asset link not found');

  audit(db, {
    entityType: 'ChangeRequest',
    entityId: changeId,
    action: 'change_asset_unlinked',
    actorId: actor.id,
    previousValues: { assetId },
    newValues: {},
  });
  audit(db, {
    entityType: 'Asset',
    entityId: assetId,
    action: 'asset_change_unlinked',
    actorId: actor.id,
    previousValues: { changeId },
    newValues: {},
  });

  return true;
}
