
const DEFAULT_BATCH_SIZE = 500;

function currentIso(value) {
  return value
    ? new Date(value).toISOString()
    : new Date().toISOString();
}

function dueDraftExistsSql() {
  return `
    SELECT 1
    FROM user_registration_reviews r
    WHERE r.user_id = ?2
      AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
      AND r.draft_expired_at IS NULL
      AND r.draft_expires_at IS NOT NULL
      AND r.draft_expires_at <= ?1
  `;
}

export async function expireRegistrationDraftIfDue({
  db,
  userId,
  now
}) {
  if (!db || typeof db.prepare !== "function") {
    throw new Error("A valid database binding is required.");
  }

  if (typeof userId !== "string" || !userId.trim()) {
    throw new Error("A valid user ID is required.");
  }

  const normalizedUserId = userId.trim();
  const timestamp = currentIso(now);
  const dueDraft = dueDraftExistsSql();

  const results = await db.batch([
    // 1. Registration OTPs.
    db.prepare(
      `UPDATE auth_otp_requests
       SET invalidated_at = ?1
       WHERE user_id = ?2
         AND otp_purpose = 'REGISTER'
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND EXISTS (${dueDraft})`
    ).bind(timestamp, normalizedUserId),

    // 2. Recovery OTPs.
    db.prepare(
      `UPDATE registration_recovery_otp_requests
       SET invalidated_at = ?1
       WHERE user_id = ?2
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND EXISTS (${dueDraft})`
    ).bind(timestamp, normalizedUserId),

    // 3. Recovery grants.
    db.prepare(
      `UPDATE registration_recovery_grants
       SET invalidated_at = ?1
       WHERE user_id = ?2
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND EXISTS (${dueDraft})`
    ).bind(timestamp, normalizedUserId),

    // 4. Temporary pending email identity.
    db.prepare(
      `UPDATE user_auth_identities
       SET
         verification_status = 'EXPIRED',
         updated_at = ?1
       WHERE user_id = ?2
         AND identity_type = 'EMAIL'
         AND identity_scope = 'GLOBAL'
         AND verification_status = 'PENDING'
         AND EXISTS (${dueDraft})`
    ).bind(timestamp, normalizedUserId),

    // 5. Registration email claim.
    db.prepare(
      `UPDATE registration_draft_email_claims
       SET
         claim_status = 'EXPIRED',
         released_at = ?1,
         release_reason = NULL,
         updated_at = ?1
       WHERE user_id = ?2
         AND claim_status = 'ACTIVE'
         AND expires_at <= ?1
         AND EXISTS (${dueDraft})`
    ).bind(timestamp, normalizedUserId),

    // 6. Mark the draft expired last.
    db.prepare(
      `UPDATE user_registration_reviews
       SET
         draft_expired_at = ?1,
         updated_at = ?1
       WHERE user_id = ?2
         AND registration_status = 'AWAITING_EMAIL_VERIFICATION'
         AND draft_expired_at IS NULL
         AND draft_expires_at IS NOT NULL
         AND draft_expires_at <= ?1`
    ).bind(timestamp, normalizedUserId)
  ]);

  const expired = (results?.[5]?.meta?.changes ?? 0) === 1;

  return {
    expired,
    userId: normalizedUserId,
    expiredAt: expired ? timestamp : null,
    invalidatedRegistrationOtps:
      results?.[0]?.meta?.changes ?? 0,
    invalidatedRecoveryOtps:
      results?.[1]?.meta?.changes ?? 0,
    invalidatedRecoveryGrants:
      results?.[2]?.meta?.changes ?? 0,
    expiredEmailIdentities:
      results?.[3]?.meta?.changes ?? 0,
    expiredEmailClaims:
      results?.[4]?.meta?.changes ?? 0
  };
}

export async function cleanupExpiredRegistrationDrafts({
  db,
  batchSize = DEFAULT_BATCH_SIZE,
  now
}) {
  if (!db || typeof db.prepare !== "function") {
    throw new Error("A valid database binding is required.");
  }

  const limit = Number.isInteger(batchSize) && batchSize > 0
    ? Math.min(batchSize, 5000)
    : DEFAULT_BATCH_SIZE;

  const timestamp = currentIso(now);

  const candidates = `
    SELECT user_id
    FROM user_registration_reviews
    WHERE registration_status = 'AWAITING_EMAIL_VERIFICATION'
      AND draft_expired_at IS NULL
      AND draft_expires_at IS NOT NULL
      AND draft_expires_at <= ?1
    ORDER BY draft_expires_at ASC
    LIMIT ?2
  `;

  const candidateUsers = `(${candidates})`;

  const results = await db.batch([
    // 1. Registration OTPs.
    db.prepare(
      `UPDATE auth_otp_requests
       SET invalidated_at = ?1
       WHERE otp_purpose = 'REGISTER'
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND user_id IN ${candidateUsers}`
    ).bind(timestamp, limit),

    // 2. Recovery OTPs.
    db.prepare(
      `UPDATE registration_recovery_otp_requests
       SET invalidated_at = ?1
       WHERE consumed_at IS NULL
         AND invalidated_at IS NULL
         AND user_id IN ${candidateUsers}`
    ).bind(timestamp, limit),

    // 3. Recovery grants.
    db.prepare(
      `UPDATE registration_recovery_grants
       SET invalidated_at = ?1
       WHERE consumed_at IS NULL
         AND invalidated_at IS NULL
         AND user_id IN ${candidateUsers}`
    ).bind(timestamp, limit),

    // 4. Pending email identities.
    db.prepare(
      `UPDATE user_auth_identities
       SET
         verification_status = 'EXPIRED',
         updated_at = ?1
       WHERE identity_type = 'EMAIL'
         AND identity_scope = 'GLOBAL'
         AND verification_status = 'PENDING'
         AND user_id IN ${candidateUsers}`
    ).bind(timestamp, limit),

    // 5. Registration email claims.
    db.prepare(
      `UPDATE registration_draft_email_claims
       SET
         claim_status = 'EXPIRED',
         released_at = ?1,
         release_reason = NULL,
         updated_at = ?1
       WHERE claim_status = 'ACTIVE'
         AND expires_at <= ?1
         AND user_id IN ${candidateUsers}`
    ).bind(timestamp, limit),

    // 6. Expire the review rows last.
    db.prepare(
      `UPDATE user_registration_reviews
       SET
         draft_expired_at = ?1,
         updated_at = ?1
       WHERE user_id IN ${candidateUsers}
         AND registration_status = 'AWAITING_EMAIL_VERIFICATION'
         AND draft_expired_at IS NULL`
    ).bind(timestamp, limit),

    // 7. Idempotency records have a separate 24-hour retention.
    db.prepare(
      `DELETE FROM registration_start_idempotency
       WHERE expires_at <= ?1`
    ).bind(timestamp)
  ]);

  return {
    expiredDrafts: results?.[5]?.meta?.changes ?? 0,
    invalidatedRegistrationOtps:
      results?.[0]?.meta?.changes ?? 0,
    invalidatedRecoveryOtps:
      results?.[1]?.meta?.changes ?? 0,
    invalidatedRecoveryGrants:
      results?.[2]?.meta?.changes ?? 0,
    expiredEmailIdentities:
      results?.[3]?.meta?.changes ?? 0,
    expiredEmailClaims:
      results?.[4]?.meta?.changes ?? 0,
    deletedIdempotencyRecords:
      results?.[6]?.meta?.changes ?? 0,
    batchSize: limit,
    processedAt: timestamp
  };
}
