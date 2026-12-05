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

  for (const [version, secret] of Object.entries(keyRing)) {
    if (
      !/^[A-Za-z0-9._-]{1,64}$/.test(version) ||
      typeof secret !== "string" ||
      new TextEncoder().encode(secret).byteLength < 32
    ) {
      throw new AppError(
        "IDENTITY_KEY_CONFIGURATION_INVALID",
        "Konfigurasi identiti tidak sah.",
        503
      );
    }
  }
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
  const emailCount = await incrementRateLimit({
    db,
    scope: "EMAIL",
    subject: email,
    secret,
    now
  });

  const ipCount = await incrementRateLimit({
    db,
    scope: "REQUEST_IP",
    subject: ip,
    secret,
    now
  });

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
    scope: "CONFIRMATION_IP",
    subject: ip,
    secret,
    now
  });

  return count <= 20;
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
    url.password ||
    url.searchParams.has("token") ||
    url.hash
  ) {
    throw new AppError(
      "ACCOUNT_ACTIVATION_CONFIGURATION_INVALID",
      "Pautan aktivasi mesti menggunakan HTTPS dan URL asas yang bersih.",
      503
    );
  }

  return url;
}

async function loadApprovedRegistration(db, caseId) {
  return db.prepare(`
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
      AND c.registration_status = 'APPROVED'
      AND p.workflow_stage = 'APPROVED'
      AND i.individual_status = 'ACTIVE'
    LIMIT 1
  `).bind(caseId).first();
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
      ic.individual_id
    FROM identity_claim_slots s
    JOIN identity_claims ic
      ON ic.claim_id = s.claim_id
    JOIN case_identity_claims cic
      ON cic.claim_id = ic.claim_id
    JOIN registration_case_profiles p
      ON p.case_id = cic.case_id
    WHERE s.identity_type = 'LOGIN_EMAIL'
      AND s.issuer_scope = 'GLOBAL'
      AND (${conditions.join(" OR ")})
      AND ic.individual_id = ?
      AND ic.claim_status = 'VERIFIED'
      AND ic.identity_type = 'LOGIN_EMAIL'
      AND ic.issuer_scope = 'GLOBAL'
      AND cic.case_id = ?
      AND cic.individual_id = ?
      AND cic.link_status = 'ACTIVE'
      AND (
        (
          p.registration_method = 'METHOD_A'
          AND cic.link_purpose = 'PRIMARY_IDENTITY'
        )
        OR
        (
          p.registration_method = 'METHOD_B'
          AND cic.link_purpose = 'CONTACT'
        )
      )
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
    return null;
  }

  return rows[0].claim_id;
}

function genericActivationRequestResponse(caseId) {
  return {
    success: true,
    caseId,
    message:
      "Jika pendaftaran layak dan alamat e-mel sepadan, pautan aktivasi akan dihantar.",
    expiresInMinutes: TOKEN_TTL_MINUTES,
    resendAfterSeconds: RESEND_DELAY_SECONDS
  };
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
  validateSecret(
    rateLimitHmacSecret,
    "Account activation rate-limit secret"
  );
  validateKeyRing(keyRing);

  if (typeof sendEmail !== "function") {
    throw new TypeError("Account activation email sender is required.");
  }

  const idCase = typeof caseId === "string" ? caseId.trim() : "";

  if (!idCase || idCase.length > 128) {
    throw new AppError(
      "INVALID_ACCOUNT_ACTIVATION_REQUEST",
      "Permintaan aktivasi tidak sah.",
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

  if (!registration) {
    return genericActivationRequestResponse(idCase);
  }

  const claimId = await findVerifiedEmailClaim({
    db,
    registration,
    email: normalizedEmail,
    keyRing
  });

  if (!claimId) {
    return genericActivationRequestResponse(idCase);
  }

  const existingLink = await db.prepare(`
    SELECT link_id
    FROM individual_account_links
    WHERE individual_id = ?
      AND link_status = 'ACTIVE'
    LIMIT 1
  `).bind(registration.individual_id).first();

  if (existingLink) {
    return genericActivationRequestResponse(idCase);
  }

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

  const tokenId = id();
  const rawToken = `${tokenId}.${randomToken()}`;
  const tokenSecret = rawToken.slice(tokenId.length + 1);
  const digest = await tokenDigest(tokenSecret, tokenHmacSecret);
  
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
    await db.prepare(`
      UPDATE account_activation_tokens
      SET
        delivery_status = 'FAILED',
        revoked_at = ?,
        revocation_reason = 'EMAIL_DELIVERY_FAILED'
      WHERE token_id = ?
        AND delivery_status = 'PENDING'
        AND consumed_at IS NULL
        AND revoked_at IS NULL
    `).bind(issuedAt, tokenId).run();

    throw new AppError(
      "ACCOUNT_ACTIVATION_DELIVERY_FAILED",
      "E-mel aktivasi tidak dapat dihantar. Sila cuba semula kemudian.",
      503
    );
  }

  const delivery = await db.prepare(`
    UPDATE account_activation_tokens
    SET delivery_status = 'SENT'
    WHERE token_id = ?
      AND delivery_status = 'PENDING'
      AND consumed_at IS NULL
      AND revoked_at IS NULL
  `).bind(tokenId).run();

  if ((delivery.meta?.changes ?? 0) !== 1) {
    throw new AppError(
      "ACCOUNT_ACTIVATION_DELIVERY_STATE_CONFLICT",
      "Status penghantaran pautan aktivasi tidak dapat disahkan.",
      409
    );
  }

  return genericActivationRequestResponse(idCase);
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
  validateSecret(
    rateLimitHmacSecret,
    "Account activation rate-limit secret"
  );

const tokenMatch =
  typeof token === "string"
    ? token.match(
        /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.([a-f0-9]{64})$/i
      )
    : null;

  if (!tokenMatch) {
    throw new AppError(
      "INVALID_ACCOUNT_ACTIVATION_TOKEN",
      "Pautan aktivasi tidak sah atau telah tamat tempoh.",
      400
    );
  }
  
  const tokenId = tokenMatch[1];
  const tokenSecret = tokenMatch[2];
  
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

  const digest = await tokenDigest(tokenSecret, tokenHmacSecret);

  const activation = await db.prepare(`
    SELECT
      token_id,
      token_digest,
      case_id,
      individual_id,
      claim_id,
      expires_at,
      attempt_count,
      delivery_status,
      consumed_at,
      revoked_at
    FROM account_activation_tokens
    WHERE token_id = ?
    LIMIT 1
  `).bind(tokenId).first();

  if (
    !activation ||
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

  if (activation.token_digest !== digest) {
    const failedAt = iso(now);

    await db.prepare(`
      UPDATE account_activation_tokens
      SET
        attempt_count = attempt_count + 1,
        revoked_at = CASE
          WHEN attempt_count + 1 >= ?
          THEN ?
          ELSE revoked_at
        END,
        revocation_reason = CASE
          WHEN attempt_count + 1 >= ?
          THEN 'MAX_ATTEMPTS_EXCEEDED'
          ELSE revocation_reason
        END
      WHERE token_id = ?
        AND token_digest = ?
        AND delivery_status = 'SENT'
        AND consumed_at IS NULL
        AND revoked_at IS NULL
        AND expires_at > ?
        AND attempt_count < ?
    `).bind(
      MAX_TOKEN_ATTEMPTS,
      failedAt,
      MAX_TOKEN_ATTEMPTS,
      tokenId,
      activation.token_digest,
      failedAt,
      MAX_TOKEN_ATTEMPTS
    ).run();

    throw new AppError(
      "ACCOUNT_ACTIVATION_TOKEN_NOT_VALID",
      "Pautan aktivasi tidak sah atau telah tamat tempoh.",
      400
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

  const statements = [
    // The receipt trigger validates the consumed token and all
    // registration, identity and Individual eligibility conditions.
    db.prepare(`
      UPDATE account_activation_tokens
      SET
        consumed_at = ?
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
          JOIN individuals i
            ON i.individual_id = c.individual_id
          WHERE c.case_id = account_activation_tokens.case_id
            AND c.individual_id = account_activation_tokens.individual_id
            AND c.registration_status = 'APPROVED'
            AND p.workflow_stage = 'APPROVED'
            AND i.individual_status = 'ACTIVE'
        )
        AND EXISTS (
          SELECT 1
          FROM identity_claims ic
          WHERE ic.claim_id = account_activation_tokens.claim_id
            AND ic.individual_id = account_activation_tokens.individual_id
            AND ic.claim_status = 'VERIFIED'
            AND ic.identity_type = 'LOGIN_EMAIL'
            AND ic.issuer_scope = 'GLOBAL'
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
      INSERT INTO account_activation_receipts (
        token_id,
        user_id,
        case_id,
        individual_id,
        claim_id,
        actor_id,
        request_id,
        created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      activation.token_id,
      userId,
      activation.case_id,
      activation.individual_id,
      activation.claim_id,
      actorId,
      requestId,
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
      VALUES (?, 'PENDING_ACTIVATION', ?, ?, ?, ?)
    `).bind(
      userId,
      occurredAt,
      occurredAt,
      actorId,
      actorId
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
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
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
      actorId
    ),

    db.prepare(`
      UPDATE user_accounts
      SET
        account_status = 'ACTIVE',
        updated_at = ?,
        updated_by = ?
      WHERE user_id = ?
        AND account_status = 'PENDING_ACTIVATION'
    `).bind(
      occurredAt,
      actorId,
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
      VALUES (?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?)
    `).bind(
      individualLinkId,
      activation.individual_id,
      userId,
      occurredAt,
      actorId,
      actorId,
      occurredAt,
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
      VALUES (?, ?, 'LINKED', 'ACTIVE', 'APPLICANT', ?, ?, ?, ?, ?)
    `).bind(
      id(),
      individualLinkId,
      activation.individual_id,
      "SELF_SERVICE_ACCOUNT_ACTIVATION",
      eventData,
      requestId,
      occurredAt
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
      VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?, ?, ?, ?)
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
      occurredAt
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
      VALUES (?, ?, ?, 'LINKED', 'ACTIVE', 'APPLICANT', ?, ?, ?, ?, ?)
    `).bind(
      id(),
      caseLinkId,
      activation.case_id,
      activation.individual_id,
      "SELF_SERVICE_ACCOUNT_ACTIVATION",
      eventData,
      requestId,
      occurredAt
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
    `).bind(
      occurredAt,
      occurredAt,
      actorId,
      activation.case_id
    ),

    db.prepare(`
      UPDATE registration_case_profiles
      SET
        workflow_stage = 'COMPLETED',
        updated_at = ?
      WHERE case_id = ?
        AND workflow_stage = 'APPROVED'
    `).bind(
      occurredAt,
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
      VALUES (
        ?, ?, 'ACCOUNT_ACTIVATED', 'APPROVED', 'COMPLETED',
        'APPLICANT', ?, 'SELF_SERVICE_ACCOUNT_ACTIVATION',
        ?, ?, ?
      )
    `).bind(
      id(),
      activation.case_id,
      activation.individual_id,
      eventData,
      requestId,
      occurredAt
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
      VALUES (
        ?, ?, 'CREDENTIAL_CREATED', 'SERVICE', ?,
        'SELF_SERVICE_ACCOUNT_ACTIVATION', ?, ?, ?
      )
    `).bind(
      id(),
      userId,
      actorId,
      requestId,
      eventData,
      occurredAt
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
      VALUES (
        ?, 'ACCOUNT', 'ACCOUNT_ACTIVATED', 'SUCCESS',
        'APPLICANT', ?, 'USER_ACCOUNT', ?, ?, ?, ?
      )
    `).bind(
      id(),
      activation.individual_id,
      userId,
      requestId,
      eventData,
      occurredAt
    ),

    db.prepare(`
      UPDATE method_b_applicant_access_tokens
      SET
        revoked_at = ?,
        revocation_reason = 'ACCOUNT_ACTIVATED'
      WHERE case_id = ?
        AND revoked_at IS NULL
    `).bind(
      occurredAt,
      activation.case_id
    )
  ];
  
  try {
    // D1 batch executes these statements transactionally.
    // Any constraint or trigger failure must roll back the entire batch.
    await db.batch(statements);
  } catch {
    throw new AppError(
      "ACCOUNT_ACTIVATION_CONFLICT",
      "Aktivasi tidak dapat diselesaikan. Pautan mungkin telah digunakan atau pendaftaran tidak lagi layak.",
      409
    );
  }


  return {
    success: true,
    userId,
    accountStatus: "ACTIVE",
    registrationStatus: "COMPLETED",
    message:
      "Akaun berjaya diaktifkan. Sila log masuk menggunakan e-mel dan kata laluan baharu."
  };
}
