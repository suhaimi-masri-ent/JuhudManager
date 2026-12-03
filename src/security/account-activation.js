
import { AppError } from "../core/errors.js";
import {
  createLoginEmailFingerprints,
  normalizeLoginEmail
} from "./identity-fingerprint.js";
import { hashPassword } from "./password-hasher.js";

const TOKEN_TTL_MINUTES = 30;
const RESEND_DELAY_SECONDS = 60;
const MAX_TOKEN_ATTEMPTS = 5;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_RETENTION_MS = 24 * 60 * 60 * 1000;

function id() {
  return crypto.randomUUID();
}

function iso(value) {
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

function validateSecret(value, name) {
  if (
    typeof value !== "string" ||
    new TextEncoder().encode(value).byteLength < 32
  ) {
    throw new AppError(
      "ACCOUNT_ACTIVATION_CONFIGURATION_INVALID",
      `${name} is not configured correctly.`,
      503
    );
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

function randomToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);

  return Array.from(bytes)
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function tokenDigest(token, secret) {
  return hmac(
    secret,
    `JUHUDMANAGER:ACCOUNT_ACTIVATION:${token}`
  );
}

async function incrementRateLimit({
  db,
  scope,
  subject,
  secret,
  now
}) {
  const current = new Date(now).getTime();
  const windowStart =
    Math.floor(current / RATE_WINDOW_MS) * RATE_WINDOW_MS;

  const subjectHash = await hmac(
    secret,
    `JUHUDMANAGER:ACCOUNT_ACTIVATION_RATE:${scope}:${subject}`
  );

  const rateLimitId = `${scope}:${subjectHash}`;

  const results = await db.batch([
    db.prepare(`
      DELETE FROM account_activation_rate_limits
      WHERE updated_at < ?
    `).bind(
      new Date(current - RATE_RETENTION_MS).toISOString()
    ),

    db.prepare(`
      INSERT INTO account_activation_rate_limits (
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
          WHEN account_activation_rate_limits.window_started_at =
               excluded.window_started_at
          THEN account_activation_rate_limits.request_count + 1
          ELSE 1
        END,
        updated_at = excluded.updated_at

      RETURNING request_count
    `).bind(
      rateLimitId,
      scope,
      subjectHash,
      new Date(windowStart).toISOString(),
      iso(now)
    )
  ]);

  return results[1]?.results?.[0]?.request_count ?? 0;
}

async function checkRequestRateLimit({
  db,
  email,
  ip,
  secret,
  now
}) {
  const [emailCount, ipCount] = await Promise.all([
    incrementRateLimit({
      db,
      scope: "EMAIL",
      subject: email,
      secret,
      now
    }),
    incrementRateLimit({
      db,
      scope: "IP",
      subject: ip,
      secret,
      now
    })
  ]);

  return emailCount <= 3 && ipCount <= 10;
}

async function checkConfirmationRateLimit({
  db,
  ip,
  secret,
  now
}) {
  const count = await incrementRateLimit({
    db,
    scope: "IP",
    subject: ip,
    secret,
    now
  });

  return count <= 20;
}

function validateKeyRing(keyRing) {
  if (
    !keyRing ||
    typeof keyRing !== "object" ||
    Array.isArray(keyRing) ||
    Object.keys(keyRing).length === 0
  ) {
    throw new AppError(
      "IDENTITY_KEY_CONFIGURATION_INVALID",
      "Konfigurasi identiti tidak tersedia.",
      503
    );
  }
}

async function loadApprovedRegistration(db, caseId) {
  const registration = await db.prepare(`
    SELECT
      c.case_id,
      c.individual_id,
      c.registration_status,
      p.workflow_stage
    FROM registration_cases c
    JOIN registration_case_profiles p
      ON p.case_id = c.case_id
    JOIN individuals i
      ON i.individual_id = c.individual_id
    WHERE c.case_id = ?
      AND i.individual_status = 'ACTIVE'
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
    registration.registration_status !== "APPROVED" ||
    registration.workflow_stage !== "APPROVED"
  ) {
    throw new AppError(
      "REGISTRATION_NOT_APPROVED",
      "Pendaftaran belum diluluskan atau telah selesai.",
      409
    );
  }

  return registration;
}

async function findVerifiedEmailClaim({
  db,
  registration,
  email,
  keyRing
}) {
  const fingerprints = await createLoginEmailFingerprints(
    email,
    keyRing,
    { issuerScope: "GLOBAL" }
  );

  const conditions = fingerprints.map(
    () => "(s.key_version = ? AND s.fingerprint = ?)"
  );

  const bindings = fingerprints.flatMap(item => [
    item.keyVersion,
    item.fingerprint
  ]);

  const matches = await db.prepare(`
    SELECT DISTINCT
      ic.claim_id,
      ic.individual_id,
      ic.claim_status
    FROM identity_claim_slots s
    JOIN identity_claims ic
      ON ic.claim_id = s.claim_id
    JOIN case_identity_claims cic
      ON cic.claim_id = ic.claim_id
    WHERE s.identity_type = 'LOGIN_EMAIL'
      AND s.issuer_scope = 'GLOBAL'
      AND (${conditions.join(" OR ")})
      AND ic.individual_id = ?
      AND ic.claim_status = 'VERIFIED'
      AND cic.case_id = ?
      AND cic.individual_id = ?
      AND cic.link_purpose = 'PRIMARY_IDENTITY'
      AND cic.link_status = 'ACTIVE'
      AND EXISTS (
        SELECT 1
        FROM identity_verifications iv
        WHERE iv.claim_id = ic.claim_id
          AND iv.verification_status = 'SUCCESS'
      )
    LIMIT 2
  `).bind(
    ...bindings,
    registration.individual_id,
    registration.case_id,
    registration.individual_id
  ).all();

  const rows = matches.results ?? [];

  if (rows.length !== 1) {
    throw new AppError(
      "VERIFIED_EMAIL_IDENTITY_NOT_FOUND",
      "E-mel tidak sepadan dengan identiti pendaftaran yang telah disahkan.",
      409
    );
  }

  return rows[0].claim_id;
}

function validateActivationBaseUrl(value) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new AppError(
      "ACCOUNT_ACTIVATION_CONFIGURATION_INVALID",
      "Pautan aktivasi belum dikonfigurasi.",
      503
    );
  }

  let url;

  try {
    url = new URL(value);
  } catch {
    throw new AppError(
      "ACCOUNT_ACTIVATION_CONFIGURATION_INVALID",
      "Pautan aktivasi tidak sah.",
      503
    );
  }

  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password
  ) {
    throw new AppError(
      "ACCOUNT_ACTIVATION_CONFIGURATION_INVALID",
      "Pautan aktivasi mesti menggunakan HTTPS.",
      503
    );
  }

  return url;
}

export async function requestAccountActivation({
  db,
  caseId,
  email,
  clientIp,
  keyRing,
  tokenHmacSecret,
  rateLimitHmacSecret,
  baseUrl,
  sendEmail,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);
  validateSecret(tokenHmacSecret, "Account activation HMAC secret");
  validateSecret(rateLimitHmacSecret, "Account activation rate-limit secret");
  validateKeyRing(keyRing);

  if (typeof sendEmail !== "function") {
    throw new TypeError("Account activation email sender is required.");
  }

  const idCase = typeof caseId === "string" ? caseId.trim() : "";

  if (!idCase) {
    throw new AppError(
      "CASE_ID_REQUIRED",
      "Case ID diperlukan.",
      400
    );
  }

  const ip = validateIp(clientIp);
  const normalizedEmail = normalizeLoginEmail(email);

  const allowed = await checkRequestRateLimit({
    db,
    email: normalizedEmail,
    ip,
    secret: rateLimitHmacSecret,
    now
  });

  if (!allowed) {
    throw new AppError(
      "ACCOUNT_ACTIVATION_RATE_LIMITED",
      "Terlalu banyak permintaan. Cuba semula kemudian.",
      429
    );
  }

  const registration = await loadApprovedRegistration(db, idCase);

  const claimId = await findVerifiedEmailClaim({
    db,
    registration,
    email: normalizedEmail,
    keyRing
  });

  const previous = await db.prepare(`
    SELECT token_id, resend_after
    FROM account_activation_tokens
    WHERE case_id = ?
      AND consumed_at IS NULL
      AND revoked_at IS NULL
    ORDER BY issued_at DESC
    LIMIT 1
  `).bind(idCase).first();

  if (
    previous &&
    new Date(previous.resend_after).getTime() >
      new Date(now).getTime()
  ) {
    throw new AppError(
      "ACCOUNT_ACTIVATION_RESEND_TOO_SOON",
      "Sila tunggu sekurang-kurangnya 60 saat sebelum meminta pautan baharu.",
      429
    );
  }

  const rawToken = randomToken();
  const digest = await tokenDigest(rawToken, tokenHmacSecret);

  const tokenId = id();
  const issuedAt = iso(now);
  const expiresAt = new Date(
    new Date(now).getTime() + TOKEN_TTL_MINUTES * 60 * 1000
  ).toISOString();

  const resendAfter = new Date(
    new Date(now).getTime() + RESEND_DELAY_SECONDS * 1000
  ).toISOString();

  const activationUrl = validateActivationBaseUrl(baseUrl);
  activationUrl.searchParams.set("token", rawToken);

  const statements = [];

  if (previous) {
    statements.push(
      db.prepare(`
        UPDATE account_activation_tokens
        SET
          revoked_at = ?,
          revocation_reason = 'REPLACED_BY_NEW_REQUEST'
        WHERE token_id = ?
          AND consumed_at IS NULL
          AND revoked_at IS NULL
      `).bind(issuedAt, previous.token_id)
    );
  }

  statements.push(
    db.prepare(`
      INSERT INTO account_activation_tokens (
        token_id,
        case_id,
        individual_id,
        claim_id,
        token_digest,
        issued_at,
        expires_at,
        resend_after,
        delivery_status
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')
    `).bind(
      tokenId,
      idCase,
      registration.individual_id,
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
      activationUrl: activationUrl.toString(),
      expiresInMinutes: TOKEN_TTL_MINUTES
    });
  } catch {
    const failedAt = iso(new Date());

    await db.prepare(`
      UPDATE account_activation_tokens
      SET
        delivery_status = 'FAILED',
        revoked_at = ?,
        revocation_reason = 'EMAIL_DELIVERY_FAILED'
      WHERE token_id = ?
        AND consumed_at IS NULL
        AND revoked_at IS NULL
    `).bind(failedAt, tokenId).run();

    throw new AppError(
      "ACCOUNT_ACTIVATION_DELIVERY_FAILED",
      "E-mel aktivasi tidak dapat dihantar. Sila cuba semula kemudian.",
      503
    );
  }

  await db.prepare(`
    UPDATE account_activation_tokens
    SET delivery_status = 'SENT'
    WHERE token_id = ?
      AND delivery_status = 'PENDING'
      AND consumed_at IS NULL
      AND revoked_at IS NULL
  `).bind(tokenId).run();

  return {
    success: true,
    caseId: idCase,
    message: "Pautan aktivasi telah dihantar.",
    expiresInMinutes: TOKEN_TTL_MINUTES,
    resendAfterSeconds: RESEND_DELAY_SECONDS
  };
}

export async function confirmAccountActivation({
  db,
  token,
  newPassword,
  clientIp,
  tokenHmacSecret,
  rateLimitHmacSecret,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);
  validateSecret(tokenHmacSecret, "Account activation HMAC secret");
  validateSecret(rateLimitHmacSecret, "Account activation rate-limit secret");

  if (
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/i.test(token)
  ) {
    throw new AppError(
      "INVALID_ACCOUNT_ACTIVATION_TOKEN",
      "Pautan aktivasi tidak sah atau telah tamat tempoh.",
      400
    );
  }

  if (typeof newPassword !== "string") {
    throw new AppError(
      "INVALID_NEW_PASSWORD",
      "Kata laluan tidak sah.",
      400
    );
  }

  const passwordLength = Array.from(newPassword).length;
  const passwordBytes = new TextEncoder()
    .encode(newPassword).byteLength;

  if (passwordLength < 12 || passwordBytes > 1024) {
    throw new AppError(
      "INVALID_NEW_PASSWORD",
      "Kata laluan mesti sekurang-kurangnya 12 aksara dan tidak melebihi had yang dibenarkan.",
      400
    );
  }

  const ip = validateIp(clientIp);

  const rateAllowed = await checkConfirmationRateLimit({
    db,
    ip,
    secret: rateLimitHmacSecret,
    now
  });

  if (!rateAllowed) {
    throw new AppError(
      "ACCOUNT_ACTIVATION_RATE_LIMITED",
      "Terlalu banyak percubaan. Cuba semula kemudian.",
      429
    );
  }

  const digest = await tokenDigest(token, tokenHmacSecret);

  const activation = await db.prepare(`
    SELECT
      token_id,
      case_id,
      individual_id,
      claim_id,
      expires_at,
      attempt_count,
      delivery_status,
      consumed_at,
      revoked_at
    FROM account_activation_tokens
    WHERE token_digest = ?
    LIMIT 1
  `).bind(digest).first();

  if (!activation) {
    throw new AppError(
      "INVALID_ACCOUNT_ACTIVATION_TOKEN",
      "Pautan aktivasi tidak sah atau telah tamat tempoh.",
      400
    );
  }

  if (
    activation.consumed_at ||
    activation.revoked_at ||
    activation.delivery_status !== "SENT" ||
    activation.attempt_count >= MAX_TOKEN_ATTEMPTS ||
    new Date(activation.expires_at).getTime() <=
      new Date(now).getTime()
  ) {
    throw new AppError(
      "ACCOUNT_ACTIVATION_TOKEN_NOT_VALID",
      "Pautan aktivasi tidak sah atau telah tamat tempoh.",
      400
    );
  }

  const registration = await db.prepare(`
    SELECT
      c.registration_status,
      c.individual_id,
      p.workflow_stage
    FROM registration_cases c
    JOIN registration_case_profiles p
      ON p.case_id = c.case_id
    JOIN individuals i
      ON i.individual_id = c.individual_id
    WHERE c.case_id = ?
      AND i.individual_status = 'ACTIVE'
    LIMIT 1
  `).bind(activation.case_id).first();

  if (
    !registration ||
    registration.individual_id !== activation.individual_id ||
    registration.registration_status !== "APPROVED" ||
    registration.workflow_stage !== "APPROVED"
  ) {
    throw new AppError(
      "ACCOUNT_ACTIVATION_NOT_ELIGIBLE",
      "Pendaftaran tidak lagi layak untuk aktivasi.",
      409
    );
  }

  const existingLink = await db.prepare(`
    SELECT link_id
    FROM individual_account_links
    WHERE individual_id = ?
      AND link_status = 'ACTIVE'
    LIMIT 1
  `).bind(activation.individual_id).first();

  if (existingLink) {
    throw new AppError(
      "INDIVIDUAL_ALREADY_HAS_ACTIVE_ACCOUNT",
      "Individu ini telah mempunyai akaun aktif.",
      409
    );
  }

  const password = await hashPassword(newPassword);

  const userId = id();
  const credentialId = id();
  const individualLinkId = id();
  const caseLinkId = id();
  const occurredAt = iso(now);
  const actorId = `account-activation:${activation.token_id}`;

  const eventData = JSON.stringify({
    caseId: activation.case_id,
    activationTokenId: activation.token_id
  });

  const results = await db.batch([
    db.prepare(`
      UPDATE account_activation_tokens
      SET consumed_at = ?
      WHERE token_id = ?
        AND token_digest = ?
        AND delivery_status = 'SENT'
        AND consumed_at IS NULL
        AND revoked_at IS NULL
        AND attempt_count < ?
        AND expires_at > ?
        AND EXISTS (
          SELECT 1
          FROM registration_cases c
          JOIN registration_case_profiles p
            ON p.case_id = c.case_id
          WHERE c.case_id = account_activation_tokens.case_id
            AND c.individual_id = account_activation_tokens.individual_id
            AND c.registration_status = 'APPROVED'
            AND p.workflow_stage = 'APPROVED'
        )
        AND NOT EXISTS (
          SELECT 1
          FROM individual_account_links l
          WHERE l.individual_id =
            account_activation_tokens.individual_id
            AND l.link_status = 'ACTIVE'
        )
    `).bind(
      occurredAt,
      activation.token_id,
      digest,
      MAX_TOKEN_ATTEMPTS,
      occurredAt
    ),

    db.prepare(`
      INSERT INTO user_accounts (
        user_id,
        account_status,
        created_at,
        updated_at,
        created_by,
        updated_by
      )
      SELECT ?, 'PENDING_ACTIVATION', ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1
        FROM account_activation_tokens
        WHERE token_id = ?
          AND consumed_at = ?
      )
    `).bind(
      userId,
      occurredAt,
      occurredAt,
      actorId,
      actorId,
      activation.token_id,
      occurredAt
    ),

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
      WHERE EXISTS (
        SELECT 1
        FROM user_accounts
        WHERE user_id = ?
          AND account_status = 'PENDING_ACTIVATION'
      )
    `).bind(
      credentialId,
      userId,
      password.passwordHash,
      password.hashAlgorithm,
      password.hashParametersJson,
      occurredAt,
      occurredAt,
      occurredAt,
      actorId,
      actorId,
      userId
    ),

    db.prepare(`
      UPDATE user_accounts
      SET
        account_status = 'ACTIVE',
        updated_at = ?,
        updated_by = ?
      WHERE user_id = ?
        AND account_status = 'PENDING_ACTIVATION'
        AND EXISTS (
          SELECT 1
          FROM user_credentials
          WHERE user_id = ?
        )
    `).bind(
      occurredAt,
      actorId,
      userId,
      userId
    ),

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
      SELECT ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1
        FROM user_accounts
        WHERE user_id = ?
          AND account_status = 'ACTIVE'
      )
      AND EXISTS (
        SELECT 1
        FROM account_activation_tokens
        WHERE token_id = ?
          AND consumed_at = ?
      )
    `).bind(
      individualLinkId,
      activation.individual_id,
      userId,
      occurredAt,
      actorId,
      actorId,
      occurredAt,
      occurredAt,
      userId,
      activation.token_id,
      occurredAt
    ),

    db.prepare(`
      INSERT INTO account_link_events (
        event_id,
        link_id,
        event_type,
        to_status,
        actor_type,
        actor_id,
        reason,
        event_data_json,
        request_id,
        created_at
      )
      SELECT ?, ?, 'LINKED', 'ACTIVE', 'APPLICANT', ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1
        FROM individual_account_links
        WHERE link_id = ?
      )
    `).bind(
      id(),
      individualLinkId,
      activation.individual_id,
      "SELF_SERVICE_ACCOUNT_ACTIVATION",
      eventData,
      requestId,
      occurredAt,
      individualLinkId
    ),

    db.prepare(`
      INSERT INTO case_account_links (
        case_account_link_id,
        case_id,
        individual_id,
        user_id,
        individual_account_link_id,
        link_status,
        linked_at,
        created_by,
        updated_by,
        created_at,
        updated_at
      )
      SELECT ?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1
        FROM individual_account_links
        WHERE link_id = ?
          AND link_status = 'ACTIVE'
      )
      AND EXISTS (
        SELECT 1
        FROM registration_cases
        WHERE case_id = ?
          AND registration_status = 'APPROVED'
      )
    `).bind(
      caseLinkId,
      activation.case_id,
      activation.individual_id,
      userId,
      individualLinkId,
      occurredAt,
      actorId,
      actorId,
      occurredAt,
      occurredAt,
      individualLinkId,
      activation.case_id
    ),

    db.prepare(`
      INSERT INTO case_account_link_events (
        event_id,
        case_account_link_id,
        case_id,
        event_type,
        to_status,
        actor_type,
        actor_id,
        reason,
        event_data_json,
        request_id,
        created_at
      )
      SELECT ?, ?, ?, 'LINKED', 'ACTIVE', 'APPLICANT', ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1
        FROM case_account_links
        WHERE case_account_link_id = ?
      )
    `).bind(
      id(),
      caseLinkId,
      activation.case_id,
      activation.individual_id,
      "SELF_SERVICE_ACCOUNT_ACTIVATION",
      eventData,
      requestId,
      occurredAt,
      caseLinkId
    ),

    db.prepare(`
      UPDATE registration_cases
      SET
        registration_status = 'COMPLETED',
        completed_at = ?,
        updated_at = ?,
        updated_by = ?
      WHERE case_id = ?
        AND registration_status = 'APPROVED'
        AND EXISTS (
          SELECT 1
          FROM case_account_links
          WHERE case_id = ?
            AND user_id = ?
            AND link_status = 'ACTIVE'
        )
    `).bind(
      occurredAt,
      occurredAt,
      actorId,
      activation.case_id,
      activation.case_id,
      userId
    ),

    db.prepare(`
      UPDATE registration_case_profiles
      SET
        workflow_stage = 'COMPLETED',
        updated_at = ?
      WHERE case_id = ?
        AND workflow_stage = 'APPROVED'
        AND EXISTS (
          SELECT 1
          FROM registration_cases
          WHERE case_id = ?
            AND registration_status = 'COMPLETED'
        )
    `).bind(
      occurredAt,
      activation.case_id,
      activation.case_id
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
        reason,
        event_data_json,
        request_id,
        created_at
      )
      SELECT ?, ?, 'ACCOUNT_ACTIVATED', 'APPROVED', 'COMPLETED',
        'APPLICANT', ?, 'SELF_SERVICE_ACCOUNT_ACTIVATION',
        ?, ?, ?
      WHERE EXISTS (
        SELECT 1
        FROM registration_cases
        WHERE case_id = ?
          AND registration_status = 'COMPLETED'
      )
    `).bind(
      id(),
      activation.case_id,
      activation.individual_id,
      eventData,
      requestId,
      occurredAt,
      activation.case_id
    ),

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
      SELECT ?, ?, 'CREDENTIAL_CREATED', 'SERVICE', ?, ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1
        FROM user_credentials
        WHERE user_id = ?
      )
    `).bind(
      id(),
      userId,
      actorId,
      "SELF_SERVICE_ACCOUNT_ACTIVATION",
      requestId,
      eventData,
      occurredAt,
      userId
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
        ?, 'ACCOUNT', 'ACCOUNT_ACTIVATED', 'SUCCESS',
        'APPLICANT', ?, 'USER_ACCOUNT', ?, ?, ?, ?
      WHERE EXISTS (
        SELECT 1
        FROM user_accounts
        WHERE user_id = ?
          AND account_status = 'ACTIVE'
      )
      AND EXISTS (
        SELECT 1
        FROM registration_cases
        WHERE case_id = ?
          AND registration_status = 'COMPLETED'
      )
    `).bind(
      id(),
      activation.individual_id,
      userId,
      requestId,
      eventData,
      occurredAt,
      userId,
      activation.case_id
    )
  ]);

  const finalState = await db.prepare(`
    SELECT
      u.account_status,
      c.registration_status,
      p.workflow_stage,
      l.link_status AS individual_link_status,
      cl.link_status AS case_link_status,
      t.consumed_at
    FROM user_accounts u
    JOIN individual_account_links l
      ON l.user_id = u.user_id
    JOIN case_account_links cl
      ON cl.user_id = u.user_id
    JOIN registration_cases c
      ON c.case_id = cl.case_id
    JOIN registration_case_profiles p
      ON p.case_id = c.case_id
    JOIN account_activation_tokens t
      ON t.token_id = ?
    WHERE u.user_id = ?
      AND l.link_status = 'ACTIVE'
      AND cl.link_status = 'ACTIVE'
    LIMIT 1
  `).bind(activation.token_id, userId).first();

  if (
    !finalState ||
    finalState.account_status !== "ACTIVE" ||
    finalState.registration_status !== "COMPLETED" ||
    finalState.workflow_stage !== "COMPLETED" ||
    finalState.individual_link_status !== "ACTIVE" ||
    finalState.case_link_status !== "ACTIVE" ||
    !finalState.consumed_at
  ) {
    throw new AppError(
      "ACCOUNT_ACTIVATION_CONFLICT",
      "Aktivasi tidak dapat diselesaikan. Sila hubungi pentadbir.",
      409
    );
  }

  return {
    success: true,
    userId,
    accountStatus: "ACTIVE",
    registrationStatus: "COMPLETED",
    message: "Akaun berjaya diaktifkan. Sila log masuk menggunakan e-mel dan kata laluan baharu."
  };
}
