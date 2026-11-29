
import {
  httpError,
  isUniqueConstraintError
} from "./shared.js";

export async function findClaim(
  db,
  userId,
  identityId
) {
  return db.prepare(
    `SELECT
       claim_id,
       claim_status,
       expires_at
     FROM registration_draft_email_claims
     WHERE user_id = ?1
       AND identity_id = ?2
     ORDER BY created_at DESC
     LIMIT 1`
  ).bind(userId, identityId).first();
}

export async function ensureEmailClaim({
  db,
  userId,
  identityId,
  emailHash,
  retentionStartedAt,
  draftExpiresAt
}) {
  const existing = await findClaim(
    db,
    userId,
    identityId
  );

  if (existing) {
    if (
      existing.claim_status !== "ACTIVE" ||
      existing.expires_at <= retentionStartedAt
    ) {
      throw httpError(
        "The registration email claim is no longer active.",
        409
      );
    }

    return existing.claim_id;
  }

  const claimId = crypto.randomUUID();

  try {
    await db.prepare(
      `INSERT INTO registration_draft_email_claims (
         claim_id,
         user_id,
         identity_id,
         email_hash,
         hash_key_version,
         claim_status,
         retention_started_at,
         expires_at
       )
       SELECT
         ?1,
         ?2,
         ?3,
         ?4,
         1,
         'ACTIVE',
         ?5,
         ?6
       WHERE EXISTS (
         SELECT 1
         FROM user_auth_identities
         WHERE identity_id = ?3
           AND user_id = ?2
           AND identity_type = 'EMAIL'
           AND identity_scope = 'GLOBAL'
           AND identity_hash = ?4
           AND verified_at IS NULL
       )`
    ).bind(
      claimId,
      userId,
      identityId,
      emailHash,
      retentionStartedAt,
      draftExpiresAt
    ).run();
  } catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }
  }

  // Baca semula untuk mengesan claim yang dimasukkan
  // oleh permintaan serentak.
  const persisted = await findClaim(
    db,
    userId,
    identityId
  );

  if (
    !persisted ||
    persisted.claim_status !== "ACTIVE" ||
    persisted.expires_at <= new Date().toISOString()
  ) {
    throw httpError(
      "Unable to reserve the registration email.",
      409
    );
  }

  return persisted.claim_id;
}
