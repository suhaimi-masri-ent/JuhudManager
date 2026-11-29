
import {
  constantTimeEqual,
  hashOtp,
  hashValue
} from "../crypto.js";

import {
  plusSeconds,
  requireOtpSecrets
} from "../otp-common.js";

import {
  expireRegistrationDraftIfDue
} from "../registration-lifecycle.js";

import {
  calculateEmailHashes,
  findEligibleRecoveryClaim,
  httpError,
  normalizeEmail,
  randomGrantToken,
  RECOVERY_GRANT_SECONDS
} from "./shared.js";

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
