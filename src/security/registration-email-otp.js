
import { AppError } from "../core/errors.js";
import {
  createLoginEmailFingerprints,
  normalizeLoginEmail
} from "./identity-fingerprint.js";

const OTP_TTL_MINUTES = 5;
const RESEND_DELAY_SECONDS = 60;
const MAX_ATTEMPTS = 5;
const WINDOW_MINUTES = 15;
const WINDOW_MS = WINDOW_MINUTES * 60 * 1000;
const RETENTION_MS = 24 * 60 * 60 * 1000;

function id() {
  return crypto.randomUUID();
}

function timestamp(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("Invalid registration OTP timestamp.");
  }

  return date.toISOString();
}

function validateSecret(value, name) {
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

function validateDb(db) {
  if (
    !db ||
    typeof db.prepare !== "function" ||
    typeof db.batch !== "function"
  ) {
    throw new TypeError("A Cloudflare D1 database binding is required.");
  }
}

function validateIp(value) {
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

function randomOtp() {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return String(bytes[0] % 1000000).padStart(6, "0");
}

function randomJourneyAccessToken() {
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

async function createJourneyAccessDigest(token, secret) {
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
    new TextEncoder().encode(`JUHUDMANAGER:REGISTRATION_EMAIL_OTP:${otp}`)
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
  const retentionCutoff = new Date(current - RETENTION_MS).toISOString();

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

async function applyRequestRateLimit({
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

async function applyConfirmationRateLimit({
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

async function loadEligibleCase(db, caseId) {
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

  if (
    registration.registration_method !== "METHOD_A" ||
    registration.registration_status !== "EMAIL_VERIFICATION_PENDING" ||
    registration.workflow_stage !== "AWAITING_EMAIL_VERIFICATION"
  ) {
    throw new AppError(
      "REGISTRATION_NOT_AWAITING_EMAIL_VERIFICATION",
      "Pendaftaran tidak berada dalam peringkat pengesahan e-mel.",
      409
    );
  }

  if (
    registration.expires_at &&
    new Date(registration.expires_at).getTime() <= Date.now()
  ) {
    throw new AppError(
      "REGISTRATION_EXPIRED",
      "Tempoh pendaftaran telah tamat.",
      409
    );
  }

  return registration;
}

async function getOrCreateEmailClaim({
  db,
  registration,
  fingerprints,
  now
}) {
  const conditions = fingerprints.map(
    () => "(s.key_version = ? AND s.fingerprint = ?)"
  );

  const bindings = [];

  for (const item of fingerprints) {
    bindings.push(item.keyVersion, item.fingerprint);
  }

  const existing = await db.prepare(`
    SELECT DISTINCT
      ic.claim_id,
      ic.individual_id,
      ic.claim_status,
      ic.expires_at
    FROM identity_claim_slots s
    JOIN identity_claims ic
      ON ic.claim_id = s.claim_id
    WHERE s.identity_type = 'LOGIN_EMAIL'
      AND s.issuer_scope = 'GLOBAL'
      AND (${conditions.join(" OR ")})
    LIMIT 2
  `).bind(...bindings).all();

  const matches = existing.results ?? [];

  if (matches.length > 1) {
    throw new AppError(
      "EMAIL_IDENTITY_AMBIGUOUS",
      "Identiti e-mel tidak dapat disahkan.",
      409
    );
  }

  let claimId;

  const statements = [];

  if (matches.length === 1) {
    const claim = matches[0];

    if (
      claim.individual_id !== registration.individual_id ||
      claim.claim_status !== "RESERVED" ||
      !claim.expires_at ||
      new Date(claim.expires_at).getTime() <= new Date(now).getTime()
    ) {
      throw new AppError(
        "EMAIL_IDENTITY_UNAVAILABLE",
        "Alamat e-mel ini tidak boleh digunakan untuk pendaftaran tersebut.",
        409
      );
    }

    claimId = claim.claim_id;

    const stored = await db.prepare(`
      SELECT COUNT(*) AS match_count
      FROM identity_fingerprints
      WHERE claim_id = ?
      AND (
        ${fingerprints.map(() => "(key_version = ? AND fingerprint = ?)").join(" OR ")}
      )
    `).bind(
      claimId,
      ...fingerprints.flatMap(item => [
        item.keyVersion,
        item.fingerprint
      ])
    ).first();

    if ((stored?.match_count ?? 0) !== fingerprints.length) {
      throw new AppError(
        "EMAIL_IDENTITY_MISMATCH",
        "Alamat e-mel berbeza daripada permintaan pengesahan terdahulu.",
        409
      );
    }
  } else {
    claimId = id();

    const reservedAt = timestamp(now);
    const expiresAt = new Date(
      new Date(now).getTime() + 15 * 60 * 1000
    ).toISOString();

    statements.push(
      db.prepare(`
        INSERT INTO identity_claims (
          claim_id,
          individual_id,
          identity_type,
          issuer_scope,
          claim_status,
          reserved_at,
          expires_at,
          created_by,
          updated_by
        )
        VALUES (?, ?, 'LOGIN_EMAIL', 'GLOBAL', 'RESERVED', ?, ?, ?, ?)
      `).bind(
        claimId,
        registration.individual_id,
        reservedAt,
        expiresAt,
        "registration-email-verification",
        "registration-email-verification"
      )
    );

    for (const item of fingerprints) {
      const fingerprintId = id();

      statements.push(
        db.prepare(`
          INSERT INTO identity_fingerprints (
            fingerprint_id,
            claim_id,
            key_version,
            fingerprint,
            normalization_version
          )
          VALUES (?, ?, ?, ?, ?)
        `).bind(
          fingerprintId,
          claimId,
          item.keyVersion,
          item.fingerprint,
          item.normalizationVersion
        )
      );

      statements.push(
        db.prepare(`
          INSERT INTO identity_claim_slots (
            slot_id,
            claim_id,
            fingerprint_id,
            key_version,
            fingerprint,
            identity_type,
            issuer_scope
          )
          VALUES (?, ?, ?, ?, ?, 'LOGIN_EMAIL', 'GLOBAL')
        `).bind(
          id(),
          claimId,
          fingerprintId,
          item.keyVersion,
          item.fingerprint
        )
      );
    }
  }

  const existingLink = await db.prepare(`
    SELECT link_id
    FROM case_identity_claims
    WHERE case_id = ?
      AND claim_id = ?
      AND link_purpose = 'PRIMARY_IDENTITY'
      AND link_status = 'ACTIVE'
    LIMIT 1
  `).bind(registration.case_id, claimId).first();

  if (!existingLink) {
    const linkId = id();
    const createdAt = timestamp(now);

    statements.push(
      db.prepare(`
        INSERT INTO case_identity_claims (
          link_id,
          case_id,
          claim_id,
          individual_id,
          link_purpose,
          created_by,

async function expireReservedEmailClaim({
  db,
  claimId,
  now,
  requestId = null
}) {
  const expiredAt = timestamp(now);
  const service = "registration-email-verification";

  // A challenge that is still usable must retain its claim,
  // even when the original reservation expiry has passed.
  const activeChallenge = await db.prepare(`
    SELECT challenge_id
    FROM registration_email_otp_challenges
    WHERE claim_id = ?
      AND consumed_at IS NULL
      AND invalidated_at IS NULL
      AND delivery_status IN ('PENDING', 'SENT')
      AND expires_at > ?
      AND attempt_count < 5
    LIMIT 1
  `).bind(claimId, expiredAt).first();

  if (activeChallenge) {
    return false;
  }

  const statements = [
    db.prepare(`
      UPDATE identity_claims
      SET claim_status = 'EXPIRED',
          updated_at = ?,
          updated_by = ?
      WHERE claim_id = ?
        AND claim_status = 'RESERVED'
        AND expires_at <= ?
    `).bind(expiredAt, service, claimId, expiredAt),

    db.prepare(`
      UPDATE case_identity_claims
      SET link_status = 'RELEASED',
          released_at = ?,
          release_reason = 'RESERVATION_EXPIRED',
          updated_at = ?,
          updated_by = ?
      WHERE claim_id = ?
        AND link_status = 'ACTIVE'
        AND EXISTS (
          SELECT 1
          FROM identity_claims
          WHERE identity_claims.claim_id = case_identity_claims.claim_id
            AND identity_claims.claim_status = 'EXPIRED'
            AND identity_claims.updated_at = ?
        )
    `).bind(expiredAt, expiredAt, service, claimId, expiredAt),

    db.prepare(`
      INSERT INTO identity_claim_events (
        event_id,
        claim_id,
        event_type,
        from_status,
        to_status,
        actor_type,
        actor_id,
        reason,
        request_id,
        created_at
      )
      SELECT ?, claim_id, 'RESERVATION_EXPIRED',
             'RESERVED', 'EXPIRED',
             'SYSTEM', ?, 'RESERVATION_EXPIRED', ?, ?
      FROM identity_claims
      WHERE claim_id = ?
        AND claim_status = 'EXPIRED'
        AND updated_at = ?
        AND NOT EXISTS (
          SELECT 1
          FROM identity_claim_events
          WHERE identity_claim_events.claim_id = identity_claims.claim_id
            AND identity_claim_events.event_type = 'RESERVATION_EXPIRED'
            AND identity_claim_events.to_status = 'EXPIRED'
        )
    `).bind(
      id(), service, requestId, expiredAt, claimId, expiredAt
    ),

    db.prepare(`
      INSERT INTO case_identity_link_events (
        event_id,
        link_id,
        case_id,
        event_type,
        from_status,
        to_status,
        actor_type,
        actor_id,
        reason,
        request_id,
        created_at
      )
      SELECT ?, link_id, case_id, 'RELEASED',
             'ACTIVE', 'RELEASED',
             'SYSTEM', ?, 'RESERVATION_EXPIRED', ?, ?
      FROM case_identity_claims
      WHERE claim_id = ?
        AND link_status = 'RELEASED'
        AND released_at = ?
        AND release_reason = 'RESERVATION_EXPIRED'
        AND NOT EXISTS (
          SELECT 1
          FROM case_identity_link_events e
          WHERE e.link_id = case_identity_claims.link_id
            AND e.event_type = 'RELEASED'
            AND e.reason = 'RESERVATION_EXPIRED'
        )
    `).bind(
      id(), service, requestId, expiredAt, claimId, expiredAt
    ),

    db.prepare(`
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
      SELECT ?, 'IDENTITY',
             'REGISTRATION_EMAIL_RESERVATION_EXPIRED',
             'SUCCESS', 'SYSTEM', ?,
             'IDENTITY_CLAIM', ?, ?, 'RESERVATION_EXPIRED',
             '{}', ?
      FROM identity_claims
      WHERE claim_id = ?
        AND claim_status = 'EXPIRED'
        AND updated_at = ?
        AND NOT EXISTS (
          SELECT 1
          FROM audit_events
          WHERE entity_type = 'IDENTITY_CLAIM'
            AND entity_id = identity_claims.claim_id
            AND action = 'REGISTRATION_EMAIL_RESERVATION_EXPIRED'
            AND occurred_at = ?
        )
    `).bind(
      id(), service, claimId, requestId,
      expiredAt, claimId, expiredAt, expiredAt
    ),

    db.prepare(`
      DELETE FROM identity_claim_slots
      WHERE claim_id = ?
        AND EXISTS (
          SELECT 1
          FROM identity_claims
          WHERE identity_claims.claim_id = identity_claim_slots.claim_id
            AND identity_claims.claim_status = 'EXPIRED'
            AND identity_claims.updated_at = ?
        )
    `).bind(claimId, expiredAt)
  ];

  try {
    await db.batch(statements);
  } catch {
    return false;
  }

  const state = await db.prepare(`
    SELECT
      ic.claim_status,
      (
        SELECT COUNT(*)
        FROM identity_claim_slots s
        WHERE s.claim_id = ic.claim_id
      ) AS remaining_slots
    FROM identity_claims ic
    WHERE ic.claim_id = ?
    LIMIT 1
  `).bind(claimId).first();

  return (
    state?.claim_status === "EXPIRED" &&
    Number(state.remaining_slots) === 0
  );
}

async function getOrCreateEmailClaim({
  db,
  registration,
  fingerprints,
  now,
  requestId = null
}) {
  const conditions = fingerprints.map(
    () => "(s.key_version = ? AND s.fingerprint = ?)"
  );

  const bindings = [];

  for (const item of fingerprints) {
    bindings.push(item.keyVersion, item.fingerprint);
  }

  const existing = await db.prepare(`
    SELECT DISTINCT
      ic.claim_id,
      ic.individual_id,
      ic.claim_status,
      ic.expires_at
    FROM identity_claim_slots s
    JOIN identity_claims ic
      ON ic.claim_id = s.claim_id
    WHERE s.identity_type = 'LOGIN_EMAIL'
      AND s.issuer_scope = 'GLOBAL'
      AND (${conditions.join(" OR ")})
    LIMIT 2
  `).bind(...bindings).all();

  const matches = existing.results ?? [];

  if (matches.length > 1) {
    throw new AppError(
      "EMAIL_IDENTITY_AMBIGUOUS",
      "Identiti e-mel tidak dapat disahkan.",
      409
    );
  }

  let claimId;
  let createNewClaim = matches.length === 0;
  const statements = [];

  if (matches.length === 1) {
    const claim = matches[0];
    const expiry = claim.expires_at
      ? new Date(claim.expires_at).getTime()
      : 0;
    const currentTime = new Date(now).getTime();

    if (
      claim.claim_status === "RESERVED" &&
      expiry > currentTime &&
      claim.individual_id === registration.individual_id
    ) {
      claimId = claim.claim_id;

      const stored = await db.prepare(`
        SELECT COUNT(*) AS match_count
        FROM identity_fingerprints
        WHERE claim_id = ?
          AND (
            ${fingerprints.map(
              () => "(key_version = ? AND fingerprint = ?)"
            ).join(" OR ")}
          )
      `).bind(
        claimId,
        ...fingerprints.flatMap(item => [
          item.keyVersion,
          item.fingerprint
        ])
      ).first();

      if ((stored?.match_count ?? 0) !== fingerprints.length) {
        throw new AppError(
          "EMAIL_IDENTITY_MISMATCH",
          "Alamat e-mel berbeza daripada permintaan pengesahan terdahulu.",
          409
        );
      }
    } else if (
      claim.claim_status === "RESERVED" &&
      expiry > 0 &&
      expiry <= currentTime
    ) {
      const released = await expireReservedEmailClaim({
        db,
        claimId: claim.claim_id,
        now,
        requestId
      });

      if (!released) {
        throw new AppError(
          "EMAIL_IDENTITY_UNAVAILABLE",
          "Alamat e-mel masih mempunyai pengesahan aktif atau tidak dapat dilepaskan.",
          409
        );
      }

      createNewClaim = true;
    } else {
      throw new AppError(
        "EMAIL_IDENTITY_UNAVAILABLE",
        "Alamat e-mel ini tidak boleh digunakan untuk pendaftaran tersebut.",
        409
      );
    }
  }

  if (createNewClaim) {
    claimId = id();

    const reservedAt = timestamp(now);
    const expiresAt = new Date(
      new Date(now).getTime() + 15 * 60 * 1000
    ).toISOString();

    statements.push(
      db.prepare(`
        INSERT INTO identity_claims (
          claim_id,
          individual_id,
          identity_type,
          issuer_scope,
          claim_status,
          reserved_at,
          expires_at,
          created_by,
          updated_by
        )
        VALUES (?, ?, 'LOGIN_EMAIL', 'GLOBAL', 'RESERVED', ?, ?, ?, ?)
      `).bind(
        claimId,
        registration.individual_id,
        reservedAt,
        expiresAt,
        "registration-email-verification",
        "registration-email-verification"
      )
    );

    for (const item of fingerprints) {
      const fingerprintId = id();

      statements.push(
        db.prepare(`
          INSERT INTO identity_fingerprints (
            fingerprint_id,
            claim_id,
            key_version,
            fingerprint,
            normalization_version
          )
          VALUES (?, ?, ?, ?, ?)
        `).bind(
          fingerprintId,
          claimId,
          item.keyVersion,
          item.fingerprint,
          item.normalizationVersion
        )
      );

      statements.push(
        db.prepare(`
          INSERT INTO identity_claim_slots (
            slot_id,
            claim_id,
            fingerprint_id,
            key_version,
            fingerprint,
            identity_type,
            issuer_scope
          )
          VALUES (?, ?, ?, ?, ?, 'LOGIN_EMAIL', 'GLOBAL')
        `).bind(
          id(),
          claimId,
          fingerprintId,
          item.keyVersion,
          item.fingerprint
        )
      );
    }
  }

  const existingLink = await db.prepare(`
    SELECT link_id
    FROM case_identity_claims
    WHERE case_id = ?
      AND claim_id = ?
      AND link_purpose = 'PRIMARY_IDENTITY'
      AND link_status = 'ACTIVE'
    LIMIT 1
  `).bind(registration.case_id, claimId).first();

  if (!existingLink) {
    const linkId = id();
    const createdAt = timestamp(now);

    statements.push(
      db.prepare(`
        INSERT INTO case_identity_claims (
          link_id,
          case_id,
          claim_id,
          individual_id,
          link_purpose,
          created_by,
          updated_by
        )
        VALUES (?, ?, ?, ?, 'PRIMARY_IDENTITY', ?, ?)
      `).bind(
        linkId,
        registration.case_id,
        claimId,
        registration.individual_id,
        "registration-email-verification",
        "registration-email-verification"
      )
    );

    statements.push(
      db.prepare(`
        INSERT INTO case_identity_link_events (
          event_id,
          link_id,
          case_id,
          event_type,
          to_status,
          actor_type,
          actor_id,
          created_at
        )
        VALUES (?, ?, ?, 'LINKED', 'ACTIVE', 'SERVICE', ?, ?)
      `).bind(
        id(),
        linkId,
        registration.case_id,
        "registration-email-verification",
        createdAt
      )
    );
  }

  if (statements.length > 0) {
    try {
      await db.batch(statements);
    } catch {
      throw new AppError(
        "EMAIL_IDENTITY_UNAVAILABLE",
        "Alamat e-mel tidak dapat diperuntukkan kepada pendaftaran ini.",
        409
      );
    }
  }

  return claimId;
}

export async function requestRegistrationEmailOtp({
  db,
  caseId,
  email,
  clientIp,
  keyRing,
  otpHmacSecret,
  rateLimitHmacSecret,
  sendEmail,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);
  validateSecret(otpHmacSecret, "Registration OTP HMAC secret");
  validateSecret(rateLimitHmacSecret, "Registration OTP rate-limit secret");

  if (typeof sendEmail !== "function") {
    throw new TypeError("Registration OTP email sender is required.");
  }

  const idCase = typeof caseId === "string" ? caseId.trim() : "";
  if (!idCase) {
    throw new AppError("CASE_ID_REQUIRED", "Case ID diperlukan.", 400);
  }

  const ip = validateIp(clientIp);
  const normalizedEmail = normalizeLoginEmail(email);

  const allowed = await applyRequestRateLimit({
    db,
    email: normalizedEmail,
    ip,
    secret: rateLimitHmacSecret,
    now
  });

  if (!allowed) {
    throw new AppError(
      "REGISTRATION_OTP_RATE_LIMITED",
      "Terlalu banyak permintaan. Cuba semula kemudian.",
      429
    );
  }

  const registration = await loadEligibleCase(db, idCase);

  const fingerprints = await createLoginEmailFingerprints(
    normalizedEmail,
    keyRing,
    { issuerScope: "GLOBAL" }
  );

  const claimId = await getOrCreateEmailClaim({
    db,
    registration,
    fingerprints,
    now,
    requestId
  });

  const previous = await db.prepare(`
    SELECT challenge_id, issued_at, resend_after
    FROM registration_email_otp_challenges
    WHERE case_id = ?
    ORDER BY issued_at DESC
    LIMIT 1
  `).bind(idCase).first();

  if (
    previous &&
    new Date(previous.resend_after).getTime() > new Date(now).getTime()
  ) {
    throw new AppError(
      "REGISTRATION_OTP_RESEND_TOO_SOON",
      "Sila tunggu sekurang-kurangnya 60 saat sebelum meminta kod baharu.",
      429
    );
  }

  const issuedAt = timestamp(now);
  const expiresAt = new Date(
    new Date(now).getTime() + OTP_TTL_MINUTES * 60 * 1000
  ).toISOString();

  const resendAfter = new Date(
    new Date(now).getTime() + RESEND_DELAY_SECONDS * 1000
  ).toISOString();

  const challengeId = id();
  const otp = randomOtp();
  const digest = await createOtpDigest(otp, otpHmacSecret);

  const statements = [];

  if (previous) {
    statements.push(
      db.prepare(`
        UPDATE registration_email_otp_challenges
        SET invalidated_at = ?,
            invalidation_reason = 'REPLACED_BY_NEW_REQUEST'
        WHERE challenge_id = ?
          AND consumed_at IS NULL
          AND invalidated_at IS NULL
      `).bind(issuedAt, previous.challenge_id)
    );
  }

  statements.push(
    db.prepare(`
      INSERT INTO registration_email_otp_challenges (
        challenge_id,
        case_id,
        claim_id,
        otp_digest,
        issued_at,
        expires_at,
        resend_after
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(
      challengeId,
      idCase,
      claimId,
      digest,
      issuedAt,
      expiresAt,
      resendAfter
    )
  );

  await db.batch(statements);

  try {
    await sendEmail({
      to: normalizedEmail,
      otp,
      expiresInMinutes: OTP_TTL_MINUTES,
      challengeId,
      claimId
    });
  } catch {
    const failedAt = timestamp(new Date());

    await db.prepare(`
      UPDATE registration_email_otp_challenges
      SET delivery_status = 'FAILED',
          invalidated_at = ?,
          invalidation_reason = 'EMAIL_DELIVERY_FAILED'
      WHERE challenge_id = ?
        AND consumed_at IS NULL
        AND invalidated_at IS NULL
    `).bind(failedAt, challengeId).run();

    throw new AppError(
      "REGISTRATION_OTP_DELIVERY_FAILED",
      "E-mel pengesahan tidak dapat dihantar. Sila cuba semula kemudian.",
      503
    );
  }

  await db.prepare(`
    UPDATE registration_email_otp_challenges
    SET delivery_status = 'SENT'
    WHERE challenge_id = ?
      AND delivery_status = 'PENDING'
      AND consumed_at IS NULL
      AND invalidated_at IS NULL
  `).bind(challengeId).run();

  return {
    success: true,
    caseId: idCase,
    message: "Kod pengesahan telah dihantar.",
    expiresInMinutes: OTP_TTL_MINUTES,
    resendAfterSeconds: RESEND_DELAY_SECONDS
  };
}

export async function confirmRegistrationEmailOtp({
  db,
  caseId,
  otp,
  clientIp,
  otpHmacSecret,
  rateLimitHmacSecret,
  requestId = null,
  now = new Date(),
  journeyAccessHmacSecret = null,
}) {
  validateDb(db);
  validateSecret(otpHmacSecret, "Registration OTP HMAC secret");
  validateSecret(rateLimitHmacSecret, "Registration OTP rate-limit secret");
  validateSecret(
    journeyAccessHmacSecret,
    "Registration journey access HMAC secret"
  );
  
  const idCase = typeof caseId === "string" ? caseId.trim() : "";

  if (!idCase) {
    throw new AppError("CASE_ID_REQUIRED", "Case ID diperlukan.", 400);
  }

  if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
    throw new AppError(
      "INVALID_REGISTRATION_OTP",
      "Kod pengesahan tidak sah.",
      400
    );
  }

  const ip = validateIp(clientIp);

  const challenge = await db.prepare(`
    SELECT
      challenge_id,
      claim_id,
      otp_digest,
      issued_at,
      expires_at,
      attempt_count,
      delivery_status,
      consumed_at,
      invalidated_at
    FROM registration_email_otp_challenges
    WHERE case_id = ?
    ORDER BY issued_at DESC
    LIMIT 1
  `).bind(idCase).first();

  if (!challenge) {
    throw new AppError(
      "REGISTRATION_OTP_NOT_FOUND",
      "Kod pengesahan tidak ditemui atau telah tamat tempoh.",
      400
    );
  }

  const rateAllowed = await applyConfirmationRateLimit({
    db,
    challengeId: challenge.challenge_id,
    ip,
    secret: rateLimitHmacSecret,
    now
  });

  if (!rateAllowed) {
    throw new AppError(
      "REGISTRATION_OTP_RATE_LIMITED",
      "Terlalu banyak percubaan. Cuba semula kemudian.",
      429
    );
  }

  if (
    challenge.consumed_at ||
    challenge.invalidated_at ||
    challenge.delivery_status !== "SENT" ||
    new Date(challenge.expires_at).getTime() <= new Date(now).getTime() ||
    challenge.attempt_count >= MAX_ATTEMPTS
  ) {
    throw new AppError(
      "REGISTRATION_OTP_NOT_VALID",
      "Kod pengesahan tidak sah atau telah tamat tempoh.",
      400
    );
  }

  const suppliedDigest = await createOtpDigest(otp, otpHmacSecret);

  if (!constantTimeEqual(suppliedDigest, challenge.otp_digest)) {
    const failedAt = timestamp(now);

    await db.prepare(`
      UPDATE registration_email_otp_challenges
      SET
        attempt_count = attempt_count + 1,
        invalidated_at = CASE
          WHEN attempt_count + 1 >= ?
          THEN ?
          ELSE invalidated_at
        END,
        invalidation_reason = CASE
          WHEN attempt_count + 1 >= ?
          THEN 'MAXIMUM_ATTEMPTS_REACHED'
          ELSE invalidation_reason
        END
      WHERE challenge_id = ?
        AND consumed_at IS NULL
        AND invalidated_at IS NULL
        AND attempt_count < ?
    `).bind(
      MAX_ATTEMPTS,
      failedAt,
      MAX_ATTEMPTS,
      challenge.challenge_id,
      MAX_ATTEMPTS
    ).run();

    throw new AppError(
      "REGISTRATION_OTP_INCORRECT",
      "Kod pengesahan tidak tepat.",
      400
    );
  }

  const registration = await loadEligibleCase(db, idCase);
  const verifiedAt = timestamp(now);
  const attemptId = id();

  const verificationId = id();
  const claimEventId = id();
  const caseEventId = id();
  const auditEventId = id();

  const eventData = JSON.stringify({
    registrationMethod: "METHOD_A",
    verificationMethod: "EMAIL_OTP",
    verificationId
  });

  const journeyAccess = journeyAccessHmacSecret
    ? {
        accessTokenId: id(),
        token: randomJourneyAccessToken()
      }
    : null;
  
  if (journeyAccess) {
    journeyAccess.digest = await createJourneyAccessDigest(
      journeyAccess.token,
      journeyAccessHmacSecret
    );
  
    journeyAccess.expiresAt = new Date(
      new Date(verifiedAt).getTime() + 30 * 24 * 60 * 60 * 1000
    ).toISOString();
  }  

  const statements = [
    db.prepare(`
      UPDATE registration_email_otp_challenges
      SET consumed_at = ?,
          consumed_request_id = ?
      WHERE challenge_id = ?
        AND case_id = ?
        AND consumed_at IS NULL
        AND invalidated_at IS NULL
        AND delivery_status = 'SENT'
        AND attempt_count < ?
        AND expires_at > ?
    `).bind(
      verifiedAt,
      attemptId,
      challenge.challenge_id,
      idCase,
      MAX_ATTEMPTS,
      verifiedAt
    ),

    db.prepare(`
      UPDATE identity_claims
      SET claim_status = 'VERIFIED',
          verified_at = ?,
          updated_at = ?,
          updated_by = 'registration-email-verification'
      WHERE claim_id = ?
        AND claim_status = 'RESERVED'
        AND expires_at > ?
        AND EXISTS (
          SELECT 1
          FROM registration_email_otp_challenges
          WHERE challenge_id = ?
            AND consumed_request_id = ?
        )
    `).bind(
      verifiedAt,
      verifiedAt,
      challenge.claim_id,
      challenge.issued_at,
      challenge.challenge_id,
      attemptId
    ),

    db.prepare(`
      INSERT INTO identity_verifications (
        verification_id,
        claim_id,
        verification_method,
        verification_status,
        attempt_count,
        verified_by,
        evidence_reference,
        created_at,
        completed_at
      )
      SELECT
        ?,
        ?,
        'EMAIL_OTP',
        'SUCCESS',
        ?,
        'registration-email-verification',
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM identity_claims
        WHERE claim_id = ?
          AND claim_status = 'VERIFIED'
          AND verified_at = ?
      )
      AND EXISTS (
        SELECT 1
        FROM registration_email_otp_challenges
        WHERE challenge_id = ?
          AND consumed_request_id = ?
      )
    `).bind(
      verificationId,
      challenge.claim_id,
      challenge.attempt_count,
      `CASE:${idCase}`,
      verifiedAt,
      verifiedAt,
      challenge.claim_id,
      verifiedAt,
      challenge.challenge_id,
      attemptId
    ),

    db.prepare(`
      INSERT INTO identity_claim_events (
        event_id,
        claim_id,
        event_type,
        from_status,
        to_status,
        actor_type,
        actor_id,
        event_data_json,
        request_id,
        created_at
      )
      SELECT
        ?,
        ?,
        'EMAIL_VERIFIED',
        'RESERVED',
        'VERIFIED',
        'APPLICANT',
        'registration-email-verification',
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM identity_verifications
        WHERE verification_id = ?
          AND verification_status = 'SUCCESS'
      )
    `).bind(
      claimEventId,
      challenge.claim_id,
      eventData,
      requestId,
      verifiedAt,
      verificationId
    ),

    db.prepare(`
      INSERT INTO case_events (
        event_id,
        case_id,
        event_type,
        from_status,
        to_status,
        actor_type,
        actor_id,
        event_data_json,
        request_id,
        created_at
      )
      SELECT
        ?,
        ?,
        'METHOD_A_EMAIL_VERIFIED',
        'EMAIL_VERIFICATION_PENDING',
        'SUBMITTED',
        'APPLICANT',
        'registration-email-verification',
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM identity_verifications
        WHERE verification_id = ?
          AND verification_status = 'SUCCESS'
      )
      AND EXISTS (
        SELECT 1
        FROM registration_cases
        WHERE case_id = ?
          AND registration_status = 'EMAIL_VERIFICATION_PENDING'
      )
    `).bind(
      caseEventId,
      idCase,
      eventData,
      requestId,
      verifiedAt,
      verificationId,
      idCase
    ),

    db.prepare(`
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
        event_data_json,
        occurred_at
      )
      SELECT
        ?,
        'IDENTITY',
        'METHOD_A_EMAIL_VERIFIED',
        'SUCCESS',
        'APPLICANT',
        'registration-email-verification',
        'REGISTRATION_CASE',
        ?,
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM identity_verifications
        WHERE verification_id = ?
          AND verification_status = 'SUCCESS'
      )
    `).bind(
      auditEventId,
      idCase,
      requestId,
      eventData,
      verifiedAt,
      verificationId
    ),

    db.prepare(`
      UPDATE registration_cases
      SET registration_status = 'SUBMITTED',
          updated_at = ?,
          updated_by = 'registration-email-verification'
      WHERE case_id = ?
        AND registration_status = 'EMAIL_VERIFICATION_PENDING'
        AND EXISTS (
          SELECT 1
          FROM identity_verifications
          WHERE verification_id = ?
            AND verification_status = 'SUCCESS'
        )
    `).bind(
      verifiedAt,
      idCase,
      verificationId
    ),

    db.prepare(`
      UPDATE registration_case_profiles
      SET workflow_stage = 'PENDING_REVIEW',
          updated_at = ?
      WHERE case_id = ?
        AND registration_method = 'METHOD_A'
        AND workflow_stage = 'AWAITING_EMAIL_VERIFICATION'
        AND EXISTS (
          SELECT 1
          FROM registration_cases
          WHERE case_id = ?
            AND registration_status = 'SUBMITTED'
        )
        AND EXISTS (
          SELECT 1
          FROM identity_verifications
          WHERE verification_id = ?
            AND verification_status = 'SUCCESS'
        )
    `).bind(
      verifiedAt,
      idCase,
      idCase,
      verificationId
    )
];

if (journeyAccess) {
  statements.push(
    db.prepare(`
      INSERT INTO registration_journey_access_tokens (
        access_token_id,
        case_id,
        token_digest,
        issued_at,
        expires_at
      )
      SELECT ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1
        FROM registration_cases c
        JOIN registration_case_profiles p
          ON p.case_id = c.case_id
        WHERE c.case_id = ?
          AND c.registration_status = 'SUBMITTED'
          AND p.registration_method = 'METHOD_A'
          AND p.workflow_stage = 'PENDING_REVIEW'
      )
    `).bind(
      journeyAccess.accessTokenId,
      idCase,
      journeyAccess.digest,
      verifiedAt,
      journeyAccess.expiresAt,
      idCase
    )
  );
}

await db.batch(statements);
  const finalState = await db.prepare(`
    SELECT
      c.registration_status,
      p.workflow_stage,
      ic.claim_status
    FROM registration_cases c
    JOIN registration_case_profiles p
      ON p.case_id = c.case_id
    JOIN identity_claims ic
      ON ic.claim_id = ?
    WHERE c.case_id = ?
    LIMIT 1
  `).bind(challenge.claim_id, idCase).first();

  if (
    !finalState ||
    finalState.registration_status !== "SUBMITTED" ||
    finalState.workflow_stage !== "PENDING_REVIEW" ||
    finalState.claim_status !== "VERIFIED"
  ) {
    throw new AppError(
      "REGISTRATION_OTP_VERIFICATION_CONFLICT",
      "Pengesahan tidak dapat diselesaikan. Pendaftaran mungkin telah diproses.",
      409
    );
  }

  return {
    success: true,
    caseId: idCase,
    registrationMethod: "METHOD_A",
    registrationStatus: "SUBMITTED",
    workflowStage: "PENDING_REVIEW",
    identityStatus: "VERIFIED",
    nextAction: "AWAIT_ADMIN_REVIEW",
    journeyAccessToken: journeyAccess.token,
    journeyAccessExpiresAt: journeyAccess.expiresAt
  };
}

export const registrationEmailOtpConfiguration = Object.freeze({
  otpLength: 6,
  ttlMinutes: OTP_TTL_MINUTES,
  resendDelaySeconds: RESEND_DELAY_SECONDS,
  maxAttempts: MAX_ATTEMPTS,
  requestRateLimit: {
    email: 3,
    ip: 10,
    windowMinutes: WINDOW_MINUTES
  },
  confirmationRateLimit: {
    challenge: 5,
    ip: 20,
    windowMinutes: WINDOW_MINUTES
  }
});
