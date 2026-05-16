import { SSO_MODES, ssoModeToGraphql } from '../../constants/userRoles.js';
import { ValidationError } from '../../errors/index.js';
import { audit } from '../auditContext.js';

function rowToGraphql(row) {
  return {
    lockoutThreshold: row.lockout_threshold,
    ssoMode: ssoModeToGraphql(row.sso_mode),
    cognitoUserPoolId: row.cognito_user_pool_id,
    cognitoClientId: row.cognito_client_id,
    cognitoDomain: row.cognito_domain,
    updatedAt: row.updated_at,
  };
}

export function getSystemConfig(db) {
  const row = db.prepare('SELECT * FROM system_config WHERE id = 1').get();
  if (!row) {
    throw new Error('system_config singleton is missing');
  }
  return row;
}

export function getSystemConfigGraphql(db) {
  return rowToGraphql(getSystemConfig(db));
}

/**
 * Effective Cognito settings: DB overrides when set, else process.env.
 */
export function getEffectiveCognitoConfig(db) {
  const row = getSystemConfig(db);
  return {
    userPoolId: row.cognito_user_pool_id || process.env.COGNITO_USER_POOL_ID || null,
    clientId: row.cognito_client_id || process.env.COGNITO_CLIENT_ID || null,
    domain: row.cognito_domain || process.env.COGNITO_DOMAIN || null,
    ssoMode: row.sso_mode,
    lockoutThreshold: row.lockout_threshold,
  };
}

export function updateSystemConfig(db, adminId, patch) {
  const current = getSystemConfig(db);
  const previous = { ...current };

  if (patch.lockoutThreshold !== undefined) {
    if (!Number.isInteger(patch.lockoutThreshold) || patch.lockoutThreshold < 1) {
      throw new ValidationError('lockoutThreshold must be a positive integer');
    }
  }

  if (patch.ssoMode !== undefined && !SSO_MODES.includes(patch.ssoMode)) {
    throw new ValidationError(`Invalid ssoMode: ${patch.ssoMode}`);
  }

  const lockoutThreshold = patch.lockoutThreshold ?? current.lockout_threshold;
  const ssoMode = patch.ssoMode ?? current.sso_mode;
  const cognitoUserPoolId = patch.cognitoUserPoolId !== undefined
    ? patch.cognitoUserPoolId
    : current.cognito_user_pool_id;
  const cognitoClientId = patch.cognitoClientId !== undefined
    ? patch.cognitoClientId
    : current.cognito_client_id;
  const cognitoDomain = patch.cognitoDomain !== undefined
    ? patch.cognitoDomain
    : current.cognito_domain;

  const now = new Date().toISOString();
  db.prepare(`
    UPDATE system_config
    SET lockout_threshold = ?,
        sso_mode = ?,
        cognito_user_pool_id = ?,
        cognito_client_id = ?,
        cognito_domain = ?,
        updated_at = ?
    WHERE id = 1
  `).run(
    lockoutThreshold,
    ssoMode,
    cognitoUserPoolId,
    cognitoClientId,
    cognitoDomain,
    now,
  );

  const updated = getSystemConfig(db);
  audit(db, {
    entityType: 'SystemConfig',
    entityId: '1',
    action: 'system_config_updated',
    actorId: adminId,
    previousValues: {
      lockout_threshold: previous.lockout_threshold,
      sso_mode: previous.sso_mode,
      cognito_user_pool_id: previous.cognito_user_pool_id,
      cognito_client_id: previous.cognito_client_id,
      cognito_domain: previous.cognito_domain,
    },
    newValues: {
      lockout_threshold: updated.lockout_threshold,
      sso_mode: updated.sso_mode,
      cognito_user_pool_id: updated.cognito_user_pool_id,
      cognito_client_id: updated.cognito_client_id,
      cognito_domain: updated.cognito_domain,
    },
  });

  return rowToGraphql(updated);
}
