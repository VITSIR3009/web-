import { EncryptJWT, jwtDecrypt } from 'jose';
import * as oidc from 'openid-client';
import { getAuthorizedUser } from './identity.mjs';

const issuer = new URL('https://accounts.google.com');
const sessionTtl = 8 * 60 * 60;
const flowTtl = 10 * 60;

export function getAuthSettings() {
  const { APP_ORIGIN, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, SESSION_SECRET, ALLOWED_GMAILS } = process.env;
  if (!APP_ORIGIN || !GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET ||
      !/^[0-9a-f]{64}$/i.test(SESSION_SECRET ?? '') || !ALLOWED_GMAILS) return null;
  let origin;
  try {
    origin = new URL(APP_ORIGIN);
  } catch {
    return null;
  }
  const secure = origin.protocol === 'https:';
  const loopback = origin.hostname === 'localhost' || origin.hostname === '127.0.0.1';
  if (origin.href !== origin.origin + '/' || (!secure && !(origin.protocol === 'http:' && loopback))) return null;

  const allowedEmails = new Set(ALLOWED_GMAILS.split(',').map((email) => email.trim().toLowerCase()).filter(Boolean));
  if (![...allowedEmails].some((email) => email.endsWith('@gmail.com'))) return null;
  const prefix = secure ? '__Host-' : '';
  return {
    origin, clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET,
    key: Buffer.from(SESSION_SECRET, 'hex'), allowedEmails,
    sessionCookie: prefix + 'verbale_session', flowCookie: prefix + 'verbale_oauth',
    cookieOptions: { secure, httpOnly: true, sameSite: 'lax', path: '/' },
  };
}

async function googleConfiguration(settings) {
  const config = await oidc.discovery(issuer, settings.clientId, settings.clientSecret);
  oidc.enableNonRepudiationChecks(config);
  return config;
}

function callbackUrl(settings) {
  return new URL('/auth/callback', settings.origin);
}

function seal(payload, settings, audience, maxAge) {
  return new EncryptJWT(payload)
    .setProtectedHeader({ alg: 'dir', enc: 'A256GCM' })
    .setIssuer(settings.origin.origin)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + maxAge)
    .encrypt(settings.key);
}

async function open(token, settings, audience) {
  if (!token) return null;
  try {
    const { payload } = await jwtDecrypt(token, settings.key, {
      issuer: settings.origin.origin, audience,
      keyManagementAlgorithms: ['dir'], contentEncryptionAlgorithms: ['A256GCM'],
      requiredClaims: ['exp', 'iat'],
    });
    return payload;
  } catch {
    return null;
  }
}

export async function beginGoogleLogin(settings) {
  const config = await googleConfiguration(settings);
  const verifier = oidc.randomPKCECodeVerifier();
  const state = oidc.randomState();
  const nonce = oidc.randomNonce();
  const location = oidc.buildAuthorizationUrl(config, {
    redirect_uri: callbackUrl(settings).href,
    scope: 'openid email profile',
    code_challenge_method: 'S256',
    code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
    state, nonce, prompt: 'select_account',
  });
  const token = await seal({ verifier, nonce, state }, settings, 'google-flow', flowTtl);
  return { location, token, maxAge: flowTtl };
}

export async function completeGoogleLogin(settings, flowToken, search) {
  const flow = await open(flowToken, settings, 'google-flow');
  if (!flow) return null;
  const config = await googleConfiguration(settings);
  const url = callbackUrl(settings);
  url.search = search;
  const response = await oidc.authorizationCodeGrant(config, url, {
    pkceCodeVerifier: flow.verifier, expectedState: flow.state, expectedNonce: flow.nonce,
  });
  const user = getAuthorizedUser(response.claims(), settings.allowedEmails);
  if (!user) return null;
  const token = await seal({ sub: user.id, email: user.email, name: user.name }, settings, 'session', sessionTtl);
  return { token, maxAge: sessionTtl };
}

export async function readSession(cookies, settings = getAuthSettings()) {
  if (!settings) return null;
  const claims = await open(cookies.get(settings.sessionCookie)?.value, settings, 'session');
  if (!claims || typeof claims.sub !== 'string' || typeof claims.email !== 'string' ||
      !settings.allowedEmails.has(claims.email)) return null;
  return { id: claims.sub, email: claims.email, name: claims.name };
}
