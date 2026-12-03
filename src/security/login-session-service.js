import {
  createLoginEmailFingerprints,
  normalizeLoginEmail
} from "./identity-fingerprint.js";
import { verifyPassword } from "./password-hasher.js";
import { checkLoginRateLimit } from "./login-rate-limiter.js";

const IDENTITY_SQL = `
  SELECT DISTINCT
    u.user_id,
    u.account_status,
    c.password_hash,
    c.hash_algorithm,
    c.credential_version
  FROM identity_fingerprints f
  JOIN identity_claims ic ON ic.claim_id = f.claim_id
  JOIN identity_claim_slots s
    ON s.fingerprint_id = f.fingerprint_id
   AND s.key_version = f.key_version
   AND s.claim_id = f.claim_id
   AND s.fingerprint = f.fingerprint
   AND s.identity_type = 'LOGIN_EMAIL'
   AND s.issuer_scope = 'GLOBAL'
  JOIN individual_account_links l
    ON l.individual_id = ic.individual_id
   AND l.link_status = 'ACTIVE'
  JOIN individuals i
    ON i.individual_id = ic.individual_id
   AND i.individual_status = 'ACTIVE'
  JOIN user_accounts u ON u.user_id = l.user_id
  JOIN user_credentials c ON c.user_id = u.user_id
  WHERE ic.identity_type = 'LOGIN_EMAIL'
    AND ic.issuer_scope = ?
    AND ic.claim_status = 'VERIFIED'
    AND f.normalization_version = ?
    AND u.account_status IN ('ACTIVE', 'LIMITED')
    AND (%FINGERPRINT_CONDITIONS%)
`;

const GENERIC_LOGIN_FAILURE = Object.freeze({
  success: false,
  message: "E-mel atau kata laluan tidak sah, atau akaun tidak dibenarkan log masuk."
});

const IDLE_MS = 30 * 60 * 1000;
const ABSOLUTE_MS = 12 * 60 * 60 * 1000;

function id() { return crypto.randomUUID(); }

function iso(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) throw new TypeError("Invalid timestamp.");
  return date.toISOString();
}

function validateDb(db) {
  if (!db || typeof db.prepare !== "function" ||
      typeof db.batch !== "function") {
    throw new TypeError("A Cloudflare D1 database binding is required.");
  }
}

function validateSecret(secret, label) {
  if (typeof secret !== "string" ||
      new TextEncoder().encode(secret).byteLength < 32) {
    throw new TypeError(`${label} must contain at least 32 bytes.`);
  }
}

async function digest(secret, purpose, value) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" },
    false, ["sign"]
  );
  const signature = await crypto.subtle.sign(
    "HMAC", key, enc.encode(`JUHUDMANAGER:${purpose}:${value}`)
  );
  return Array.from(new Uint8Array(signature))
    .map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function token() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function bearer(requestOrToken) {
  if (typeof requestOrToken === "string") return requestOrToken;
  const header = requestOrToken?.headers?.get("Authorization") || "";
  const match = /^Bearer ([A-Za-z0-9_-]{40,})$/.exec(header);
  return match?.[1] || null;
}

async function resolveAccounts(db, fingerprints) {
  const conditions = fingerprints.map(() => "(f.key_version = ? AND f.fingerprint = ?)");
  const sql = IDENTITY_SQL.replace("%FINGERPRINT_CONDITIONS%", conditions.join(" OR "));
  const bindings = ["GLOBAL", fingerprints[0].normalizationVersion];
  for (const item of fingerprints) bindings.push(item.keyVersion, item.fingerprint);
  const result = await db.prepare(sql).bind(...bindings).all();
  return result.results ?? [];
}

async function appendKnownFailure(db, userId, requestId, now) {
  await db.prepare(`
    INSERT INTO user_auth_events (
      auth_event_id, user_id, event_type, actor_type,
      actor_id, reason, request_id, occurred_at
    )
    VALUES (?, ?, 'AUTHENTICATION_FAILED', 'SERVICE',
      'login-session-service', 'INVALID_CREDENTIALS', ?, ?)
  `).bind(id(), userId, requestId ?? null, now).run();
}

export async function login({
  db, email, password, clientIp, userAgent = null,
  keyRing, rateLimitHmacSecret, sessionTokenHmacSecret,
  requestId = null, now = new Date()
}) {
  validateDb(db);
  if (!keyRing || typeof keyRing !== "object" ||
      Array.isArray(keyRing) || Object.keys(keyRing).length === 0) {
    throw new TypeError("Identity fingerprint key ring is required.");
  }
  validateSecret(rateLimitHmacSecret, "Login rate-limit HMAC secret");
  validateSecret(sessionTokenHmacSecret, "Session token HMAC secret");
  if (typeof password !== "string" || password.length === 0 ||
      password.length > 1024) return { ...GENERIC_LOGIN_FAILURE };

  const timestamp = iso(now);
  const rate = await checkLoginRateLimit({
    db, email, clientIp, hmacSecret: rateLimitHmacSecret, now
  });
  if (!rate.allowed) return { ...GENERIC_LOGIN_FAILURE };

  let normalized;
  try { normalized = normalizeLoginEmail(email); }
  catch { return { ...GENERIC_LOGIN_FAILURE }; }

  const fingerprints = await createLoginEmailFingerprints(
    normalized, keyRing, { issuerScope: "GLOBAL" }
  );
  const accounts = await resolveAccounts(db, fingerprints);

  // Fail closed if identity resolution is absent or ambiguous.
  if (accounts.length !== 1) return { ...GENERIC_LOGIN_FAILURE };
  const account = accounts[0];

  if (!["ACTIVE", "LIMITED"].includes(account.account_status) ||
      account.hash_algorithm !== "ARGON2ID") {
    await appendKnownFailure(db, account.user_id, requestId, timestamp);
    return { ...GENERIC_LOGIN_FAILURE };
  }

  const valid = await verifyPassword(password, account.password_hash);
  if (!valid) {
    await appendKnownFailure(db, account.user_id, requestId, timestamp);
    return { ...GENERIC_LOGIN_FAILURE };
  }

  const rawToken = token();
  const tokenHash = await digest(
    sessionTokenHmacSecret, "SESSION_TOKEN", rawToken
  );
  const sessionId = id();
  const absoluteExpiry = new Date(new Date(timestamp).getTime() + ABSOLUTE_MS).toISOString();
  const idleExpiry = new Date(Math.min(
    new Date(timestamp).getTime() + IDLE_MS,
    new Date(absoluteExpiry).getTime()
  )).toISOString();

  const ipHash = clientIp
    ? await digest(sessionTokenHmacSecret, "SESSION_IP", clientIp)
    : null;
  const userAgentHash = userAgent
    ? await digest(sessionTokenHmacSecret, "SESSION_UA", userAgent.slice(0, 512))
    : null;

  await db.batch([
    db.prepare(`
      INSERT INTO user_sessions (
        session_id, user_id, token_hash, credential_version,
        created_at, last_seen_at, idle_expires_at, absolute_expires_at,
        ip_hash, user_agent_hash, created_by
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'login-session-service')
    `).bind(
      sessionId, account.user_id, tokenHash, account.credential_version,
      timestamp, timestamp, idleExpiry, absoluteExpiry, ipHash, userAgentHash
    ),
    db.prepare(`
      INSERT INTO user_auth_events (
        auth_event_id, user_id, session_id, event_type, actor_type,
        actor_id, request_id, event_data_json, occurred_at
      )
      VALUES (?, ?, ?, 'SESSION_CREATED', 'USER', ?, ?, ?, ?)
    `).bind(
      id(), account.user_id, sessionId, account.user_id, requestId ?? null,
      JSON.stringify({ credentialVersion: account.credential_version }), timestamp
    ),
    db.prepare(`
      INSERT INTO user_auth_events (
        auth_event_id, user_id, session_id, event_type, actor_type,
        actor_id, request_id, occurred_at
      )
      VALUES (?, ?, ?, 'AUTHENTICATION_SUCCEEDED', 'USER', ?, ?, ?)
    `).bind(id(), account.user_id, sessionId, account.user_id, requestId ?? null, timestamp)
  ]);

  return {
    success: true,
    token: rawToken,
    tokenType: "Bearer",
    expiresAt: idleExpiry,
    absoluteExpiresAt: absoluteExpiry
  };
}

async function findSession(db, rawToken, secret) {
  const tokenHash = await digest(secret, "SESSION_TOKEN", rawToken);
  return db.prepare(`
    SELECT s.session_id, s.user_id, s.credential_version,
      s.created_at, s.last_seen_at, s.idle_expires_at,
      s.absolute_expires_at, s.revoked_at,
      u.account_status, c.credential_version AS current_credential_version
    FROM user_sessions s
    JOIN user_accounts u ON u.user_id = s.user_id
    JOIN user_credentials c ON c.user_id = s.user_id
    WHERE s.token_hash = ?
    LIMIT 1
  `).bind(tokenHash).first();
}

function sessionIsValid(row, now) {
  if (!row || row.revoked_at !== null ||
      !["ACTIVE", "LIMITED"].includes(row.account_status) ||
      row.credential_version !== row.current_credential_version) return false;
  const t = new Date(now).getTime();
  return Number.isFinite(t) &&
    new Date(row.idle_expires_at).getTime() > t &&
    new Date(row.absolute_expires_at).getTime() > t;
}

export async function validateSession({
  db, request, token: suppliedToken, sessionTokenHmacSecret, now = new Date()
}) {
  validateDb(db);
  validateSecret(sessionTokenHmacSecret, "Session token HMAC secret");
  const rawToken = bearer(suppliedToken ?? request);
  if (!rawToken) return { success: false };
  const row = await findSession(db, rawToken, sessionTokenHmacSecret);
  if (!sessionIsValid(row, iso(now))) return { success: false };
  return {
    success: true,
    userId: row.user_id,
    sessionId: row.session_id,
    expiresAt: row.idle_expires_at,
    absoluteExpiresAt: row.absolute_expires_at
  };
}

export async function renewSession({
  db, request, sessionTokenHmacSecret, requestId = null, now = new Date()
}) {
  validateDb(db);
  validateSecret(sessionTokenHmacSecret, "Session token HMAC secret");
  const rawToken = bearer(request);
  if (!rawToken) return { success: false };
  const timestamp = iso(now);
  const row = await findSession(db, rawToken, sessionTokenHmacSecret);
  if (!sessionIsValid(row, timestamp)) return { success: false };

  const newIdleExpiry = new Date(Math.min(
    new Date(timestamp).getTime() + IDLE_MS,
    new Date(row.absolute_expires_at).getTime()
  )).toISOString();

  await db.batch([
    db.prepare(`
      UPDATE user_sessions
      SET last_seen_at = ?, idle_expires_at = ?
      WHERE session_id = ? AND revoked_at IS NULL
        AND credential_version = ?
        AND idle_expires_at > ? AND absolute_expires_at > ?
    `).bind(
      timestamp, newIdleExpiry, row.session_id,
      row.credential_version, timestamp, timestamp
    ),
    db.prepare(`
      INSERT INTO user_auth_events (
        auth_event_id, user_id, session_id, event_type, actor_type,
        actor_id, request_id, occurred_at
      )
      SELECT ?, ?, ?, 'SESSION_RENEWED', 'USER', ?, ?, ?
      WHERE EXISTS (
        SELECT 1 FROM user_sessions
        WHERE session_id = ? AND last_seen_at = ?
          AND idle_expires_at = ? AND revoked_at IS NULL
      )
    `).bind(
      id(), row.user_id, row.session_id, row.user_id, requestId ?? null,
      timestamp, row.session_id, timestamp, newIdleExpiry
    )
  ]);

  return {
    success: true,
    expiresAt: newIdleExpiry,
    absoluteExpiresAt: row.absolute_expires_at
  };
}

export async function logout({
  db, request, sessionTokenHmacSecret, requestId = null, now = new Date()
}) {
  validateDb(db);
  validateSecret(sessionTokenHmacSecret, "Session token HMAC secret");
  const rawToken = bearer(request);
  if (!rawToken) return { success: true };
  const timestamp = iso(now);
  const tokenHash = await digest(sessionTokenHmacSecret, "SESSION_TOKEN", rawToken);
  const row = await db.prepare(`
    SELECT session_id, user_id FROM user_sessions
    WHERE token_hash = ? AND revoked_at IS NULL
  `).bind(tokenHash).first();
  if (!row) return { success: true };

  await db.batch([
    db.prepare(`
      UPDATE user_sessions
      SET revoked_at = ?, revocation_reason = 'USER_LOGOUT'
      WHERE session_id = ? AND revoked_at IS NULL
    `).bind(timestamp, row.session_id),
    db.prepare(`
      INSERT INTO user_auth_events (
        auth_event_id, user_id, session_id, event_type, actor_type,
        actor_id, reason, request_id, occurred_at
      )
      SELECT ?, ?, ?, 'SESSION_REVOKED', 'USER', ?,
        'USER_LOGOUT', ?, ?
      WHERE EXISTS (
        SELECT 1 FROM user_sessions
        WHERE session_id = ? AND revoked_at = ?
          AND revocation_reason = 'USER_LOGOUT'
      )
    `).bind(
      id(), row.user_id, row.session_id, row.user_id,
      requestId ?? null, timestamp, row.session_id, timestamp
    )
  ]);
  return { success: true };
}

export const loginSessionConfiguration = Object.freeze({
  idleMinutes: 30,
  absoluteHours: 12,
  tokenBytes: 32,
  tokenDigest: "HMAC-SHA-256",
  allowedAccountStatuses: ["ACTIVE", "LIMITED"]
});

export const loginFailureResponse = GENERIC_LOGIN_FAILURE;
