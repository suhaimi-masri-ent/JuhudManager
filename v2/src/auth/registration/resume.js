
import {
  addDays,
  addSeconds,
  calculateRegistrationHashes,
  draftResponse,
  getRetentionDays,
  httpError,
  requireRegistrationSecrets,
  validateRegistrationInput
} from "./shared/shared.js";

import {
  expireRegistrationDraftIfDue
} from "../registration-lifecycle.js";

import {
  ensureEmailClaim,
  findClaim
} from "./email-claims.js";

const RESERVATION_MINUTES = 15;

export async function resumeRegistrationDraft({
  db,
  env,
  fullName,
  countryCode,
  nationalId,
  email,
  whatsapp
}) {
  validateRegistrationInput({
    fullName,
    countryCode,
    nationalId,
    email,
    whatsapp
  });

  requireRegistrationSecrets(env);

  const hashes = await calculateRegistrationHashes({
    env,
    fullName,
    countryCode,
    nationalId,
    email,
    whatsapp
  });

  const now = new Date();
  const nowIso = now.toISOString();

  const draft = await db.prepare(
    `SELECT
       u.user_id,
       u.full_name,
       u.account_status,
       r.draft_expires_at,
       r.draft_expired_at,
       e.identity_id,
       e.verification_status AS email_status,
       e.expires_at AS email_expires_at,
       n.detail_id AS national_id_detail_id,
       w.detail_id AS whatsapp_detail_id
     FROM users u
     INNER JOIN user_registration_reviews r
       ON r.user_id = u.user_id
     INNER JOIN user_auth_identities e
       ON e.user_id = u.user_id
      AND e.identity_type = 'EMAIL'
      AND e.identity_scope = 'GLOBAL'
      AND e.identity_hash = ?4
     INNER JOIN user_registration_identity_details n
       ON n.user_id = u.user_id
      AND n.identity_type = 'NATIONAL_ID'
      AND n.identity_scope = ?2
      AND n.identity_hash = ?3
      AND n.identity_status = 'UNVERIFIED'
     INNER JOIN user_registration_identity_details w
       ON w.user_id = u.user_id
      AND w.identity_type = 'WHATSAPP'
      AND w.identity_scope = 'GLOBAL'
      AND w.identity_hash = ?5
      AND w.identity_status = 'UNVERIFIED'
     WHERE LOWER(TRIM(u.full_name)) = LOWER(TRIM(?1))
       AND u.account_status = 'DISABLED'
       AND u.email IS NULL
       AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
       AND r.draft_expired_at IS NULL
       AND (
         r.draft_expires_at IS NULL
         OR r.draft_expires_at > ?6
       )
       AND e.verification_status IN ('PENDING', 'EXPIRED')
       AND e.verified_at IS NULL
     LIMIT 1`
  ).bind(
    hashes.normalizedName,
    hashes.normalizedCountry,
    hashes.nationalIdHash,
    hashes.emailHash,
    hashes.whatsappHash,
    nowIso
  ).first();

  if (!draft?.user_id) {
    throw httpError(
      "Unable to resume this registration. Please check the details or contact Admin.",
      404
    );
  }

  const expiryResult = await expireRegistrationDraftIfDue({
    db,
    userId: draft.user_id,
    now: nowIso
  });

  if (expiryResult.expired) {
    throw httpError(
      "This registration draft has expired. Please contact Admin for assistance.",
      409
    );
  }

  const claim = await findClaim(
    db,
    draft.user_id,
    draft.identity_id
  );

  if (claim && claim.claim_status !== "ACTIVE") {
    throw httpError(
      "The registration email claim is no longer active.",
      409
    );
  }

  await db.prepare(
    `UPDATE user_auth_identities
     SET
       verification_status = 'EXPIRED',
       updated_at = ?1
     WHERE identity_id = ?2
       AND user_id = ?3
       AND identity_type = 'EMAIL'
       AND verification_status = 'PENDING'
       AND expires_at <= ?1
       AND EXISTS (
         SELECT 1
         FROM user_registration_reviews r
         WHERE r.user_id = ?3
           AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
           AND r.draft_expired_at IS NULL
           AND (
             r.draft_expires_at IS NULL
             OR r.draft_expires_at > ?1
           )
       )`
  ).bind(
    nowIso,
    draft.identity_id,
    draft.user_id
  ).run();

  const current = await db.prepare(
    `SELECT
       e.identity_id,
       e.verification_status,
       e.expires_at,
       r.draft_expires_at,
       r.draft_expired_at
     FROM user_auth_identities e
     INNER JOIN user_registration_reviews r
       ON r.user_id = e.user_id
     INNER JOIN users u
       ON u.user_id = e.user_id
     WHERE e.identity_id = ?1
       AND e.user_id = ?2
       AND e.identity_type = 'EMAIL'
       AND e.identity_scope = 'GLOBAL'
       AND e.identity_hash = ?3
       AND e.verification_status IN ('PENDING', 'EXPIRED')
       AND e.verified_at IS NULL
       AND u.account_status = 'DISABLED'
       AND u.email IS NULL
       AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
       AND r.draft_expired_at IS NULL
       AND (
         r.draft_expires_at IS NULL
         OR r.draft_expires_at > ?4
       )
     LIMIT 1`
  ).bind(
    draft.identity_id,
    draft.user_id,
    hashes.emailHash,
    nowIso
  ).first();

  if (!current) {
    throw httpError(
      "Unable to resume this registration. Please check the details or contact Admin.",
      404
    );
  }

  const retentionExpiry = current.draft_expires_at ??
    addDays(
      now,
      await getRetentionDays(db)
    );

  if (
    current.verification_status === "PENDING" &&
    current.expires_at &&
    current.expires_at > nowIso
  ) {
    if (!claim) {
      await ensureEmailClaim({
        db,
        userId: draft.user_id,
        identityId: draft.identity_id,
        emailHash: hashes.emailHash,
        retentionStartedAt: nowIso,
        draftExpiresAt: retentionExpiry
      });
    }

    return draftResponse({
      userId: draft.user_id,
      identityId: current.identity_id,
      emailStatus: "PENDING",
      emailExpiresAt: current.expires_at,
      nationalIdDetailId: draft.national_id_detail_id,
      whatsappDetailId: draft.whatsapp_detail_id,
      resumed: true
    });
  }

  const renewedExpiry = addSeconds(
    now,
    RESERVATION_MINUTES * 60
  );

  let renewed = null;

  try {
    renewed = await db.prepare(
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
         AND verification_status = 'EXPIRED'
         AND verified_at IS NULL
         AND EXISTS (
           SELECT 1
           FROM user_registration_reviews r
           WHERE r.user_id = ?4
             AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
             AND r.draft_expired_at IS NULL
             AND (
               r.draft_expires_at IS NULL
               OR r.draft_expires_at > ?2
             )
         )
       RETURNING identity_id, expires_at`
    ).bind(
      renewedExpiry,
      nowIso,
      current.identity_id,
      draft.user_id,
      hashes.emailHash
    ).first();
  } catch (error) {
    const message = String(error?.message ?? "");

    const isUniqueConstraintError =
      message.includes("UNIQUE constraint failed") ||
      message.includes("constraint failed") ||
      message.includes("SQLITE_CONSTRAINT");

    if (!isUniqueConstraintError) {
      throw error;
    }
  }

  if (!renewed) {
    renewed = await db.prepare(
      `SELECT identity_id, expires_at
       FROM user_auth_identities
       WHERE identity_id = ?1
         AND user_id = ?2
         AND identity_type = 'EMAIL'
         AND identity_scope = 'GLOBAL'
         AND identity_hash = ?3
         AND verification_status = 'PENDING'
         AND verified_at IS NULL
         AND expires_at > ?4
       LIMIT 1`
    ).bind(
      current.identity_id,
      draft.user_id,
      hashes.emailHash,
      nowIso
    ).first();
  }

  if (!renewed) {
    throw httpError(
      "Unable to renew the original email reservation.",
      409
    );
  }

  if (!claim) {
    await ensureEmailClaim({
      db,
      userId: draft.user_id,
      identityId: draft.identity_id,
      emailHash: hashes.emailHash,
      retentionStartedAt: nowIso,
      draftExpiresAt: retentionExpiry
    });
  }

  return draftResponse({
    userId: draft.user_id,
    identityId: renewed.identity_id,
    emailStatus: "PENDING",
    emailExpiresAt: renewed.expires_at,
    nationalIdDetailId: draft.national_id_detail_id,
    whatsappDetailId: draft.whatsapp_detail_id,
    resumed: true
  });
}
