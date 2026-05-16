import { createRemoteJWKSet, jwtVerify } from 'jose';
import { ValidationError, AuthenticationError, ForbiddenError } from '../errors/index.js';
import { linkSsoUser } from './user/userService.js';

const {
  COGNITO_USER_POOL_ID,
  COGNITO_CLIENT_ID,
  COGNITO_DOMAIN,
  COGNITO_REDIRECT_URI,
  AWS_REGION = 'us-east-1',
} = process.env;

function issuerUrl(userPoolId, region = AWS_REGION) {
  return `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`;
}

function jwksUrl(userPoolId, region = AWS_REGION) {
  return new URL(`${issuerUrl(userPoolId, region)}/.well-known/jwks.json`);
}

const jwksCache = new Map();

function getJwks(userPoolId, region = AWS_REGION) {
  const key = `${userPoolId}:${region}`;
  if (!jwksCache.has(key)) {
    jwksCache.set(key, createRemoteJWKSet(jwksUrl(userPoolId, region)));
  }
  return jwksCache.get(key);
}

function resolveConfig(configOverride) {
  return {
    userPoolId: configOverride?.userPoolId ?? COGNITO_USER_POOL_ID,
    clientId: configOverride?.clientId ?? COGNITO_CLIENT_ID,
    domain: configOverride?.domain ?? COGNITO_DOMAIN,
    redirectUri: COGNITO_REDIRECT_URI,
    region: AWS_REGION,
  };
}

/**
 * Constructs the OAuth2 authorization URL for the Cognito Hosted UI.
 * @param {{ userPoolId?: string, clientId?: string, domain?: string }} [configOverride]
 * @returns {string}
 */
export function buildAuthorizationUrl(configOverride) {
  const { clientId, domain, redirectUri } = resolveConfig(configOverride);
  if (!domain || !clientId || !redirectUri) {
    throw new Error('Cognito env vars (COGNITO_DOMAIN, COGNITO_CLIENT_ID, COGNITO_REDIRECT_URI) are required');
  }
  const url = new URL(`${domain}/oauth2/authorize`);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('client_id', clientId);
  url.searchParams.set('redirect_uri', redirectUri);
  url.searchParams.set('scope', 'openid email profile');
  return url.toString();
}

/**
 * Exchanges an authorization code for Cognito tokens.
 * @param {string} code
 * @param {{ userPoolId?: string, clientId?: string, domain?: string }} [configOverride]
 * @returns {Promise<{ id_token: string, access_token: string }>}
 */
export async function exchangeCode(code, configOverride) {
  const { clientId, domain, redirectUri } = resolveConfig(configOverride);
  if (!domain || !clientId || !redirectUri) {
    throw new Error('Cognito env vars required for token exchange');
  }
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: clientId,
    redirect_uri: redirectUri,
    code,
  });

  const res = await fetch(`${domain}/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  if (!res.ok) {
    const text = await res.text();
    throw new AuthenticationError(`Cognito token exchange failed: ${text}`);
  }

  return res.json();
}

/**
 * Validates a Cognito ID token and extracts claims.
 *
 * @param {string} idToken
 * @param {{ userPoolId?: string, clientId?: string }} [configOverride]
 * @returns {Promise<{ sub: string, email: string, [key: string]: unknown }>}
 */
export async function validateIdToken(idToken, configOverride) {
  const { userPoolId, clientId, region } = resolveConfig(configOverride);
  if (!userPoolId || !clientId) {
    throw new Error('Cognito user pool and client id are required');
  }
  try {
    const { payload } = await jwtVerify(idToken, getJwks(userPoolId, region), {
      issuer: issuerUrl(userPoolId, region),
      audience: clientId,
    });
    return payload;
  } catch (err) {
    throw new AuthenticationError(`Invalid Cognito token: ${err.message}`);
  }
}

/**
 * Links an SSO session to an existing active user (no auto-provision).
 *
 * @param {{ sub: string, email: string }} claims
 * @param {import('node:sqlite').DatabaseSync} db  write connection
 * @returns {{ id: string, email: string, role: string }}
 */
export function provisionUser(claims, db) {
  const linked = linkSsoUser(db, claims);
  if (!linked) {
    throw new ForbiddenError('SSO account could not be linked');
  }
  const row = db.prepare('SELECT role FROM users WHERE id = ?').get(linked.id);
  return { id: linked.id, email: linked.email, role: row.role };
}
