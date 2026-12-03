
import {
  isValidResetTokenFormat
} from "./reset-token.js";

const WINDOW_MINUTES = 15;
const WINDOW_MS = WINDOW_MINUTES * 60 * 1000;
const RETENTION_MS = 24 * 60 * 60 * 1000;

const TOKEN_LIMIT = 5;
const IP_LIMIT = 20;

function validateDependencies({ db, hmacSecret }) {
  if (
    !db ||
    typeof db.prepare !== "function" ||
    typeof db.batch !== "function"
  ) {
    throw new TypeError("D1 database binding is required.");
  }

  if (
    typeof hmacSecret !== "string" ||
    new TextEncoder().encode(hmacSecret).byteLength < 32
  ) {
    throw new TypeError(
      "Confirmation rate limit HMAC secret must contain at least 32 bytes."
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
    {
      name: "HMAC",
      hash: "SHA-256"
    },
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
    retentionCutoff: new Date(
      timestamp - RETENTION_MS
    ).toISOString()
  };
}

function createCounterStatement(
  db,
  {
    scopeType,
    subjectHash,
    windowStartedAt,
    updatedAt
  }
) {
  const rateLimitId = `${scopeType}:${subjectHash}`;

  return db.prepare(`
    INSERT INTO password_reset_confirmation_rate_limits (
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
        WHEN password_reset_confirmation_rate_limits.window_started_at =
             excluded.window_started_at
        THEN password_reset_confirmation_rate_limits.request_count + 1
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
    throw new Error(
      "Unable to verify password reset confirmation rate limit."
    );
  }

  return count;
}

export async function checkPasswordResetConfirmationRateLimit({
  db,
  token,
  clientIp,
  hmacSecret,
  now = new Date()
}) {
  validateDependencies({ db, hmacSecret });

  const trustedIp = validateClientIp(clientIp);
  const window = getWindow(now);

  const statements = [
    db.prepare(`
      DELETE FROM password_reset_confirmation_rate_limits
      WHERE window_started_at < ?
    `).bind(window.retentionCutoff)
  ];

  let tokenStatementIndex = null;

  if (isValidResetTokenFormat(token)) {
    const tokenHash = await createHmac(
      hmacSecret,
      `JUHUDMANAGER:PASSWORD_RESET_CONFIRM:TOKEN:${token}`
    );

    tokenStatementIndex = statements.length;

    statements.push(
      createCounterStatement(db, {
        scopeType: "TOKEN",
        subjectHash: tokenHash,
        windowStartedAt: window.windowStartedAt,
        updatedAt: window.updatedAt
      })
    );
  }

  const ipHash = await createHmac(
    hmacSecret,
    `JUHUDMANAGER:PASSWORD_RESET_CONFIRM:IP:${trustedIp}`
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

  // Counter updates are atomic within the D1 batch.
  const results = await db.batch(statements);

  const tokenCount = tokenStatementIndex === null
    ? null
    : getCount(results[tokenStatementIndex]);

  const ipCount = getCount(results[ipStatementIndex]);

  return {
    allowed:
      (tokenCount === null || tokenCount <= TOKEN_LIMIT) &&
      ipCount <= IP_LIMIT,
    tokenCount,
    ipCount,
    limits: {
      token: TOKEN_LIMIT,
      ip: IP_LIMIT,
      windowMinutes: WINDOW_MINUTES
    }
  };
}

export const passwordResetConfirmationRateLimitConfiguration =
  Object.freeze({
    windowMinutes: WINDOW_MINUTES,
    tokenLimit: TOKEN_LIMIT,
    ipLimit: IP_LIMIT,
    retentionHours: 24
  });
