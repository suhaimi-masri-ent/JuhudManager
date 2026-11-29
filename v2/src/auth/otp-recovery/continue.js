
import {
  plusSeconds
} from "../otp-common.js";

import {
  decryptValue,
  hashValue,
  httpError,
  requireOtpSecrets,
  EMAIL_RESERVATION_SECONDS,
  maskEmail,
  maskName
} from "./shared.js";

import {
  expireRegistrationDraftIfDue
} from "../registration-lifecycle.js";

function maskNationalId(value) {
  const normalized = String(value ?? "").replace(/\s/g, "");

  if (!normalized) return "Not available";

  return (
    "*".repeat(Math.max(0, normalized.length - 4)) +
    normalized.slice(-4)
  );
}

function maskWhatsApp(value) {
  const normalized = String(value ?? "").replace(/\s/g, "");

  if (normalized.length <= 4) return "****";

  return (
    normalized.slice(0, 3) +
    "*".repeat(Math.min(normalized.length - 5, 8)) +
    normalized.slice(-2)
  );
}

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
       r.draft_expires_at,
       n.encrypted_value AS national_id_encrypted,
       w.encrypted_value AS whatsapp_encrypted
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
     INNER JOIN user_registration_identity_details n
       ON n.user_id = c.user_id
      AND n.identity_type = 'NATIONAL_ID'
      AND n.identity_status = 'UNVERIFIED'
     INNER JOIN user_registration_identity_details w
       ON w.user_id = c.user_id
      AND w.identity_type = 'WHATSAPP'
      AND w.identity_status = 'UNVERIFIED'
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

  const [
    originalEmail,
    originalNationalId,
    originalWhatsApp
  ] = await Promise.all([
    decryptValue(
      env.ENCRYPTION_KEY,
      grant.encrypted_value
    ),
    decryptValue(
      env.ENCRYPTION_KEY,
      grant.national_id_encrypted
    ),
    decryptValue(
      env.ENCRYPTION_KEY,
      grant.whatsapp_encrypted
    )
  ]);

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
    nationalId: {
      masked: maskNationalId(originalNationalId)
    },
    whatsapp: {
      masked: maskWhatsApp(originalWhatsApp)
    },
    nextStep: "REQUEST_EMAIL_OTP"
  };
}
