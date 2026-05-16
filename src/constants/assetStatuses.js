import { ValidationError } from '../errors/index.js';

export const ASSET_LIFECYCLE_STATUSES = Object.freeze([
  'In Stock',
  'In Use',
  'Under Maintenance',
  'Retired',
  'Disposed',
]);

export const RETIRED_OR_DISPOSED = new Set(['Retired', 'Disposed']);

const TO_GQL = {
  'In Stock': 'IN_STOCK',
  'In Use': 'IN_USE',
  'Under Maintenance': 'IN_MAINTENANCE',
  Retired: 'RETIRED',
  Disposed: 'DISPOSED',
};

const FROM_GQL = Object.fromEntries(
  Object.entries(TO_GQL).map(([k, v]) => [v, k]),
);

export function assetLifecycleToGraphql(status) {
  return TO_GQL[status] ?? status;
}

export function assetLifecycleFromGraphql(gql) {
  const s = FROM_GQL[gql];
  if (!s) throw new ValidationError(`Invalid AssetLifecycleStatus: ${gql}`);
  return s;
}

export function assertAssetLifecycle(status) {
  if (!ASSET_LIFECYCLE_STATUSES.includes(status)) {
    throw new ValidationError(`Invalid asset lifecycle status: ${status}`);
  }
}
