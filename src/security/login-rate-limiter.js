import { normalizeLoginEmail } from "./identity-fingerprint.js";

const WINDOW_MS = 15 * 60 * 1000;
const RETENTION_MS = 24 * 60 * 60 * 1000;
const EMAIL_LIMIT = 5;
const IP_LIMIT = 20;

function validateDependencies({ db, hmacSecret }) {
  if (!db || typeof db.prepare !== "function" ||
      typeof db.batch !== "function") {
    throw new TypeError("D1 database binding is required.");
  }
  if (typeof hmacSecret !== "string" ||
      new TextEncoder().encode(hmacSecret).byteLength < 32) {
    throw new TypeError("Login rate-limit HMAC secret must contain at least 32 bytes.");
  }
}

function validateIp(value) {
  if (typeof value !== "string" || value.length === 0 ||
      value.length > 128 || /[\s,;]/.test(value)) {
    throw new TypeError("A valid trusted client IP is required.");
  }
  return value.toLowerCase();
}

async function hmac(secret, value) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" },
    false, ["sign"]
  );
  const signature = await crypto.subtle.sign("HMAC", key, enc.encode(value));
  return Array.from(new Uint8Array(signature))
    .map(byte => byte.toString(16).padStart(2, "0")).join("");
}

function timeWindow(now) {
  const ms = now instanceof Date ? now.getTime() : new Date(now).getTime();
  if (!Number.isFinite(ms)) throw new TypeError("Invalid login rate-limit timestamp.");
  const start = Math.floor(ms / WINDOW_MS) * WINDOW_MS;
  return {
    started: new Date(start).toISOString(),
    updated: new Date(ms).toISOString(),
    cutoff: new Date(ms - RETENTION_MS).toISOString()
  };
}

function counter(db, scope, hash, window) {
  return db.prepare(`
    INSERT INTO login_rate_limits (
      rate_limit_id, scope_type, subject_hash,
      window_started_at, request_count, updated_at
    )
    VALUES (?, ?, ?, ?, 1, ?)
    ON CONFLICT(scope_type, subject_hash)
    DO UPDATE SET
      window_started_at = excluded.window_started_at,
      request_count = CASE
        WHEN login_rate_limits.window_started_at = excluded.window_started_at
        THEN login_rate_limits.request_count + 1
        ELSE 1
      END,
      updated_at = excluded.updated_at
    RETURNING request_count
  `).bind(`${scope}:${hash}`, scope, hash, window.started, window.updated);
}

function countFrom(result) {
  const count = result?.results?.[0]?.request_count;
  if (!Number.isInteger(count) || count < 1) {
    throw new Error("Unable to verify login rate limit.");
  }
  return count;
}

/**
 * clientIp must come only from CF-Connecting-IP.
 * Invalid email still consumes the IP quota.
 */
export async function checkLoginRateLimit({
  db, email, clientIp, hmacSecret, now = new Date()
}) {
  validateDependencies({ db, hmacSecret });
  const ip = validateIp(clientIp);
  const window = timeWindow(now);
  const statements = [
    db.prepare("DELETE FROM login_rate_limits WHERE window_started_at < ?")
      .bind(window.cutoff)
  ];

  let emailIndex = null;
  let normalized = null;
  try { normalized = normalizeLoginEmail(email); } catch { /* IP quota still applies. */ }

  if (normalized !== null) {
    const hash = await hmac(hmacSecret, `JUHUDMANAGER:LOGIN:EMAIL:${normalized}`);
    emailIndex = statements.length;
    statements.push(counter(db, "EMAIL", hash, window));
  }

  const ipHash = await hmac(hmacSecret, `JUHUDMANAGER:LOGIN:IP:${ip}`);
  const ipIndex = statements.length;
  statements.push(counter(db, "IP", ipHash, window));

  const results = await db.batch(statements);
  const emailCount = emailIndex === null ? null : countFrom(results[emailIndex]);
  const ipCount = countFrom(results[ipIndex]);

  return {
    allowed: (emailCount === null || emailCount <= EMAIL_LIMIT) &&
      ipCount <= IP_LIMIT,
    emailCount,
    ipCount,
    limits: { email: EMAIL_LIMIT, ip: IP_LIMIT, windowMinutes: 15 }
  };
}

export const loginRateLimitConfiguration = Object.freeze({
  windowMinutes: 15,
  emailLimit: EMAIL_LIMIT,
  ipLimit: IP_LIMIT,
  retentionHours: 24
});
