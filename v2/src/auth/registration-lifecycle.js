
const DEFAULT_BATCH_SIZE = 500;

function currentIso(value) {
  return value
    ? new Date(value).toISOString()
    : new Date().toISOString();
}

function dueDraftExistsSql(method) {
  const methodCondition = method === "METHOD_B"
    ? "r.registration_method = 'METHOD_B' AND r.registration_status = 'AWAITING_ADMIN_VERIFICATION'"
    : "r.registration_method IN ('METHOD_A','LEGACY') AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'";

  return `
    SELECT 1
    FROM user_registration_reviews r
    WHERE r.user_id = ?2
      AND ${methodCondition}
      AND r.draft_expired_at IS NULL
      AND r.draft_expires_at IS NOT NULL
      AND r.draft_expires_at <= ?1
  `;
}

function dueDraftCandidatesSql() {
  return `
    SELECT user_id
    FROM user_registration_reviews
    WHERE (
      (
        registration_method IN ('METHOD_A','LEGACY')
        AND registration_status = 'AWAITING_EMAIL_VERIFICATION'
      )
      OR
      (
        registration_method = 'METHOD_B'
        AND registration_status = 'AWAITING_ADMIN_VERIFICATION'
      )
    )
      AND draft_expired_at IS NULL
      AND draft_expires_at IS NOT NULL
      AND draft_expires_at <= ?1
    ORDER BY draft_expires_at ASC
    LIMIT ?2
  `;
}

function dueSessionEventSql(inline) {
  if (inline) {
    return `
      INSERT INTO auth_events (
        event_id,
        user_id,
        session_id,
        event_type,
        event_status,
        event_details,
        created_at
      )
      SELECT
        lower(hex(randomblob(16))),
        s.user_id,
        s.session_id,
        'SESSION_REVOKED',
        'SUCCESS',
        json_object(
          'reason', 'REGISTRATION_DRAFT_EXPIRED',
          'registrationMethod', r.registration_method,
          'registrationStatus', r.registration_status,
          'revocationReason', 'SECURITY_ACTION'
        ),
        ?1
      FROM user_sessions s
      INNER JOIN user_registration_reviews r
        ON r.user_id = s.user_id
      WHERE s.user_id = ?2
        AND s.revoked_at IS NULL
        AND (
          (
            r.registration_method IN ('METHOD_A','LEGACY')
            AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
          )
          OR
          (
            r.registration_method = 'METHOD_B'
            AND r.registration_status = 'AWAITING_ADMIN_VERIFICATION'
          )
        )
        AND r.draft_expired_at IS NULL
        AND r.draft_expires_at IS NOT NULL
        AND r.draft_expires_at <= ?1
    `;
  }

  return `
    INSERT INTO auth_events (
      event_id,
      user_id,
      session_id,
      event_type,
      event_status,
      event_details,
      created_at
    )
    SELECT
      lower(hex(randomblob(16))),
      s.user_id,
      s.session_id,
      'SESSION_REVOKED',
      'SUCCESS',
      json_object(
        'reason', 'REGISTRATION_DRAFT_EXPIRED',
        'registrationMethod', r.registration_method,
        'registrationStatus', r.registration_status,
        'revocationReason', 'SECURITY_ACTION'
      ),
      ?1
    FROM user_sessions s
    INNER JOIN user_registration_reviews r
      ON r.user_id = s.user_id
    WHERE s.revoked_at IS NULL
      AND s.user_id IN (
        SELECT user_id
        FROM user_registration_reviews
        WHERE (
          (
            registration_method IN ('METHOD_A','LEGACY')
            AND registration_status = 'AWAITING_EMAIL_VERIFICATION'
          )
          OR
          (
            registration_method = 'METHOD_B'
            AND registration_status = 'AWAITING_ADMIN_VERIFICATION'
          )
        )
          AND draft_expired_at IS NULL
          AND draft_expires_at IS NOT NULL
          AND draft_expires_at <= ?1
        ORDER BY draft_expires_at ASC
        LIMIT ?2
      )
      AND r.draft_expired_at IS NULL
      AND r.draft_expires_at IS NOT NULL
      AND r.draft_expires_at <= ?1
  `;
}

function dueSessionRevokeSql(inline) {
  if (inline) {
    return `
      UPDATE user_sessions
      SET
        revoked_at = ?1,
        revocation_reason = 'SECURITY_ACTION'
      WHERE user_id = ?2
        AND revoked_at IS NULL
        AND EXISTS (
          SELECT 1
          FROM user_registration_reviews r
          WHERE r.user_id = user_sessions.user_id
            AND (
              (
                r.registration_method IN ('METHOD_A','LEGACY')
                AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
              )
              OR
              (
                r.registration_method = 'METHOD_B'
                AND r.registration_status = 'AWAITING_ADMIN_VERIFICATION'
              )
            )
            AND r.draft_expired_at IS NULL
            AND r.draft_expires_at IS NOT NULL
            AND r.draft_expires_at <= ?1
        )
    `;
  }

  return `
    UPDATE user_sessions
    SET
      revoked_at = ?1,
      revocation_reason = 'SECURITY_ACTION'
    WHERE revoked_at IS NULL
      AND user_id IN (
        SELECT user_id
        FROM user_registration_reviews
        WHERE (
          (
            registration_method IN ('METHOD_A','LEGACY')
            AND registration_status = 'AWAITING_EMAIL_VERIFICATION'
          )
          OR
          (
            registration_method = 'METHOD_B'
            AND registration_status = 'AWAITING_ADMIN_VERIFICATION'
          )
        )
          AND draft_expired_at IS NULL
          AND draft_expires_at IS NOT NULL
          AND draft_expires_at <= ?1
        ORDER BY draft_expires_at ASC
        LIMIT ?2
      )
  `;
}

async function runExpiryBatch({
  db,
  timestamp,
  candidateUsers,
  userId = null
}) {
  const methodADue = userId
    ? dueDraftExistsSql("METHOD_A")
    : null;

  const methodBDue = userId
    ? dueDraftExistsSql("METHOD_B")
    : null;

  const statements = [];

  // 1. Invalidate registration OTPs for Method A / LEGACY.
  {
    const sql = userId
      ? `UPDATE auth_otp_requests
         SET invalidated_at = ?1
         WHERE user_id = ?2
           AND otp_purpose = 'REGISTER'
           AND consumed_at IS NULL
           AND invalidated_at IS NULL
           AND EXISTS (${methodADue})`
      : `UPDATE auth_otp_requests
         SET invalidated_at = ?1
         WHERE otp_purpose = 'REGISTER'
           AND consumed_at IS NULL
           AND invalidated_at IS NULL
           AND user_id IN (
             SELECT user_id
             FROM user_registration_reviews
             WHERE registration_method IN ('METHOD_A','LEGACY')
               AND registration_status = 'AWAITING_EMAIL_VERIFICATION'
               AND draft_expired_at IS NULL
               AND draft_expires_at IS NOT NULL
               AND draft_expires_at <= ?1
             ORDER BY draft_expires_at ASC
             LIMIT ?2
           )`;

    statements.push(
      userId
        ? db.prepare(sql).bind(timestamp, userId)
        : db.prepare(sql).bind(timestamp, candidateUsers.limit)
    );
  }

  // 2. Invalidate recovery OTPs.
  {
    const sql = userId
      ? `UPDATE registration_recovery_otp_requests
         SET invalidated_at = ?1
         WHERE user_id = ?2
           AND consumed_at IS NULL
           AND invalidated_at IS NULL
           AND EXISTS (${methodADue})`
      : `UPDATE registration_recovery_otp_requests
         SET invalidated_at = ?1
         WHERE consumed_at IS NULL
           AND invalidated_at IS NULL
           AND user_id IN (
             SELECT user_id
             FROM user_registration_reviews
             WHERE registration_method IN ('METHOD_A','LEGACY')
               AND registration_status = 'AWAITING_EMAIL_VERIFICATION'
               AND draft_expired_at IS NULL
               AND draft_expires_at IS NOT NULL
               AND draft_expires_at <= ?1
             ORDER BY draft_expires_at ASC
             LIMIT ?2
           )`;

    statements.push(
      userId
        ? db.prepare(sql).bind(timestamp, userId)
        : db.prepare(sql).bind(timestamp, candidateUsers.limit)
    );
  }

  // 3. Invalidate recovery grants.
  {
    const sql = userId
      ? `UPDATE registration_recovery_grants
         SET invalidated_at = ?1
         WHERE user_id = ?2
           AND consumed_at IS NULL
           AND invalidated_at IS NULL
           AND EXISTS (${methodADue})`
      : `UPDATE registration_recovery_grants
         SET invalidated_at = ?1
         WHERE consumed_at IS NULL
           AND invalidated_at IS NULL
           AND user_id IN (
             SELECT user_id
             FROM user_registration_reviews
             WHERE registration_method IN ('METHOD_A','LEGACY')
               AND registration_status = 'AWAITING_EMAIL_VERIFICATION'
               AND draft_expired_at IS NULL
               AND draft_expires_at IS NOT NULL
               AND draft_expires_at <= ?1
             ORDER BY draft_expires_at ASC
             LIMIT ?2
           )`;

    statements.push(
      userId
        ? db.prepare(sql).bind(timestamp, userId)
        : db.prepare(sql).bind(timestamp, candidateUsers.limit)
    );
  }

  // 4. Expire pending Method A email identities.
  {
    const sql = userId
      ? `UPDATE user_auth_identities
         SET verification_status = 'EXPIRED',
             updated_at = ?1
         WHERE user_id = ?2
           AND identity_type = 'EMAIL'
           AND identity_scope = 'GLOBAL'
           AND verification_status = 'PENDING'
           AND EXISTS (${methodADue})`
      : `UPDATE user_auth_identities
         SET verification_status = 'EXPIRED',
             updated_at = ?1
         WHERE identity_type = 'EMAIL'
           AND identity_scope = 'GLOBAL'
           AND verification_status = 'PENDING'
           AND user_id IN (
             SELECT user_id
             FROM user_registration_reviews
             WHERE registration_method IN ('METHOD_A','LEGACY')
               AND registration_status = 'AWAITING_EMAIL_VERIFICATION'
               AND draft_expired_at IS NULL
               AND draft_expires_at IS NOT NULL
               AND draft_expires_at <= ?1
             ORDER BY draft_expires_at ASC
             LIMIT ?2
           )`;

    statements.push(
      userId
        ? db.prepare(sql).bind(timestamp, userId)
        : db.prepare(sql).bind(timestamp, candidateUsers.limit)
    );
  }

  // 5. Expire Method A email claims.
  {
    const sql = userId
      ? `UPDATE registration_draft_email_claims
         SET claim_status = 'EXPIRED',
             released_at = ?1,
             release_reason = NULL,
             updated_at = ?1
         WHERE user_id = ?2
           AND claim_status = 'ACTIVE'
           AND expires_at <= ?1
           AND EXISTS (${methodADue})`
      : `UPDATE registration_draft_email_claims
         SET claim_status = 'EXPIRED',
             released_at = ?1,
             release_reason = NULL,
             updated_at = ?1
         WHERE claim_status = 'ACTIVE'
           AND expires_at <= ?1
           AND user_id IN (
             SELECT user_id
             FROM user_registration_reviews
             WHERE registration_method IN ('METHOD_A','LEGACY')
               AND registration_status = 'AWAITING_EMAIL_VERIFICATION'
               AND draft_expired_at IS NULL
               AND draft_expires_at IS NOT NULL
               AND draft_expires_at <= ?1
             ORDER BY draft_expires_at ASC
             LIMIT ?2
           )`;

    statements.push(
      userId
        ? db.prepare(sql).bind(timestamp, userId)
        : db.prepare(sql).bind(timestamp, candidateUsers.limit)
    );
  }

  // 6. Expire pending Method B National ID authentication identity.
  // The durable identity detail remains UNVERIFIED and is never released.
  {
    const sql = userId
      ? `UPDATE user_auth_identities
         SET verification_status = 'EXPIRED',
             updated_at = ?1
         WHERE user_id = ?2
           AND identity_type = 'NATIONAL_ID'
           AND verification_status = 'PENDING'
           AND verified_at IS NULL
           AND EXISTS (${methodBDue})`
      : `UPDATE user_auth_identities
         SET verification_status = 'EXPIRED',
             updated_at = ?1
         WHERE identity_type = 'NATIONAL_ID'
           AND verification_status = 'PENDING'
           AND verified_at IS NULL
           AND user_id IN (
             SELECT user_id
             FROM user_registration_reviews
             WHERE registration_method = 'METHOD_B'
               AND registration_status = 'AWAITING_ADMIN_VERIFICATION'
               AND draft_expired_at IS NULL
               AND draft_expires_at IS NOT NULL
               AND draft_expires_at <= ?1
             ORDER BY draft_expires_at ASC
             LIMIT ?2
           )`;

    statements.push(
      userId
        ? db.prepare(sql).bind(timestamp, userId)
        : db.prepare(sql).bind(timestamp, candidateUsers.limit)
    );
  }

  // 7. Revoke active Method B draft password credentials.
  {
    const sql = userId
      ? `UPDATE user_credentials
         SET revoked_at = ?1,
             updated_at = ?1
         WHERE user_id = ?2
           AND credential_type = 'PASSWORD'
           AND revoked_at IS NULL
           AND EXISTS (${methodBDue})`
      : `UPDATE user_credentials
         SET revoked_at = ?1,
             updated_at = ?1
         WHERE credential_type = 'PASSWORD'
           AND revoked_at IS NULL
           AND user_id IN (
             SELECT user_id
             FROM user_registration_reviews
             WHERE registration_method = 'METHOD_B'
               AND registration_status = 'AWAITING_ADMIN_VERIFICATION'
               AND draft_expired_at IS NULL
               AND draft_expires_at IS NOT NULL
               AND draft_expires_at <= ?1
             ORDER BY draft_expires_at ASC
             LIMIT ?2
           )`;

    statements.push(
      userId
        ? db.prepare(sql).bind(timestamp, userId)
        : db.prepare(sql).bind(timestamp, candidateUsers.limit)
    );
  }

  // 8. Record SESSION_REVOKED events before changing session rows.
  statements.push(
    userId
      ? db.prepare(dueSessionEventSql(true)).bind(timestamp, userId)
      : db.prepare(dueSessionEventSql(false)).bind(
          timestamp,
          candidateUsers.limit
        )
  );

  // 9. Revoke all active sessions belonging to due drafts.
  statements.push(
    userId
      ? db.prepare(dueSessionRevokeSql(true)).bind(timestamp, userId)
      : db.prepare(dueSessionRevokeSql(false)).bind(
          timestamp,
          candidateUsers.limit
        )
  );

  // 10. Mark both types of due drafts expired last.
  {
    const sql = userId
      ? `UPDATE user_registration_reviews
         SET draft_expired_at = ?1,
             updated_at = ?1
         WHERE user_id = ?2
           AND (
             (
               registration_method IN ('METHOD_A','LEGACY')
               AND registration_status = 'AWAITING_EMAIL_VERIFICATION'
             )
             OR
             (
               registration_method = 'METHOD_B'
               AND registration_status = 'AWAITING_ADMIN_VERIFICATION'
             )
           )
           AND draft_expired_at IS NULL
           AND draft_expires_at IS NOT NULL
           AND draft_expires_at <= ?1`
      : `UPDATE user_registration_reviews
         SET draft_expired_at = ?1,
             updated_at = ?1
         WHERE user_id IN (
           SELECT user_id
           FROM user_registration_reviews
           WHERE (
             (
               registration_method IN ('METHOD_A','LEGACY')
               AND registration_status = 'AWAITING_EMAIL_VERIFICATION'
             )
             OR
             (
               registration_method = 'METHOD_B'
               AND registration_status = 'AWAITING_ADMIN_VERIFICATION'
             )
           )
             AND draft_expired_at IS NULL
             AND draft_expires_at IS NOT NULL
             AND draft_expires_at <= ?1
           ORDER BY draft_expires_at ASC
           LIMIT ?2
         )
         AND draft_expired_at IS NULL`;

    statements.push(
      userId
        ? db.prepare(sql).bind(timestamp, userId)
        : db.prepare(sql).bind(timestamp, candidateUsers.limit)
    );
  }

  const results = await db.batch(statements);

  return {
    invalidatedRegistrationOtps: results?.[0]?.meta?.changes ?? 0,
    invalidatedRecoveryOtps: results?.[1]?.meta?.changes ?? 0,
    invalidatedRecoveryGrants: results?.[2]?.meta?.changes ?? 0,
    expiredEmailIdentities: results?.[3]?.meta?.changes ?? 0,
    expiredEmailClaims: results?.[4]?.meta?.changes ?? 0,
    expiredNationalIdIdentities: results?.[5]?.meta?.changes ?? 0,
    revokedPasswordCredentials: results?.[6]?.meta?.changes ?? 0,
    recordedSessionRevocationEvents: results?.[7]?.meta?.changes ?? 0,
    revokedSessions: results?.[8]?.meta?.changes ?? 0,
    expiredDrafts: results?.[9]?.meta?.changes ?? 0
  };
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

  const result = await runExpiryBatch({
    db,
    timestamp,
    userId: normalizedUserId
  });

  return {
    expired: result.expiredDrafts === 1,
    userId: normalizedUserId,
    expiredAt: result.expiredDrafts === 1 ? timestamp : null,
    ...result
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

  const result = await runExpiryBatch({
    db,
    timestamp,
    candidateUsers: {
      sql: dueDraftCandidatesSql(),
      limit
    }
  });

  const idempotencyResult = await db.prepare(
    `DELETE FROM registration_start_idempotency
     WHERE expires_at <= ?1`
  ).bind(timestamp).run();

  return {
    ...result,
    deletedIdempotencyRecords:
      idempotencyResult?.meta?.changes ?? 0,
    batchSize: limit,
    processedAt: timestamp
  };
}
