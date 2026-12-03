
import { normalizeLoginEmail } from "./identity-fingerprint.js";

const WINDOW_MINUTES = 15;
const WINDOW_MS = WINDOW_MINUTES * 60 * 1000;
const RETENTION_MS = 24 * 60 * 60 * 1000;

const EMAIL_LIMIT = 3;
const IP_LIMIT = 10;

function validateDependencies({ db, hmacSecret }) {
  if (!db || typeof db.prepare !== "function" ||
      typeof db.batch !== "function") {
    throw new TypeError("D1 database binding is required.");
  }

  if (
    typeof hmacSecret !== "string" ||
    new TextEncoder().encode(hmacSecret).byteLength < 32
  ) {
    throw new TypeError(
      "Rate limit HMAC secret must contain at least 32 bytes."
    );
  }
}

function validateClientIp(clientIp) {
  if (
    typeof clientIp !== "string" ||
    clientIp.length === 0 ||
    clientIp.length > 128 ||
    /[\s,;]/.test(clientIp)
  ) {
    throw new TypeError("A valid trusted client IP is required.");
  }

  return clientIp.toLowerCase();
}

async function createHmac(secret, message) {
  const encoder = new TextEncoder();

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(message)
  );

  return Array.from(new Uint8Array(signature))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

function getWindow(now) {
  const timestamp = now instanceof Date
    ? now.getTime()
    : new Date(now).getTime();

  if (!Number.isFinite(timestamp)) {
    throw new TypeError("Invalid rate limit timestamp.");
  }

  const windowStart = Math.floor(timestamp / WINDOW_MS) * WINDOW_MS;

  return {
    windowStartedAt: new Date(windowStart).toISOString(),
    updatedAt: new Date(timestamp).toISOString(),
    retentionCutoff: new Date(timestamp - RETENTION_MS).toISOString()
  };
}

function createCounterStatement(
  db,
  { scopeType, subjectHash, windowStartedAt, updatedAt }
) {
  const rateLimitId = `${scopeType}:${subjectHash}`;

  return db.prepare(`
    INSERT INTO password_reset_rate_limits (
      rate_limit_id,
      scope_type,
      subject_hash,
      window_started_at,
      request_count,
      updated_at
    )
    VALUES (?, ?, ?, ?, 1, ?)

    ON CONFLICT(scope_type, subject_hash)
    DO UPDATE SET
      window_started_at = excluded.window_started_at,
      request_count = CASE
        WHEN password_reset_rate_limits.window_started_at =
             excluded.window_started_at
        THEN password_reset_rate_limits.request_count + 1
        ELSE 1
      END,
      updated_at = excluded.updated_at

    RETURNING request_count
  `).bind(
    rateLimitId,
    scopeType,
    subjectHash,
    windowStartedAt,
    updatedAt
  );
}

function getCount(batchResult) {
  const count = batchResult?.results?.[0]?.request_count;

  if (!Number.isInteger(count) || count < 1) {
    throw new Error("Unable to verify password reset rate limit.");
  }

  return count;
}

/**
 * clientIp MUST come from the Cloudflare CF-Connecting-IP header.
 * Never pass an IP address supplied in the request body.
 */
export async function checkPasswordResetRateLimit({
  db,
  email,
  clientIp,
  hmacSecret,
  now = new Date()
}) {
  validateDependencies({ db, hmacSecret });

  const trustedIp = validateClientIp(clientIp);
  const window = getWindow(now);

  const statements = [
    db.prepare(`
      DELETE FROM password_reset_rate_limits
      WHERE window_started_at < ?
    `).bind(window.retentionCutoff)
  ];

  let emailStatementIndex = null;

  let normalizedEmail = null;

  try {
    normalizedEmail = normalizeLoginEmail(email);
  } catch {
    // Invalid email still consumes the IP quota.
  }

  if (normalizedEmail !== null) {
    const emailHash = await createHmac(
      hmacSecret,
      `JUHUDMANAGER:PASSWORD_RESET:EMAIL:${normalizedEmail}`
    );

    emailStatementIndex = statements.length;

    statements.push(
      createCounterStatement(db, {
        scopeType: "EMAIL",
        subjectHash: emailHash,
        windowStartedAt: window.windowStartedAt,
        updatedAt: window.updatedAt
      })
    );
  }

  const ipHash = await createHmac(
    hmacSecret,
    `JUHUDMANAGER:PASSWORD_RESET:IP:${trustedIp}`
  );

  const ipStatementIndex = statements.length;

  statements.push(
    createCounterStatement(db, {
      scopeType: "IP",
      subjectHash: ipHash,
      windowStartedAt: window.windowStartedAt,
      updatedAt: window.updatedAt
    })
  );

  // D1 batch executes the counter updates atomically.
  const results = await db.batch(statements);

  const emailCount = emailStatementIndex === null
    ? null
    : getCount(results[emailStatementIndex]);

  const ipCount = getCount(results[ipStatementIndex]);

  const emailAllowed =
    emailCount === null || emailCount <= EMAIL_LIMIT;

  const ipAllowed = ipCount <= IP_LIMIT;

  return {
    allowed: emailAllowed && ipAllowed,
    emailCount,
    ipCount,
    limits: {
      email: EMAIL_LIMIT,
      ip: IP_LIMIT,
      windowMinutes: WINDOW_MINUTES
    }
  };
}

export const passwordResetRateLimitConfiguration =
  Object.freeze({
    windowMinutes: WINDOW_MINUTES,
    emailLimit: EMAIL_LIMIT,
    ipLimit: IP_LIMIT,
    retentionHours: 24
  });
