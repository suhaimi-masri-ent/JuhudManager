
import { AppError } from "../core/errors.js";
import {
  createLoginEmailFingerprints,
  normalizeLoginEmail
} from "./identity-fingerprint.js";
import { hashPassword } from "./password-hasher.js";

const OWNER_EMAIL = "al.masri.ent@gmail.com";
const OTP_TTL_MINUTES = 5;
const OTP_RESEND_SECONDS = 60;
const OTP_MAX_ATTEMPTS = 5;
const IP_WINDOW_MINUTES = 60;
const IP_MAX_REQUESTS = 5;

const SERVICE_ACTOR = "super-admin-bootstrap-service";

function id() {
  return crypto.randomUUID();
}

function iso(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("Invalid timestamp.");
  }

  return date.toISOString();
}

function validateDb(db) {
  if (
    !db ||
    typeof db.prepare !== "function" ||
    typeof db.batch !== "function"
  ) {
    throw new TypeError("A Cloudflare D1 database binding is required.");
  }
}

function validateSecret(secret, label) {
  if (
    typeof secret !== "string" ||
    new TextEncoder().encode(secret).byteLength < 32
  ) {
    throw new AppError(
      "BOOTSTRAP_CONFIGURATION_INVALID",
      `${label} tidak dikonfigurasi dengan betul.`,
      503
    );
  }
}

function validateIp(ip) {
  if (
    typeof ip !== "string" ||
    ip.length < 2 ||
    ip.length > 64 ||
    /[\r\n\0]/.test(ip)
  ) {
    throw new AppError(
      "TRUSTED_CLIENT_IP_UNAVAILABLE",
      "Permintaan tidak dapat diproses buat masa ini.",
      503
    );
  }

  return ip;
}

async function hmacDigest(secret, purpose, value) {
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
    encoder.encode(`JUHUDMANAGER:${purpose}:${value}`)
  );

  return Array.from(new Uint8Array(signature))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

function generateOtp() {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);

  return String(bytes[0] % 1000000).padStart(6, "0");
}

async function createOtpDigest(otp, challengeId, secret) {
  return hmacDigest(
    secret,
    "SUPER_ADMIN_BOOTSTRAP_OTP",
    `${challengeId}:${otp}`
  );
}

async function checkBootstrapIpRateLimit({
  db,
  ip,
  secret,
  now
}) {
  const subjectHash = await hmacDigest(
    secret,
    "SUPER_ADMIN_BOOTSTRAP_IP",
    ip
  );

  const timestamp = iso(now);
  const windowStart = new Date(
    new Date(timestamp).getTime() -
    IP_WINDOW_MINUTES * 60 * 1000
  ).toISOString();

  const result = await db.prepare(`
    INSERT INTO super_admin_bootstrap_otp_rate_limits (
      rate_limit_id,
      scope_type,
      subject_hash,
      window_started_at,
      request_count,
      updated_at
    )
    VALUES (?, 'IP', ?, ?, 1, ?)
    ON CONFLICT(scope_type, subject_hash)
    DO UPDATE SET
      request_count = CASE
        WHEN window_started_at <= ?
          THEN 1
        ELSE request_count + 1
      END,
      window_started_at = CASE
        WHEN window_started_at <= ?
          THEN excluded.window_started_at
        ELSE window_started_at
      END,
      updated_at = excluded.updated_at
    WHERE window_started_at <= ?
       OR request_count < ?
  `).bind(
    id(),
    subjectHash,
    timestamp,
    timestamp,
    windowStart,
    windowStart,
    windowStart,
    IP_MAX_REQUESTS
  ).run();

  return (result.meta?.changes ?? 0) === 1;
}

function auditStatement(
  db,
  {
    action,
    outcome,
    requestId,
    occurredAt,
    reason = null,
    entityId = null
  }
) {
  return db.prepare(`
    INSERT INTO audit_events (
      audit_event_id,
      event_category,
      action,
      outcome,
      actor_type,
      actor_id,
      entity_type,
      entity_id,
      request_id,
      reason,
      event_data_json,
      occurred_at
    )
    VALUES (
      ?, 'AUTHORIZATION', ?, ?, 'SERVICE', ?,
      'SUPER_ADMIN_BOOTSTRAP', ?, ?, ?, '{}', ?
    )
  `).bind(
    id(),
    action,
    outcome,
    SERVICE_ACTOR,
    entityId,
    requestId ?? null,
    reason,
    occurredAt
  );
}

export async function requestSuperAdminBootstrapOtp({
  db,
  clientIp,
  otpHmacSecret,
  rateLimitHmacSecret,
  sendEmail,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);
  validateSecret(otpHmacSecret, "Bootstrap OTP HMAC secret");
  validateSecret(
    rateLimitHmacSecret,
    "Bootstrap rate-limit HMAC secret"
  );

  if (typeof sendEmail !== "function") {
    throw new TypeError("Bootstrap OTP email sender is required.");
  }

  const ip = validateIp(clientIp);
  const timestamp = iso(now);
  const email = normalizeLoginEmail(OWNER_EMAIL);

  const state = await db.prepare(`
    SELECT bootstrap_status
    FROM super_admin_bootstrap_state
    WHERE singleton_id = 1
    LIMIT 1
  `).first();

  if (!state || state.bootstrap_status !== "AVAILABLE") {
    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_UNAVAILABLE",
      "Proses bootstrap Super Admin tidak tersedia.",
      409
    );
  }

  const allowed = await checkBootstrapIpRateLimit({
    db,
    ip,
    secret: rateLimitHmacSecret,
    now
  });

  if (!allowed) {
    await db.prepare(`
      INSERT INTO audit_events (
        audit_event_id, event_category, action, outcome,
        actor_type, actor_id, entity_type, request_id,
        reason, event_data_json, occurred_at
      )
      VALUES (
        ?, 'SECURITY', 'SUPER_ADMIN_BOOTSTRAP_OTP_RATE_LIMITED',
        'DENIED', 'ANONYMOUS', NULL,
        'SUPER_ADMIN_BOOTSTRAP', ?, 'IP_RATE_LIMIT', '{}', ?
      )
    `).bind(id(), requestId ?? null, timestamp).run();

    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_RATE_LIMITED",
      "Terlalu banyak permintaan. Cuba semula kemudian.",
      429
    );
  }

  const keyRing = {
    V1: rateLimitHmacSecret
  };

  const fingerprints = await createLoginEmailFingerprints(
    email,
    keyRing,
    { issuerScope: "GLOBAL" }
  );

  const conditions = fingerprints.map(
    () => "(key_version = ? AND fingerprint = ?)"
  );

  const bindings = [];

  for (const item of fingerprints) {
    bindings.push(item.keyVersion, item.fingerprint);
  }

  const existingIdentity = await db.prepare(`
    SELECT slot_id
    FROM identity_claim_slots
    WHERE identity_type = 'LOGIN_EMAIL'
      AND issuer_scope = 'GLOBAL'
      AND (${conditions.join(" OR ")})
    LIMIT 1
  `).bind(...bindings).first();

  if (existingIdentity) {
    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_IDENTITY_EXISTS",
      "Identiti pemilik telah wujud. Bootstrap tidak boleh diteruskan.",
      409
    );
  }

  const previous = await db.prepare(`
    SELECT challenge_id, resend_after
    FROM super_admin_bootstrap_otp_challenges
    WHERE consumed_at IS NULL
      AND invalidated_at IS NULL
      AND delivery_status IN ('PENDING', 'SENT')
    LIMIT 1
  `).first();

  if (
    previous &&
    new Date(previous.resend_after).getTime() >
      new Date(timestamp).getTime()
  ) {
    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_RESEND_TOO_SOON",
      "Sila tunggu sekurang-kurangnya 60 saat sebelum meminta kod baharu.",
      429
    );
  }

  const challengeId = id();
  const otp = generateOtp();
  const otpDigest = await createOtpDigest(
    otp,
    challengeId,
    otpHmacSecret
  );

  const expiresAt = new Date(
    new Date(timestamp).getTime() +
    OTP_TTL_MINUTES * 60 * 1000
  ).toISOString();

  const resendAfter = new Date(
    new Date(timestamp).getTime() +
    OTP_RESEND_SECONDS * 1000
  ).toISOString();

  const statements = [];

  if (previous) {
    statements.push(
      db.prepare(`
        UPDATE super_admin_bootstrap_otp_challenges
        SET
          invalidated_at = ?,
          invalidation_reason = 'REPLACED_BY_NEW_REQUEST'
        WHERE challenge_id = ?
          AND consumed_at IS NULL
          AND invalidated_at IS NULL
      `).bind(timestamp, previous.challenge_id)
    );
  }

  statements.push(
    db.prepare(`
      INSERT INTO super_admin_bootstrap_otp_challenges (
        challenge_id,
        otp_digest,
        issued_at,
        expires_at,
        resend_after,
        delivery_status
      )
      VALUES (?, ?, ?, ?, ?, 'PENDING')
    `).bind(
      challengeId,
      otpDigest,
      timestamp,
      expiresAt,
      resendAfter
    )
  );

  await db.batch(statements);

  try {
    await sendEmail({
      to: email,
      otp,
      expiresInMinutes: OTP_TTL_MINUTES
    });
  } catch {
    await db.batch([
      db.prepare(`
        UPDATE super_admin_bootstrap_otp_challenges
        SET
          delivery_status = 'FAILED',
          invalidated_at = ?,
          invalidation_reason = 'EMAIL_DELIVERY_FAILED'
        WHERE challenge_id = ?
          AND delivery_status = 'PENDING'
          AND consumed_at IS NULL
          AND invalidated_at IS NULL
      `).bind(timestamp, challengeId),

      auditStatement(db, {
        action: "SUPER_ADMIN_BOOTSTRAP_OTP_DELIVERY_FAILED",
        outcome: "FAILED",
        requestId,
        occurredAt: timestamp,
        reason: "EMAIL_DELIVERY_FAILED",
        entityId: challengeId
      })
    ]);

    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_EMAIL_FAILED",
      "Kod pengesahan tidak dapat dihantar. Sila cuba semula kemudian.",
      503
    );
  }

  const delivery = await db.batch([
    db.prepare(`
      UPDATE super_admin_bootstrap_otp_challenges
      SET delivery_status = 'SENT'
      WHERE challenge_id = ?
        AND delivery_status = 'PENDING'
        AND consumed_at IS NULL
        AND invalidated_at IS NULL
    `).bind(challengeId),

    auditStatement(db, {
      action: "SUPER_ADMIN_BOOTSTRAP_OTP_SENT",
      outcome: "SUCCESS",
      requestId,
      occurredAt: timestamp,
      entityId: challengeId
    })
  ]);

  if ((delivery[0]?.meta?.changes ?? 0) !== 1) {
    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_DELIVERY_CONFLICT",
      "Status penghantaran kod tidak dapat disahkan.",
      409
    );
  }

  return {
    success: true,
    message: "Jika permintaan layak, kod pengesahan telah dihantar ke e-mel pemilik.",
    expiresInMinutes: OTP_TTL_MINUTES,
    resendAfterSeconds: OTP_RESEND_SECONDS
  };
}
