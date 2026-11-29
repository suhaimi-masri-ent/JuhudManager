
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
       user_id,
       identity_id,
       email_hash,
       claim_status,
       claimed_at,
       expires_at,
       released_at
     FROM registration_draft_email_claims
     WHERE user_id = ?1
       AND identity_id = ?2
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
  const nowIso = new Date().toISOString();

  const existing = await db.prepare(
    `SELECT
       claim_id,
       user_id,
       identity_id,
       email_hash,
       claim_status,
       expires_at
     FROM registration_draft_email_claims
     WHERE email_hash = ?1
       AND claim_status = 'ACTIVE'
     LIMIT 1`
  ).bind(emailHash).first();

  if (existing) {
    const belongsToSameDraft =
      existing.user_id === userId &&
      existing.identity_id === identityId;

    const isActive =
      !existing.expires_at ||
      existing.expires_at > nowIso;

    if (belongsToSameDraft && isActive) {
      return existing;
    }

    if (!isActive) {
      throw httpError(
        "This email registration claim has expired. Please restart registration.",
        409
      );
    }

    throw httpError(
      "This email address is already reserved by another registration.",
      409
    );
  }

  const claimId = crypto.randomUUID();

  try {
    await db.prepare(
      `INSERT INTO registration_draft_email_claims (
         claim_id,
         user_id,
         identity_id,
         email_hash,
         claim_status,
         claimed_at,
         retention_started_at,
         expires_at,
         released_at
       )
       VALUES (?1, ?2, ?3, ?4, 'ACTIVE', ?5, ?6, ?7, NULL)`
    ).bind(
      claimId,
      userId,
      identityId,
      emailHash,
      nowIso,
      retentionStartedAt,
      draftExpiresAt
    ).run();
  } catch (error) {
    if (!isUniqueConstraintError(error)) {
      throw error;
    }
  }

  const persisted = await db.prepare(
    `SELECT
       claim_id,
       user_id,
       identity_id,
       email_hash,
       claim_status,
       expires_at
     FROM registration_draft_email_claims
     WHERE email_hash = ?1
       AND claim_status = 'ACTIVE'
     LIMIT 1`
  ).bind(emailHash).first();

  if (!persisted) {
    throw new Error(
      "Unable to establish the registration email claim."
    );
  }

  const belongsToSameDraft =
    persisted.user_id === userId &&
    persisted.identity_id === identityId;

  const isActive =
    !persisted.expires_at ||
    persisted.expires_at > new Date().toISOString();

  if (!belongsToSameDraft || !isActive) {
    throw httpError(
      "This email address is already reserved by another registration.",
      409
    );
  }

  return persisted;
}
