
import { AppError } from "../core/errors.js";

export const OTP_TTL_MINUTES = 5;
export const RESEND_DELAY_SECONDS = 60;
export const MAX_ATTEMPTS = 5;
export const WINDOW_MINUTES = 15;
export const WINDOW_MS = WINDOW_MINUTES * 60 * 1000;
export const RETENTION_MS = 24 * 60 * 60 * 1000;

export function id() {
  return crypto.randomUUID();
}

export function timestamp(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("Invalid registration OTP timestamp.");
  }

  return date.toISOString();
}

export function validateSecret(value, name) {
  if (
    typeof value !== "string" ||
    new TextEncoder().encode(value).byteLength < 32
  ) {
    throw new AppError(
      "REGISTRATION_OTP_CONFIGURATION_INVALID",
      `${name} is not configured correctly.`,
      503
    );
  }
}

export function validateDb(db) {
  if (
    !db ||
    typeof db.prepare !== "function" ||
    typeof db.batch !== "function"
  ) {
    throw new TypeError("A Cloudflare D1 database binding is required.");
  }
}

export function validateIp(value) {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 128 ||
    /[\s,;]/.test(value)
  ) {
    throw new AppError(
      "TRUSTED_CLIENT_IP_UNAVAILABLE",
      "Permintaan tidak dapat diproses buat masa ini.",
      503
    );
  }

  return value.toLowerCase();
}

export function randomOtp() {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(bytes[0] % 1000000).padStart(6, "0");
}

export function randomJourneyAccessToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export async function createJourneyAccessDigest(token, secret) {
  validateSecret(secret, "Registration journey access HMAC secret");

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(
      `JUHUDMANAGER:REGISTRATION_JOURNEY_ACCESS:${token}`
    )
  );

  return Array.from(new Uint8Array(signature))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

export async function createOtpDigest(otp, secret) {
  validateSecret(secret, "Registration OTP HMAC secret");

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(
      `JUHUDMANAGER:REGISTRATION_EMAIL_OTP:${otp}`
    )
  );

  return Array.from(new Uint8Array(signature))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

export function constantTimeEqual(left, right) {
  if (
    typeof left !== "string" ||
    typeof right !== "string"
  ) {
    return false;
  }

  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);

  for (let index = 0; index < length; index += 1) {
    difference |=
      (left.charCodeAt(index) || 0) ^
      (right.charCodeAt(index) || 0);
  }

  return difference === 0;
}

async function hmac(secret, value) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const result = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(value)
  );

  return Array.from(new Uint8Array(result))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function incrementRateLimit({
  db,
  scopeType,
  subject,
  secret,
  now
}) {
  const current = new Date(now).getTime();
  const windowStart = Math.floor(current / WINDOW_MS) * WINDOW_MS;

  const windowStartedAt = new Date(windowStart).toISOString();
  const updatedAt = new Date(current).toISOString();
  const retentionCutoff = new Date(
    current - RETENTION_MS
  ).toISOString();

  const subjectHash = await hmac(
    secret,
    `JUHUDMANAGER:REGISTRATION_EMAIL_OTP_RATE:${scopeType}:${subject}`
  );

  const rateLimitId = `${scopeType}:${subjectHash}`;

  const results = await db.batch([
    db.prepare(`
      DELETE FROM registration_email_otp_rate_limits
      WHERE updated_at < ?
    `).bind(retentionCutoff),

    db.prepare(`
      INSERT INTO registration_email_otp_rate_limits (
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
          WHEN registration_email_otp_rate_limits.window_started_at =
               excluded.window_started_at
          THEN registration_email_otp_rate_limits.request_count + 1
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
    )
  ]);

  return results[1]?.results?.[0]?.request_count ?? 0;
}

export async function applyRequestRateLimit({
  db,
  email,
  ip,
  secret,
  now
}) {
  const [emailCount, ipCount] = await Promise.all([
    incrementRateLimit({
      db,
      scopeType: "EMAIL",
      subject: email,
      secret,
      now
    }),
    incrementRateLimit({
      db,
      scopeType: "IP",
      subject: ip,
      secret,
      now
    })
  ]);

  return emailCount <= 3 && ipCount <= 10;
}

export async function applyConfirmationRateLimit({
  db,
  challengeId,
  ip,
  secret,
  now
}) {
  const [challengeCount, ipCount] = await Promise.all([
    incrementRateLimit({
      db,
      scopeType: "CHALLENGE",
      subject: challengeId,
      secret,
      now
    }),
    incrementRateLimit({
      db,
      scopeType: "IP",
      subject: ip,
      secret,
      now
    })
  ]);

  return challengeCount <= 5 && ipCount <= 20;
}

export async function loadEligibleCase(
  db,
  caseId,
  now = new Date()
) {
  const registration = await db.prepare(`
    SELECT
      c.case_id,
      c.individual_id,
      c.registration_status,
      p.registration_method,
      p.workflow_stage,
      p.expires_at
    FROM registration_cases c
    JOIN registration_case_profiles p
      ON p.case_id = c.case_id
    WHERE c.case_id = ?
    LIMIT 1
  `).bind(caseId).first();

  if (!registration) {
    throw new AppError(
      "REGISTRATION_CASE_NOT_FOUND",
      "Pendaftaran tidak ditemui.",
      404
    );
  }

  const methodAEligible =
    registration.registration_method === "METHOD_A" &&
    registration.registration_status === "EMAIL_VERIFICATION_PENDING" &&
    registration.workflow_stage === "AWAITING_EMAIL_VERIFICATION";

  const methodBEligible =
    registration.registration_method === "METHOD_B" &&
    registration.registration_status === "APPROVED" &&
    registration.workflow_stage === "APPROVED";

  if (!methodAEligible && !methodBEligible) {
    throw new AppError(
      "REGISTRATION_NOT_ELIGIBLE_FOR_EMAIL_VERIFICATION",
      "Pendaftaran tidak layak untuk pengesahan e-mel.",
      409
    );
  }

  // Registration expiry applies to Method A's initial journey.
  // An approved Method B case must remain eligible for account setup.
  if (
    methodAEligible &&
    registration.expires_at &&
    new Date(registration.expires_at).getTime() <=
      new Date(now).getTime()
  ) {
    throw new AppError(
      "REGISTRATION_EXPIRED",
      "Tempoh pendaftaran telah tamat.",
      409
    );
  }

  return registration;
}
