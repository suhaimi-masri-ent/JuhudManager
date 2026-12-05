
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
  identityKeyRing,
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

  const fingerprints = await createLoginEmailFingerprints(
    email,
    identityKeyRing,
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
    challengeId,
    message: "Jika permintaan layak, kod pengesahan telah dihantar ke e-mel pemilik.",
    expiresInMinutes: OTP_TTL_MINUTES,
    resendAfterSeconds: OTP_RESEND_SECONDS
  };
}


function safeDigestEqual(left, right) {
  if (
    typeof left !== "string" ||
    typeof right !== "string" ||
    left.length !== right.length
  ) {
    return false;
  }

  let difference = 0;

  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }

  return difference === 0;
}

function requiredText(value, label, maxLength = 200) {
  if (
    typeof value !== "string" ||
    value.trim().length === 0 ||
    value.length > maxLength
  ) {
    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_INVALID_INPUT",
      `${label} tidak sah.`,
      400
    );
  }

  return value.trim();
}

export async function completeSuperAdminBootstrap({
  db,
  challengeId,
  otp,
  password,
  otpHmacSecret,
  rateLimitHmacSecret,
  identityKeyRing,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);
  validateSecret(otpHmacSecret, "Bootstrap OTP HMAC secret");
  validateSecret(
    rateLimitHmacSecret,
    "Bootstrap rate-limit HMAC secret"
  );

  const challenge = requiredText(
    challengeId,
    "Challenge ID",
    100
  );

  if (
    typeof otp !== "string" ||
    !/^\d{6}$/.test(otp)
  ) {
    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_OTP_INVALID",
      "Kod pengesahan tidak sah.",
      400
    );
  }

  if (
    typeof password !== "string" ||
    password.length === 0
  ) {
    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_PASSWORD_REQUIRED",
      "Kata laluan diperlukan.",
      400
    );
  }

  if (
    !identityKeyRing ||
    typeof identityKeyRing !== "object" ||
    Array.isArray(identityKeyRing) ||
    Object.keys(identityKeyRing).length === 0
  ) {
    throw new AppError(
      "IDENTITY_CONFIGURATION_INVALID",
      "Konfigurasi identiti tidak tersedia.",
      503
    );
  }

  const timestamp = iso(now);
  const operationId = requiredText(
    requestId || id(),
    "Request ID",
    200
  );

  const state = await db.prepare(`
    SELECT bootstrap_status
    FROM super_admin_bootstrap_state
    WHERE singleton_id = 1
    LIMIT 1
  `).first();

  if (!state || state.bootstrap_status !== "AVAILABLE") {
    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_UNAVAILABLE",
      "Bootstrap Super Admin telah digunakan atau tidak tersedia.",
      409
    );
  }

  const row = await db.prepare(`
    SELECT
      challenge_id,
      otp_digest,
      expires_at,
      attempt_count,
      delivery_status,
      consumed_at,
      invalidated_at
    FROM super_admin_bootstrap_otp_challenges
    WHERE challenge_id = ?
    LIMIT 1
  `).bind(challenge).first();

  if (
    !row ||
    row.delivery_status !== "SENT" ||
    row.consumed_at !== null ||
    row.invalidated_at !== null ||
    row.attempt_count >= OTP_MAX_ATTEMPTS ||
    new Date(row.expires_at).getTime() <=
      new Date(timestamp).getTime()
  ) {
    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_OTP_EXPIRED",
      "Kod pengesahan tidak sah atau telah tamat tempoh.",
      400
    );
  }

  const suppliedDigest = await createOtpDigest(
    otp,
    challenge,
    otpHmacSecret
  );

  if (!safeDigestEqual(row.otp_digest, suppliedDigest)) {
    const challengeHash = await hmacDigest(
      rateLimitHmacSecret,
      "SUPER_ADMIN_BOOTSTRAP_CHALLENGE",
      challenge
    );

    const results = await db.batch([
      db.prepare(`
        INSERT INTO super_admin_bootstrap_otp_rate_limits (
          rate_limit_id,
          scope_type,
          subject_hash,
          window_started_at,
          request_count,
          updated_at
        )
        VALUES (?, 'CHALLENGE', ?, ?, 1, ?)
        ON CONFLICT(scope_type, subject_hash)
        DO UPDATE SET
          request_count = request_count + 1,
          updated_at = excluded.updated_at
        WHERE request_count < ?
      `).bind(
        id(),
        challengeHash,
        timestamp,
        timestamp,
        OTP_MAX_ATTEMPTS
      ),

      db.prepare(`
        UPDATE super_admin_bootstrap_otp_challenges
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
          AND delivery_status = 'SENT'
          AND attempt_count < ?
          AND expires_at > ?
      `).bind(
        OTP_MAX_ATTEMPTS,
        timestamp,
        OTP_MAX_ATTEMPTS,
        challenge,
        OTP_MAX_ATTEMPTS,
        timestamp
      ),

      auditStatement(db, {
        action: "SUPER_ADMIN_BOOTSTRAP_OTP_VERIFICATION_FAILED",
        outcome: "DENIED",
        requestId: operationId,
        occurredAt: timestamp,
        reason: "INVALID_OTP",
        entityId: challenge
      })
    ]);

    if ((results[0]?.meta?.changes ?? 0) !== 1) {
      throw new AppError(
        "SUPER_ADMIN_BOOTSTRAP_OTP_RATE_LIMITED",
        "Had percubaan kod pengesahan telah dicapai.",
        429
      );
    }

    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_OTP_INVALID",
      "Kod pengesahan tidak betul.",
      400
    );
  }

  const email = normalizeLoginEmail(OWNER_EMAIL);

  const fingerprints = await createLoginEmailFingerprints(
    email,
    identityKeyRing,
    { issuerScope: "GLOBAL" }
  );

  const existingConditions = fingerprints.map(
    () => "(key_version = ? AND fingerprint = ?)"
  );

  const existingBindings = [];

  for (const item of fingerprints) {
    existingBindings.push(
      item.keyVersion,
      item.fingerprint
    );
  }

  const existingIdentity = await db.prepare(`
    SELECT slot_id
    FROM identity_claim_slots
    WHERE identity_type = 'LOGIN_EMAIL'
      AND issuer_scope = 'GLOBAL'
      AND (${existingConditions.join(" OR ")})
    LIMIT 1
  `).bind(...existingBindings).first();

  if (existingIdentity) {
    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_IDENTITY_EXISTS",
      "Identiti pemilik telah wujud. Bootstrap tidak boleh diteruskan.",
      409
    );
  }

  const passwordData = await hashPassword(password);

  const individualId = id();
  const userId = id();
  const credentialId = id();
  const claimId = id();
  const linkId = id();
  const assignmentId = id();
  const attemptId = id();

  const statements = [];

  // Consume OTP only once. All account inserts below are
  // conditional on this exact challenge and request ID.
  statements.push(
    db.prepare(`
      UPDATE super_admin_bootstrap_otp_challenges
      SET
        consumed_at = ?,
        consumed_request_id = ?
      WHERE challenge_id = ?
        AND otp_digest = ?
        AND delivery_status = 'SENT'
        AND consumed_at IS NULL
        AND invalidated_at IS NULL
        AND attempt_count < ?
        AND expires_at > ?
    `).bind(
      timestamp,
      operationId,
      challenge,
      suppliedDigest,
      OTP_MAX_ATTEMPTS,
      timestamp
    )
  );

  const gate = `
    SELECT 1
    FROM super_admin_bootstrap_otp_challenges c
    JOIN super_admin_bootstrap_state s
      ON s.singleton_id = 1
    WHERE c.challenge_id = ?
      AND c.consumed_request_id = ?
      AND c.consumed_at = ?
      AND s.bootstrap_status = 'AVAILABLE'
  `;

  statements.push(
    db.prepare(`
      INSERT INTO individuals (
        individual_id,
        individual_status,
        created_at,
        updated_at,
        created_by,
        updated_by
      )
      SELECT ?, 'ACTIVE', ?, ?, ?, ?
      WHERE EXISTS (${gate})
    `).bind(
      individualId,
      timestamp,
      timestamp,
      SERVICE_ACTOR,
      SERVICE_ACTOR,
      challenge,
      operationId,
      timestamp
    )
  );

  statements.push(
    db.prepare(`
      INSERT INTO user_accounts (
        user_id,
        account_status,
        created_at,
        updated_at,
        created_by,
        updated_by
      )
      SELECT ?, 'ACTIVE', ?, ?, ?, ?
      WHERE EXISTS (${gate})
    `).bind(
      userId,
      timestamp,
      timestamp,
      SERVICE_ACTOR,
      SERVICE_ACTOR,
      challenge,
      operationId,
      timestamp
    )
  );

  statements.push(
    db.prepare(`
      INSERT INTO user_credentials (
        credential_id,
        user_id,
        password_hash,
        hash_algorithm,
        hash_parameters_json,
        credential_version,
        password_changed_at,
        created_at,
        updated_at,
        created_by,
        updated_by
      )
      SELECT ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?
      WHERE EXISTS (${gate})
    `).bind(
      credentialId,
      userId,
      passwordData.passwordHash,
      passwordData.hashAlgorithm,
      passwordData.hashParametersJson,
      timestamp,
      timestamp,
      timestamp,
      SERVICE_ACTOR,
      SERVICE_ACTOR,
      challenge,
      operationId,
      timestamp
    )
  );

  statements.push(
    db.prepare(`
      INSERT INTO identity_claims (
        claim_id,
        individual_id,
        identity_type,
        issuer_scope,
        claim_status,
        verified_at,
        created_at,
        updated_at,
        created_by,
        updated_by
      )
      SELECT
        ?, ?, 'LOGIN_EMAIL', 'GLOBAL', 'VERIFIED',
        ?, ?, ?, ?, ?
      WHERE EXISTS (${gate})
    `).bind(
      claimId,
      individualId,
      timestamp,
      timestamp,
      timestamp,
      SERVICE_ACTOR,
      SERVICE_ACTOR,
      challenge,
      operationId,
      timestamp
    )
  );

  for (const item of fingerprints) {
    const fingerprintId = id();
    const slotId = id();

    statements.push(
      db.prepare(`
        INSERT INTO identity_fingerprints (
          fingerprint_id,
          claim_id,
          key_version,
          fingerprint,
          normalization_version,
          created_at
        )
        SELECT ?, ?, ?, ?, ?, ?
        WHERE EXISTS (${gate})
      `).bind(
        fingerprintId,
        claimId,
        item.keyVersion,
        item.fingerprint,
        item.normalizationVersion,
        timestamp,
        challenge,
        operationId,
        timestamp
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
          issuer_scope,
          created_at
        )
        SELECT
          ?, ?, ?, ?, ?, 'LOGIN_EMAIL', 'GLOBAL', ?
        WHERE EXISTS (${gate})
      `).bind(
        slotId,
        claimId,
        fingerprintId,
        item.keyVersion,
        item.fingerprint,
        timestamp,
        challenge,
        operationId,
        timestamp
      )
    );
  }

  statements.push(
    db.prepare(`
      INSERT INTO individual_account_links (
        link_id,
        individual_id,
        user_id,
        link_status,
        linked_at,
        created_by,
        updated_by,
        created_at,
        updated_at
      )
      SELECT
        ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?
      WHERE EXISTS (${gate})
    `).bind(
      linkId,
      individualId,
      userId,
      timestamp,
      SERVICE_ACTOR,
      SERVICE_ACTOR,
      timestamp,
      timestamp,
      challenge,
      operationId,
      timestamp
    )
  );

  statements.push(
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
        event_data_json,
        request_id,
        created_at
      )
      SELECT
        ?, ?, 'VERIFIED', NULL, 'VERIFIED',
        'SERVICE', ?, 'OWNER_EMAIL_OTP_VERIFIED',
        '{}', ?, ?
      WHERE EXISTS (${gate})
    `).bind(
      id(),
      claimId,
      SERVICE_ACTOR,
      operationId,
      timestamp,
      challenge,
      operationId,
      timestamp
    )
  );

  statements.push(
    db.prepare(`
      INSERT INTO user_auth_events (
        auth_event_id,
        user_id,
        event_type,
        actor_type,
        actor_id,
        reason,
        request_id,
        event_data_json,
        occurred_at
      )
      SELECT
        ?, ?, 'CREDENTIAL_CREATED', 'SERVICE', ?,
        'INITIAL_SUPER_ADMIN_BOOTSTRAP', ?, '{}', ?
      WHERE EXISTS (${gate})
    `).bind(
      id(),
      userId,
      SERVICE_ACTOR,
      operationId,
      timestamp,
      challenge,
      operationId,
      timestamp
    )
  );

  statements.push(
    db.prepare(`
      INSERT INTO admin_role_assignments (
        assignment_id,
        user_id,
        role_code,
        scope_type,
        country_code,
        assignment_status,
        granted_by,
        granted_at,
        reason
      )
      SELECT
        ?, ?, 'SUPER_ADMIN', 'GLOBAL', NULL,
        'ACTIVE', ?, ?, 'INITIAL_OWNER_BOOTSTRAP'
      WHERE EXISTS (${gate})
    `).bind(
      assignmentId,
      userId,
      SERVICE_ACTOR,
      timestamp,
      challenge,
      operationId,
      timestamp
    )
  );

  statements.push(
    db.prepare(`
      UPDATE super_admin_bootstrap_state
      SET
        bootstrap_status = 'COMPLETED',
        bootstrap_user_id = ?,
        attempt_id = ?,
        completed_at = ?
      WHERE singleton_id = 1
        AND bootstrap_status = 'AVAILABLE'
        AND EXISTS (
          SELECT 1
          FROM super_admin_bootstrap_otp_challenges
          WHERE challenge_id = ?
            AND consumed_request_id = ?
            AND consumed_at = ?
        )
    `).bind(
      userId,
      attemptId,
      timestamp,
      challenge,
      operationId,
      timestamp
    )
  );

  statements.push(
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
      SELECT
        ?, 'AUTHORIZATION', 'SUPER_ADMIN_BOOTSTRAPPED',
        'SUCCESS', 'SERVICE', ?, 'USER_ACCOUNT', ?,
        ?, 'INITIAL_OWNER_BOOTSTRAP', ?, ?
      WHERE EXISTS (
        SELECT 1
        FROM super_admin_bootstrap_state
        WHERE singleton_id = 1
          AND bootstrap_status = 'COMPLETED'
          AND bootstrap_user_id = ?
          AND attempt_id = ?
      )
    `).bind(
      id(),
      SERVICE_ACTOR,
      userId,
      operationId,
      JSON.stringify({
        role: "SUPER_ADMIN",
        scope: "GLOBAL",
        assignmentId
      }),
      timestamp,
      userId,
      attemptId
    )
  );

  const results = await db.batch(statements);

  const finalState = await db.prepare(`
    SELECT bootstrap_status, bootstrap_user_id, attempt_id
    FROM super_admin_bootstrap_state
    WHERE singleton_id = 1
    LIMIT 1
  `).first();

  if (
    (results[0]?.meta?.changes ?? 0) !== 1 ||
    !finalState ||
    finalState.bootstrap_status !== "COMPLETED" ||
    finalState.bootstrap_user_id !== userId ||
    finalState.attempt_id !== attemptId
  ) {
    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_CONFLICT",
      "Bootstrap tidak berjaya diselesaikan. Tiada akaun baharu disahkan.",
      409
    );
  }

  return {
    success: true,
    userId,
    email,
    role: "SUPER_ADMIN",
    scope: "GLOBAL",
    accountStatus: "ACTIVE"
  };
}

