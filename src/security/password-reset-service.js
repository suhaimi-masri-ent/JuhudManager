
import {
  createLoginEmailFingerprints,
  normalizeLoginEmail
} from "./identity-fingerprint.js";

import {
  generateResetToken,
  digestResetToken
} from "./reset-token.js";

import {
  checkPasswordResetRateLimit
} from "./password-reset-rate-limiter.js";

const TOKEN_TTL_MINUTES = 15;

const GENERIC_RESPONSE = Object.freeze({
  message:
    "Jika alamat e-mel tersebut mempunyai akaun yang layak, arahan pemulihan kata laluan akan dihantar."
});

const IDENTITY_LOOKUP_SQL = `
  SELECT DISTINCT
    u.user_id,
    c.credential_version
  FROM identity_fingerprints f
  JOIN identity_claims ic
    ON ic.claim_id = f.claim_id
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
  JOIN user_accounts u
    ON u.user_id = l.user_id
  JOIN user_credentials c
    ON c.user_id = u.user_id
  WHERE ic.identity_type = 'LOGIN_EMAIL'
    AND ic.issuer_scope = ?
    AND ic.claim_status = 'VERIFIED'
    AND f.normalization_version = ?
    AND u.account_status IN ('ACTIVE', 'LIMITED')
    AND (%FINGERPRINT_CONDITIONS%)
`;

function createId() {
  return crypto.randomUUID();
}

function getTimestamp(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new TypeError("Invalid password reset timestamp.");
  }

  return date.toISOString();
}

function validateDependencies({
  db,
  keyRing,
  tokenHmacSecret,
  rateLimitHmacSecret,
  baseUrl,
  sendEmail
}) {
  if (
    !db ||
    typeof db.prepare !== "function" ||
    typeof db.batch !== "function"
  ) {
    throw new TypeError("A Cloudflare D1 database binding is required.");
  }

  if (
    !keyRing ||
    typeof keyRing !== "object" ||
    Array.isArray(keyRing) ||
    Object.keys(keyRing).length === 0
  ) {
    throw new TypeError("Identity fingerprint key ring is required.");
  }

  if (
    typeof tokenHmacSecret !== "string" ||
    new TextEncoder().encode(tokenHmacSecret).byteLength < 32
  ) {
    throw new TypeError(
      "Password reset HMAC secret must contain at least 32 bytes."
    );
  }

  if (
    typeof rateLimitHmacSecret !== "string" ||
    new TextEncoder().encode(rateLimitHmacSecret).byteLength < 32
  ) {
    throw new TypeError(
      "Rate limit HMAC secret must contain at least 32 bytes."
    );
  }

  if (typeof sendEmail !== "function") {
    throw new TypeError(
      "Password reset email delivery function is required."
    );
  }

  let parsedUrl;

  try {
    parsedUrl = new URL(baseUrl);
  } catch {
    throw new TypeError("A valid password reset base URL is required.");
  }

  const isLocalhost = [
    "localhost",
    "127.0.0.1"
  ].includes(parsedUrl.hostname);

  if (
    parsedUrl.protocol !== "https:" &&
    !(isLocalhost && parsedUrl.protocol === "http:")
  ) {
    throw new TypeError(
      "Password reset base URL must use HTTPS."
    );
  }

  return parsedUrl;
}

async function findEligibleAccount(db, fingerprints) {
  const conditions = fingerprints.map(
    () => "(f.key_version = ? AND f.fingerprint = ?)"
  );

  const sql = IDENTITY_LOOKUP_SQL.replace(
    "%FINGERPRINT_CONDITIONS%",
    conditions.join(" OR ")
  );

  const bindings = [
    "GLOBAL",
    fingerprints[0].normalizationVersion
  ];

  for (const item of fingerprints) {
    bindings.push(item.keyVersion, item.fingerprint);
  }

  const result = await db
    .prepare(sql)
    .bind(...bindings)
    .all();

  return result.results ?? [];
}

async function getOutstandingTokens(db, userId) {
  const result = await db.prepare(`
    SELECT reset_token_id
    FROM password_reset_tokens
    WHERE user_id = ?
      AND consumed_at IS NULL
      AND revoked_at IS NULL
  `)
    .bind(userId)
    .all();

  return result.results ?? [];
}

function createRecoveryEventStatement(
  db,
  {
    eventId,
    userId,
    tokenId,
    eventType,
    reason,
    requestId
  }
) {
  return db.prepare(`
    INSERT INTO password_recovery_events (
      recovery_event_id,
      user_id,
      reset_token_id,
      event_type,
      actor_type,
      actor_id,
      reason,
      request_id
    )
    VALUES (?, ?, ?, ?, 'SERVICE', 'password-reset-service', ?, ?)
  `).bind(
    eventId,
    userId,
    tokenId,
    eventType,
    reason ?? null,
    requestId ?? null
  );
}

export async function requestPasswordReset({
  db,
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
  const parsedBaseUrl = validateDependencies({
    db,
    keyRing,
    tokenHmacSecret,
    rateLimitHmacSecret,
    baseUrl,
    sendEmail
  });

  const timestamp = getTimestamp(now);

  // Rate limiting must happen before email validation and account lookup.
  // Invalid email requests still consume the IP quota.
  const rateLimit = await checkPasswordResetRateLimit({
    db,
    email,
    clientIp,
    hmacSecret: rateLimitHmacSecret,
    now
  });

  if (!rateLimit.allowed) {
    return { ...GENERIC_RESPONSE };
  }

  let normalizedEmail;

  try {
    normalizedEmail = normalizeLoginEmail(email);
  } catch {
    return { ...GENERIC_RESPONSE };
  }

  const fingerprints = await createLoginEmailFingerprints(
    normalizedEmail,
    keyRing,
    { issuerScope: "GLOBAL" }
  );

  const accounts = await findEligibleAccount(db, fingerprints);

  // Do not issue a token if the identity resolves ambiguously.
  if (accounts.length !== 1) {
    return { ...GENERIC_RESPONSE };
  }

  const account = accounts[0];

  const outstandingTokens = await getOutstandingTokens(
    db,
    account.user_id
  );

  const rawToken = generateResetToken();

  // This secret is dedicated to reset-token digests.
  const tokenDigest = await digestResetToken(
    rawToken,
    tokenHmacSecret
  );

  const resetTokenId = createId();

  const expiresAt = new Date(
    new Date(timestamp).getTime() +
    TOKEN_TTL_MINUTES * 60 * 1000
  ).toISOString();

  const statements = [];

  // Revoke previous outstanding tokens, including expired tokens.
  for (const oldToken of outstandingTokens) {
    const revokeReason = "REPLACED_BY_NEW_RESET_REQUEST";

    statements.push(
      db.prepare(`
        UPDATE password_reset_tokens
        SET revoked_at = ?,
            revocation_reason = ?
        WHERE reset_token_id = ?
          AND consumed_at IS NULL
          AND revoked_at IS NULL
      `).bind(
        timestamp,
        revokeReason,
        oldToken.reset_token_id
      )
    );

    statements.push(
      db.prepare(`
        INSERT INTO password_recovery_events (
          recovery_event_id,
          user_id,
          reset_token_id,
          event_type,
          actor_type,
          actor_id,
          reason,
          request_id
        )
        SELECT ?, ?, ?, 'RESET_TOKEN_REVOKED',
               'SERVICE', 'password-reset-service', ?, ?
        WHERE EXISTS (
          SELECT 1
          FROM password_reset_tokens
          WHERE reset_token_id = ?
            AND revoked_at = ?
        )
      `).bind(
        createId(),
        account.user_id,
        oldToken.reset_token_id,
        revokeReason,
        requestId,
        oldToken.reset_token_id,
        timestamp
      )
    );
  }

  statements.push(
    db.prepare(`
      INSERT INTO password_reset_tokens (
        reset_token_id,
        user_id,
        token_digest,
        credential_version,
        issued_at,
        expires_at,
        created_by,
        delivery_status
      )
      VALUES (?, ?, ?, ?, ?, ?, 'password-reset-service', 'PENDING')
    `).bind(
      resetTokenId,
      account.user_id,
      tokenDigest,
      account.credential_version,
      timestamp,
      expiresAt
    )
  );

  statements.push(
    createRecoveryEventStatement(db, {
      eventId: createId(),
      userId: account.user_id,
      tokenId: resetTokenId,
      eventType: "RESET_TOKEN_ISSUED",
      reason: "PASSWORD_RESET_REQUESTED",
      requestId
    })
  );

  // Token creation and previous-token revocation are atomic.
  // A concurrent request may win the one-outstanding-token race.
  // Treat only that specific uniqueness conflict as a generic response.
  try {
    await db.batch(statements);
  } catch (error) {
    const message = error instanceof Error
      ? error.message
      : String(error);

    if (
      /UNIQUE constraint failed:\s*password_reset_tokens\.user_id(?:\s|$|:)/i
        .test(message)
    ) {
      return { ...GENERIC_RESPONSE };
    }

    throw error;
  }
  
  parsedBaseUrl.searchParams.set("token", rawToken);

  try {
    await sendEmail({
      to: normalizedEmail,
      resetUrl: parsedBaseUrl.toString(),
      expiresAt,
      expiresInMinutes: TOKEN_TTL_MINUTES
    });
  } catch {
    const failureTimestamp = getTimestamp(new Date());

    await db.batch([
      db.prepare(`
        UPDATE password_reset_tokens
        SET delivery_status = 'FAILED',
            revoked_at = ?,
            revocation_reason = 'EMAIL_DELIVERY_FAILED'
        WHERE reset_token_id = ?
          AND delivery_status = 'PENDING'
          AND consumed_at IS NULL
          AND revoked_at IS NULL
      `).bind(
        failureTimestamp,
        resetTokenId
      ),

      db.prepare(`
        INSERT INTO password_recovery_events (
          recovery_event_id,
          user_id,
          reset_token_id,
          event_type,
          actor_type,
          actor_id,
          reason,
          request_id
        )
        SELECT ?, ?, ?, 'RESET_TOKEN_REVOKED',
               'SERVICE', 'password-reset-service',
               'EMAIL_DELIVERY_FAILED', ?
        WHERE EXISTS (
          SELECT 1
          FROM password_reset_tokens
          WHERE reset_token_id = ?
            AND delivery_status = 'FAILED'
            AND revoked_at = ?
        )
      `).bind(
        createId(),
        account.user_id,
        resetTokenId,
        requestId,
        resetTokenId,
        failureTimestamp
      )
    ]);

    return { ...GENERIC_RESPONSE };
  }

  // Only mark SENT after the delivery provider accepts the request.
  await db.prepare(`
    UPDATE password_reset_tokens
    SET delivery_status = 'SENT'
    WHERE reset_token_id = ?
      AND delivery_status = 'PENDING'
      AND consumed_at IS NULL
      AND revoked_at IS NULL
  `).bind(resetTokenId).run();

  return { ...GENERIC_RESPONSE };
}

export const passwordResetServiceConfiguration = Object.freeze({
  tokenTtlMinutes: TOKEN_TTL_MINUTES,
  genericResponse: GENERIC_RESPONSE
});
