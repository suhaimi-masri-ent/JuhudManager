
import {
  constantTimeEqual,
  decryptValue,
  generateOtp,
  hashOtp,
  hashValue
} from "./crypto.js";

import {
  calculateEmailHashes,
  httpError,
  normalizeEmail,
  nowIso,
  plusSeconds,
  requireOtpSecrets
} from "./otp-common.js";

import {
  expireRegistrationDraftIfDue
} from "./registration-lifecycle.js";

const OTP_LIFETIME_SECONDS = 5 * 60;
const OTP_RESEND_SECONDS = 60;
const OTP_MAX_ATTEMPTS = 5;
const RATE_WINDOW_SECONDS = 15 * 60;
const RATE_MAX_REQUESTS = 5;
const RECOVERY_GRANT_SECONDS = 10 * 60;
const EMAIL_RESERVATION_SECONDS = 15 * 60;

const GENERIC_REQUEST_RESPONSE = {
  requested: true,
  message:
    "If an eligible registration exists for this email, recovery instructions will be sent to its original email address."
};

function maskEmail(value) {
  const [local, domain] = String(value).split("@");

  if (!local || !domain) return "********";

  const visibleLocal = local.length <= 2
    ? local.slice(0, 1)
    : local.slice(0, 2);

  const domainParts = domain.split(".");
  const domainName = domainParts.shift() ?? "";
  const suffix = domainParts.length
    ? `.${domainParts.join(".")}`
    : "";

  const visibleDomain = domainName.length
    ? domainName.slice(0, 1)
    : "";

  return `${visibleLocal}***@${visibleDomain}***${suffix}`;
}

function maskName(value) {
  const words = String(value ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (!words.length) return null;

  return words
    .map(word => `${word.slice(0, 1)}***`)
    .join(" ");
}

function randomGrantToken() {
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

function requireRecoveryEnvironment(env) {
  requireOtpSecrets(env);

  if (!env.ENCRYPTION_KEY) {
    throw new Error("Encryption secret is not configured.");
  }

  if (
    !env.OTP_DELIVERY ||
    typeof env.OTP_DELIVERY.send !== "function"
  ) {
    throw httpError(
      "OTP delivery provider is not configured.",
      503
    );
  }
}

async function findEligibleRecoveryClaim({
  db,
  env,
  normalizedEmail,
  currentTime
}) {
  const { identityHash } = await calculateEmailHashes(
    env,
    normalizedEmail
  );

  return db.prepare(
    `SELECT
       c.claim_id,
       c.user_id,
       c.identity_id,
       c.email_hash,
       i.encrypted_value,
       i.verification_status,
       i.expires_at AS identity_expires_at,
       u.full_name,
       r.registration_status,
       r.draft_expires_at
     FROM registration_draft_email_claims c
     INNER JOIN user_auth_identities i
       ON i.identity_id = c.identity_id
      AND i.user_id = c.user_id
     INNER JOIN users u
       ON u.user_id = c.user_id
     INNER JOIN user_registration_reviews r
       ON r.user_id = c.user_id
     WHERE c.email_hash = ?1
       AND c.claim_status = 'ACTIVE'
       AND c.expires_at > ?2
       AND i.identity_type = 'EMAIL'
       AND i.identity_scope = 'GLOBAL'
       AND i.identity_hash = ?1
       AND i.verification_status IN ('PENDING', 'EXPIRED')
       AND i.verified_at IS NULL
       AND u.account_status = 'DISABLED'
       AND u.email IS NULL
       AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
       AND r.draft_expired_at IS NULL
       AND r.draft_expires_at > ?2
     LIMIT 1`
  ).bind(
    identityHash,
    currentTime
  ).first();
}

/**
 * Request recovery OTP.
 *
 * The supplied email is used only to locate the original
 * active email claim. Delivery always goes to the encrypted
 * original email identity stored in the database.
 *
 * The response is generic to avoid account enumeration.
 */
export async function requestRegistrationRecoveryOtp({
  db,
  env,
  email
}) {
  requireRecoveryEnvironment(env);

  const normalizedEmail = normalizeEmail(email);
  const currentDate = new Date();
  const currentTime = currentDate.toISOString();

  const claim = await findEligibleRecoveryClaim({
    db,
    env,
    normalizedEmail,
    currentTime
  });

  if (!claim) {
    return GENERIC_REQUEST_RESPONSE;
  }

  const lifecycle = await expireRegistrationDraftIfDue({
    db,
    userId: claim.user_id,
    now: currentTime
  });

  if (lifecycle.expired) {
    return GENERIC_REQUEST_RESPONSE;
  }

  const originalEmail = await decryptValue(
    env.ENCRYPTION_KEY,
    claim.encrypted_value
  );

  const normalizedOriginalEmail = normalizeEmail(originalEmail);

  const { identityHash, destinationHash } =
    await calculateEmailHashes(
      env,
      normalizedOriginalEmail
    );

  // Never send recovery OTP to an address other than the
  // original email identity stored in the database.
  if (
    identityHash !== claim.email_hash ||
    normalizedOriginalEmail !== normalizedEmail
  ) {
    return GENERIC_REQUEST_RESPONSE;
  }

  const windowStart = new Date(
    currentDate.getTime() - RATE_WINDOW_SECONDS * 1000
  ).toISOString();

  const cooldownStart = new Date(
    currentDate.getTime() - OTP_RESEND_SECONDS * 1000
  ).toISOString();

  const otp = generateOtp();
  const recoveryOtpId = crypto.randomUUID();

  const otpHash = await hashOtp(
    env.OTP_HASH_SECRET,
    "REGISTER_RECOVERY",
    destinationHash,
    otp
  );

  const expiresAt = plusSeconds(
    currentDate,
    OTP_LIFETIME_SECONDS
  );

  const results = await db.batch([
    // 1. Invalidate the previous active OTP only when
    // the new request passes rate and cooldown checks.
    db.prepare(
      `UPDATE registration_recovery_otp_requests
       SET invalidated_at = ?1
       WHERE claim_id = ?2
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND (
           SELECT COUNT(*)
           FROM registration_recovery_otp_requests
           WHERE claim_id = ?2
             AND created_at >= ?3
         ) < ?4
         AND NOT EXISTS (
           SELECT 1
           FROM registration_recovery_otp_requests
           WHERE claim_id = ?2
             AND last_sent_at > ?5
         )
         AND EXISTS (
           SELECT 1
           FROM registration_draft_email_claims c
           INNER JOIN user_registration_reviews r
             ON r.user_id = c.user_id
           WHERE c.claim_id = ?2
             AND c.user_id = ?6
             AND c.identity_id = ?7
             AND c.claim_status = 'ACTIVE'
             AND c.expires_at > ?1
             AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
             AND r.draft_expired_at IS NULL
             AND r.draft_expires_at > ?1
         )`
    ).bind(
      currentTime,
      claim.claim_id,
      windowStart,
      RATE_MAX_REQUESTS,
      cooldownStart,
      claim.user_id,
      claim.identity_id
    ),

    // 2. Insert the replacement OTP only if all conditions hold.
    db.prepare(
      `INSERT INTO registration_recovery_otp_requests (
         recovery_otp_id,
         claim_id,
         user_id,
         identity_id,
         otp_hash,
         otp_hash_key_version,
         expires_at,
         attempt_count,
         max_attempts,
         last_sent_at,
         created_at
       )
       SELECT
         ?1, ?2, ?3, ?4, ?5, 1, ?6, 0, ?7, ?8, ?8
       WHERE
         (
           SELECT COUNT(*)
           FROM registration_recovery_otp_requests
           WHERE claim_id = ?2
             AND created_at >= ?9
         ) < ?10
         AND NOT EXISTS (
           SELECT 1
           FROM registration_recovery_otp_requests
           WHERE claim_id = ?2
             AND last_sent_at > ?11
         )
         AND EXISTS (
           SELECT 1
           FROM registration_draft_email_claims c
           INNER JOIN user_auth_identities i
             ON i.identity_id = c.identity_id
            AND i.user_id = c.user_id
           INNER JOIN users u
             ON u.user_id = c.user_id
           INNER JOIN user_registration_reviews r
             ON r.user_id = c.user_id
           WHERE c.claim_id = ?2
             AND c.user_id = ?3
             AND c.identity_id = ?4
             AND c.claim_status = 'ACTIVE'
             AND c.expires_at > ?8
             AND i.identity_hash = ?12
             AND i.verification_status IN ('PENDING', 'EXPIRED')
             AND i.verified_at IS NULL
             AND u.account_status = 'DISABLED'
             AND u.email IS NULL
             AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
             AND r.draft_expired_at IS NULL
             AND r.draft_expires_at > ?8
         )`
    ).bind(
      recoveryOtpId,
      claim.claim_id,
      claim.user_id,
      claim.identity_id,
      otpHash,
      expiresAt,
      OTP_MAX_ATTEMPTS,
      currentTime,
      windowStart,
      RATE_MAX_REQUESTS,
      cooldownStart,
      identityHash
    )
  ]);

  if ((results?.[1]?.meta?.changes ?? 0) !== 1) {
    return GENERIC_REQUEST_RESPONSE;
  }

  try {
    await env.OTP_DELIVERY.send({
      destinationType: "EMAIL",
      destination: normalizedOriginalEmail,
      purpose: "REGISTER_RECOVERY",
      otp,
      expiresInMinutes: 5
    });
  } catch {
    await db.prepare(
      `UPDATE registration_recovery_otp_requests
       SET invalidated_at = ?1
       WHERE recovery_otp_id = ?2
         AND consumed_at IS NULL
         AND invalidated_at IS NULL`
    ).bind(
      nowIso(),
      recoveryOtpId
    ).run();

    throw httpError(
      "Recovery instructions could not be delivered. Please try again later.",
      503
    );
  }

  return GENERIC_REQUEST_RESPONSE;
}

/**
 * Verify a recovery OTP and issue a one-use grant.
 *
 * Any previous unconsumed grant is invalidated before the
 * replacement grant is inserted. This is required by the
 * database's one-active-grant-per-claim unique index.
 *
 * Grant creation and OTP consumption are atomic.
 */
export async function verifyRegistrationRecoveryOtp({
  db,
  env,
  email,
  otp
}) {
  requireOtpSecrets(env);

  if (!/^\d{6}$/.test(String(otp ?? ""))) {
    throw httpError("Recovery OTP is invalid or expired.", 400);
  }

  const normalizedEmail = normalizeEmail(email);
  const currentDate = new Date();
  const currentTime = currentDate.toISOString();

  const { identityHash, destinationHash } =
    await calculateEmailHashes(env, normalizedEmail);

  const claim = await findEligibleRecoveryClaim({
    db,
    env,
    normalizedEmail,
    currentTime
  });

  if (!claim || claim.email_hash !== identityHash) {
    throw httpError("Recovery OTP is invalid or expired.", 400);
  }

  const lifecycle = await expireRegistrationDraftIfDue({
    db,
    userId: claim.user_id,
    now: currentTime
  });

  if (lifecycle.expired) {
    throw httpError("Recovery OTP is invalid or expired.", 400);
  }

  const row = await db.prepare(
    `SELECT
       recovery_otp_id,
       otp_hash,
       expires_at,
       attempt_count,
       max_attempts
     FROM registration_recovery_otp_requests
     WHERE claim_id = ?1
       AND user_id = ?2
       AND identity_id = ?3
       AND consumed_at IS NULL
       AND invalidated_at IS NULL
     ORDER BY created_at DESC
     LIMIT 1`
  ).bind(
    claim.claim_id,
    claim.user_id,
    claim.identity_id
  ).first();

  if (!row) {
    throw httpError("Recovery OTP is invalid or expired.", 400);
  }

  if (
    !Number.isFinite(new Date(row.expires_at).getTime()) ||
    new Date(row.expires_at).getTime() <= currentDate.getTime()
  ) {
    await db.prepare(
      `UPDATE registration_recovery_otp_requests
       SET invalidated_at = ?1
       WHERE recovery_otp_id = ?2
         AND consumed_at IS NULL
         AND invalidated_at IS NULL`
    ).bind(
      currentTime,
      row.recovery_otp_id
    ).run();

    throw httpError("Recovery OTP is invalid or expired.", 400);
  }

  if (row.attempt_count >= row.max_attempts) {
    throw httpError("Recovery OTP attempt limit reached.", 429);
  }

  const candidateHash = await hashOtp(
    env.OTP_HASH_SECRET,
    "REGISTER_RECOVERY",
    destinationHash,
    String(otp)
  );

  if (!constantTimeEqual(candidateHash, row.otp_hash)) {
    const updated = await db.prepare(
      `UPDATE registration_recovery_otp_requests
       SET
         attempt_count = attempt_count + 1,
         invalidated_at = CASE
           WHEN attempt_count + 1 >= max_attempts THEN ?1
           ELSE invalidated_at
         END
       WHERE recovery_otp_id = ?2
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND expires_at > ?1
         AND attempt_count < max_attempts
       RETURNING attempt_count, max_attempts`
    ).bind(
      currentTime,
      row.recovery_otp_id
    ).first();

    if (!updated) {
      throw httpError("Recovery OTP is invalid or expired.", 400);
    }

    throw httpError(
      "Recovery OTP is invalid or expired.",
      updated.attempt_count >= updated.max_attempts ? 429 : 400
    );
  }

  const grantToken = randomGrantToken();
  const grantId = crypto.randomUUID();

  const grantHash = await hashValue(
    env.HMAC_SECRET,
    `registration-recovery-grant:v1:${grantToken}`
  );

  const grantExpiresAt = plusSeconds(
    currentDate,
    RECOVERY_GRANT_SECONDS
  );

  const results = await db.batch([
    // 1. Invalidate every previous active grant for this claim.
    // This includes expired grants because the unique index
    // considers them active until consumed or invalidated.
    db.prepare(
      `UPDATE registration_recovery_grants
       SET invalidated_at = ?1
       WHERE claim_id = ?2
         AND user_id = ?3
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND EXISTS (
           SELECT 1
           FROM registration_recovery_otp_requests o
           INNER JOIN registration_draft_email_claims c
             ON c.claim_id = o.claim_id
            AND c.user_id = o.user_id
            AND c.identity_id = o.identity_id
           INNER JOIN user_registration_reviews r
             ON r.user_id = c.user_id
           WHERE o.recovery_otp_id = ?4
             AND o.claim_id = ?2
             AND o.user_id = ?3
             AND o.identity_id = ?5
             AND o.consumed_at IS NULL
             AND o.invalidated_at IS NULL
             AND o.expires_at > ?1
             AND o.attempt_count < o.max_attempts
             AND c.claim_status = 'ACTIVE'
             AND c.expires_at > ?1
             AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
             AND r.draft_expired_at IS NULL
             AND r.draft_expires_at > ?1
         )`
    ).bind(
      currentTime,
      claim.claim_id,
      claim.user_id,
      row.recovery_otp_id,
      claim.identity_id
    ),

    // 2. Create the replacement grant only while the OTP
    // and registration draft remain eligible.
    db.prepare(
      `INSERT INTO registration_recovery_grants (
         grant_id,
         claim_id,
         user_id,
         token_hash,
         hash_key_version,
         expires_at,
         created_at
       )
       SELECT
         ?1, ?2, ?3, ?4, 1, ?5, ?6
       WHERE EXISTS (
         SELECT 1
         FROM registration_recovery_otp_requests o
         INNER JOIN registration_draft_email_claims c
           ON c.claim_id = o.claim_id
          AND c.user_id = o.user_id
          AND c.identity_id = o.identity_id
         INNER JOIN user_registration_reviews r
           ON r.user_id = c.user_id
         WHERE o.recovery_otp_id = ?7
           AND o.claim_id = ?2
           AND o.user_id = ?3
           AND o.identity_id = ?8
           AND o.consumed_at IS NULL
           AND o.invalidated_at IS NULL
           AND o.expires_at > ?6
           AND o.attempt_count < o.max_attempts
           AND c.claim_status = 'ACTIVE'
           AND c.expires_at > ?6
           AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
           AND r.draft_expired_at IS NULL
           AND r.draft_expires_at > ?6
       )`
    ).bind(
      grantId,
      claim.claim_id,
      claim.user_id,
      grantHash,
      grantExpiresAt,
      currentTime,
      row.recovery_otp_id,
      claim.identity_id
    ),

    // 3. Consume the OTP last, only if the new grant exists.
    db.prepare(
      `UPDATE registration_recovery_otp_requests
       SET consumed_at = ?1
       WHERE recovery_otp_id = ?2
         AND claim_id = ?3
         AND user_id = ?4
         AND identity_id = ?5
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND expires_at > ?1
         AND attempt_count < max_attempts
         AND EXISTS (
           SELECT 1
           FROM registration_recovery_grants
           WHERE grant_id = ?6
             AND claim_id = ?3
             AND user_id = ?4
             AND token_hash = ?7
             AND consumed_at IS NULL
             AND invalidated_at IS NULL
             AND expires_at > ?1
         )`
    ).bind(
      currentTime,
      row.recovery_otp_id,
      claim.claim_id,
      claim.user_id,
      claim.identity_id,
      grantId,
      grantHash
    )
  ]);

  if (
    (results?.[1]?.meta?.changes ?? 0) !== 1 ||
    (results?.[2]?.meta?.changes ?? 0) !== 1
  ) {
    throw httpError(
      "Recovery could not be completed. Please request a new recovery OTP.",
      409
    );
  }

  return {
    verified: true,
    recoveryGrant: grantToken,
    expiresAt: grantExpiresAt,
    expiresInSeconds: RECOVERY_GRANT_SECONDS
  };
}

/**
 * Consume a one-use recovery grant and resume the original draft.
 *
 * The original user ID and email identity ID are preserved.
 * The temporary email identity reservation is renewed for
 * 15 minutes. No new user or identity is created.
 */
export async function continueRegistrationRecovery({
  db,
  env,
  recoveryGrant
}) {
  requireOtpSecrets(env);

  if (
    typeof recoveryGrant !== "string" ||
    recoveryGrant.length < 32 ||
    recoveryGrant.length > 256
  ) {
    throw httpError("Recovery grant is invalid or expired.", 400);
  }

  const currentDate = new Date();
  const currentTime = currentDate.toISOString();

  const grantHash = await hashValue(
    env.HMAC_SECRET,
    `registration-recovery-grant:v1:${recoveryGrant}`
  );

  const grant = await db.prepare(
    `SELECT
       g.grant_id,
       g.claim_id,
       g.user_id,
       c.identity_id,
       c.email_hash,
       i.encrypted_value,
       i.verification_status,
       u.full_name,
       r.registration_status,
       r.draft_expires_at
     FROM registration_recovery_grants g
     INNER JOIN registration_draft_email_claims c
       ON c.claim_id = g.claim_id
      AND c.user_id = g.user_id
     INNER JOIN user_auth_identities i
       ON i.identity_id = c.identity_id
      AND i.user_id = c.user_id
     INNER JOIN users u
       ON u.user_id = c.user_id
     INNER JOIN user_registration_reviews r
       ON r.user_id = c.user_id
     WHERE g.token_hash = ?1
       AND g.consumed_at IS NULL
       AND g.invalidated_at IS NULL
       AND g.expires_at > ?2
       AND c.claim_status = 'ACTIVE'
       AND c.expires_at > ?2
       AND i.identity_type = 'EMAIL'
       AND i.identity_scope = 'GLOBAL'
       AND i.verification_status IN ('PENDING', 'EXPIRED')
       AND i.verified_at IS NULL
       AND u.account_status = 'DISABLED'
       AND u.email IS NULL
       AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
       AND r.draft_expired_at IS NULL
       AND r.draft_expires_at > ?2
     LIMIT 1`
  ).bind(
    grantHash,
    currentTime
  ).first();

  if (!grant) {
    throw httpError("Recovery grant is invalid or expired.", 400);
  }

  const lifecycle = await expireRegistrationDraftIfDue({
    db,
    userId: grant.user_id,
    now: currentTime
  });

  if (lifecycle.expired) {
    throw httpError("Recovery grant is invalid or expired.", 400);
  }

  const renewedExpiry = plusSeconds(
    currentDate,
    EMAIL_RESERVATION_SECONDS
  );

  const results = await db.batch([
    // 1. Renew the same email identity, never create a replacement.
    db.prepare(
      `UPDATE user_auth_identities
       SET
         verification_status = 'PENDING',
         expires_at = ?1,
         updated_at = ?2
       WHERE identity_id = ?3
         AND user_id = ?4
         AND identity_type = 'EMAIL'
         AND identity_scope = 'GLOBAL'
         AND identity_hash = ?5
         AND verification_status IN ('PENDING', 'EXPIRED')
         AND verified_at IS NULL
         AND EXISTS (
           SELECT 1
           FROM registration_recovery_grants g
           INNER JOIN registration_draft_email_claims c
             ON c.claim_id = g.claim_id
            AND c.user_id = g.user_id
           INNER JOIN user_registration_reviews r
             ON r.user_id = c.user_id
           WHERE g.grant_id = ?6
             AND g.token_hash = ?7
             AND g.consumed_at IS NULL
             AND g.invalidated_at IS NULL
             AND g.expires_at > ?2
             AND c.claim_status = 'ACTIVE'
             AND c.expires_at > ?2
             AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
             AND r.draft_expired_at IS NULL
             AND r.draft_expires_at > ?2
         )`
    ).bind(
      renewedExpiry,
      currentTime,
      grant.identity_id,
      grant.user_id,
      grant.email_hash,
      grant.grant_id,
      grantHash
    ),

    // 2. Consume the grant last, only after identity renewal.
    db.prepare(
      `UPDATE registration_recovery_grants
       SET consumed_at = ?1
       WHERE grant_id = ?2
         AND claim_id = ?3
         AND user_id = ?4
         AND token_hash = ?5
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND expires_at > ?1
         AND EXISTS (
           SELECT 1
           FROM user_auth_identities i
           WHERE i.identity_id = ?6
             AND i.user_id = ?4
             AND i.identity_type = 'EMAIL'
             AND i.identity_hash = ?7
             AND i.verification_status = 'PENDING'
             AND i.expires_at = ?8
         )`
    ).bind(
      currentTime,
      grant.grant_id,
      grant.claim_id,
      grant.user_id,
      grantHash,
      grant.identity_id,
      grant.email_hash,
      renewedExpiry
    )
  ]);

  if (
    (results?.[0]?.meta?.changes ?? 0) !== 1 ||
    (results?.[1]?.meta?.changes ?? 0) !== 1
  ) {
    throw httpError(
      "Registration recovery could not be completed. Please request recovery again.",
      409
    );
  }

  const originalEmail = await decryptValue(
    env.ENCRYPTION_KEY,
    grant.encrypted_value
  );

  return {
    resumed: true,
    userId: grant.user_id,
    identityId: grant.identity_id,
    registrationStatus: "AWAITING_EMAIL_VERIFICATION",
    accountStatus: "DISABLED",
    email: {
      masked: maskEmail(originalEmail),
      status: "PENDING",
      expiresAt: renewedExpiry
    },
    fullName: {
      masked: maskName(grant.full_name)
    },
    nextStep: "REQUEST_EMAIL_OTP"
  };
}
