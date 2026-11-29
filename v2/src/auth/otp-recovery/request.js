
import {
  generateOtp,
  hashOtp
} from "../crypto.js";

import {
  nowIso,
  plusSeconds
} from "../otp-common.js";

import {
  expireRegistrationDraftIfDue
} from "../registration-lifecycle.js";

import {
  calculateEmailHashes,
  decryptValue,
  findEligibleRecoveryClaim,
  GENERIC_REQUEST_RESPONSE,
  httpError,
  normalizeEmail,
  OTP_LIFETIME_SECONDS,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_SECONDS,
  RATE_MAX_REQUESTS,
  RATE_WINDOW_SECONDS,
  requireRecoveryEnvironment
} from "./shared.js";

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
