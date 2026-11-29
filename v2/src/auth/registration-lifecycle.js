
const DEFAULT_BATCH_SIZE = 500;

function currentIso(value) {
  return value ? new Date(value).toISOString() : new Date().toISOString();
}

/**
 * Expire one registration draft when its fixed retention deadline
 * has passed. Legacy drafts with a NULL deadline are grandfathered.
 *
 * OTPs and the pending email reservation are invalidated before
 * the review row is marked expired. No user or durable identity
 * record is deleted or released.
 */
export async function expireRegistrationDraftIfDue({
  db,
  userId,
  now
}) {
  if (!db || !userId) {
    throw new Error("Database and user ID are required.");
  }

  const timestamp = currentIso(now);

  const results = await db.batch([
    db.prepare(
      `UPDATE auth_otp_requests
       SET invalidated_at = ?1
       WHERE user_id = ?2
         AND otp_purpose = 'REGISTER'
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND EXISTS (
           SELECT 1
           FROM user_registration_reviews r
           WHERE r.user_id = ?2
             AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
             AND r.draft_expired_at IS NULL
             AND r.draft_expires_at IS NOT NULL
             AND r.draft_expires_at <= ?1
         )`
    ).bind(timestamp, userId),

    db.prepare(
      `UPDATE user_auth_identities
       SET
         verification_status = 'EXPIRED',
         updated_at = ?1
       WHERE user_id = ?2
         AND identity_type = 'EMAIL'
         AND identity_scope = 'GLOBAL'
         AND verification_status = 'PENDING'
         AND EXISTS (
           SELECT 1
           FROM user_registration_reviews r
           WHERE r.user_id = ?2
             AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
             AND r.draft_expired_at IS NULL
             AND r.draft_expires_at IS NOT NULL
             AND r.draft_expires_at <= ?1
         )`
    ).bind(timestamp, userId),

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
    ).bind(timestamp, userId)
  ]);

  const expired = (results?.[2]?.meta?.changes ?? 0) === 1;

  return {
    expired,
    userId,
    expiredAt: expired ? timestamp : null
  };
}

/**
 * Scheduled cleanup for all due registration drafts.
 *
 * The same candidate predicate is used by all three statements.
 * The review row is marked last so the preceding statements see
 * the same candidate set inside the D1 batch transaction.
 */
export async function cleanupExpiredRegistrationDrafts({
  db,
  batchSize = DEFAULT_BATCH_SIZE,
  now
}) {
  if (!db) {
    throw new Error("Database is required.");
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

  const results = await db.batch([
    db.prepare(
      `UPDATE auth_otp_requests
       SET invalidated_at = ?1
       WHERE otp_purpose = 'REGISTER'
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND user_id IN (${candidates})`
    ).bind(timestamp, limit),

    db.prepare(
      `UPDATE user_auth_identities
       SET
         verification_status = 'EXPIRED',
         updated_at = ?1
       WHERE identity_type = 'EMAIL'
         AND identity_scope = 'GLOBAL'
         AND verification_status = 'PENDING'
         AND user_id IN (${candidates})`
    ).bind(timestamp, limit),

    db.prepare(
      `UPDATE user_registration_reviews
       SET
         draft_expired_at = ?1,
         updated_at = ?1
       WHERE user_id IN (${candidates})
         AND registration_status = 'AWAITING_EMAIL_VERIFICATION'
         AND draft_expired_at IS NULL`
    ).bind(timestamp, limit)
  ]);

  return {
    expiredDrafts: results?.[2]?.meta?.changes ?? 0,
    invalidatedOtps: results?.[0]?.meta?.changes ?? 0,
    expiredEmailReservations: results?.[1]?.meta?.changes ?? 0,
    batchSize: limit,
    processedAt: timestamp
  };
}
