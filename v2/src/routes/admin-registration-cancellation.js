
import { json } from "../lib/http.js";
import { authenticateSession } from "../auth/sessions.js";
import { requireSuperAdminRole } from "../auth/authorization.js";

const MAX_REASON_LENGTH = 1000;
const MAX_BODY_BYTES = 4096;

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function getBearerToken(request) {
  const authorization = request.headers.get("Authorization");
  if (typeof authorization !== "string") return null;

  const match = authorization.match(/^Bearer ([A-Za-z0-9_-]{43})$/);
  return match ? match[1] : null;
}

function errorResponse(error) {
  const status = Number.isInteger(error?.status) ? error.status : 500;

  if (status === 500) {
    console.error("ADMIN_REGISTRATION_CANCELLATION_ERROR", {
      name: error?.name ?? "Error",
      message: error?.message ?? "Unknown error"
    });
  }

  return json({
    error: status === 500
      ? "Registration cancellation service unavailable."
      : error.message
  }, status);
}

async function requireAdminSession(request, env) {
  const token = getBearerToken(request);

  if (!token) {
    throw httpError("A valid Bearer token is required.", 401);
  }

  const session = await authenticateSession({
    db: env.DB,
    env,
    token
  });

  if (!session) {
    throw httpError("Invalid or expired session.", 401);
  }

  await requireSuperAdminRole({
    db: env.DB,
    session
  });

  return session;
}

async function readJson(request) {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength !== null) {
    const declaredLength = Number(contentLength);

    if (
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_BODY_BYTES
    ) {
      throw httpError("Request body is too large.", 413);
    }
  }

  const raw = await request.text();

  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) {
    throw httpError("Request body is too large.", 413);
  }

  if (!raw.trim()) {
    throw httpError("A JSON request body is required.", 400);
  }

  try {
    return JSON.parse(raw);
  } catch {
    throw httpError("Invalid JSON request body.", 400);
  }
}

function validUserId(value) {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

async function getCancellationEligibility(db, userId) {
  const row = await db.prepare(
    `SELECT
       u.user_id,
       u.full_name,
       u.email,
       u.account_status,
       r.registration_method,
       r.registration_status,

       (SELECT COUNT(*)
        FROM user_registration_identity_details d
        WHERE d.user_id = u.user_id
          AND d.identity_status = 'UNVERIFIED') AS unverified_detail_count,

       (SELECT COUNT(*)
        FROM user_registration_identity_details d
        WHERE d.user_id = u.user_id
          AND d.identity_status = 'VERIFIED') AS verified_detail_count,

       (SELECT COUNT(*)
        FROM user_registration_identity_details d
        WHERE d.user_id = u.user_id
          AND (
            d.identity_type <> 'NATIONAL_ID'
            OR d.identity_status <> 'UNVERIFIED'
          )) AS invalid_method_b_detail_count,

       (SELECT COUNT(*)
        FROM user_auth_identities i
        WHERE i.user_id = u.user_id
          AND i.verification_status = 'PENDING') AS pending_auth_count,

       (SELECT COUNT(*)
        FROM user_auth_identities i
        WHERE i.user_id = u.user_id
          AND i.verification_status = 'VERIFIED') AS verified_auth_count,

       (SELECT COUNT(*)
        FROM auth_otp_requests o
        WHERE o.user_id = u.user_id
          AND o.consumed_at IS NULL
          AND o.invalidated_at IS NULL) AS active_otp_count,

       (SELECT COUNT(*)
        FROM registration_recovery_otp_requests o
        WHERE o.user_id = u.user_id
          AND o.consumed_at IS NULL
          AND o.invalidated_at IS NULL) AS active_recovery_otp_count,

       (SELECT COUNT(*)
        FROM registration_recovery_grants g
        WHERE g.user_id = u.user_id
          AND g.consumed_at IS NULL
          AND g.invalidated_at IS NULL) AS active_recovery_grant_count,

       (SELECT COUNT(*)
        FROM registration_draft_email_claims c
        WHERE c.user_id = u.user_id
          AND c.claim_status = 'ACTIVE') AS active_email_claim_count,

       (SELECT COUNT(*)
        FROM user_credentials c
        WHERE c.user_id = u.user_id) AS credential_count,

       (SELECT COUNT(*)
        FROM user_credentials c
        WHERE c.user_id = u.user_id
          AND c.revoked_at IS NULL) AS active_credential_count,

       (SELECT COUNT(*)
        FROM user_sessions s
        WHERE s.user_id = u.user_id
          AND s.revoked_at IS NULL) AS active_session_count,

       (SELECT COUNT(*)
        FROM super_admin_bootstrap_state b
        WHERE b.user_id = u.user_id) AS bootstrap_owner_count,

       (SELECT COUNT(*)
        FROM user_roles ur
        INNER JOIN roles role
          ON role.role_id = ur.role_id
        WHERE ur.user_id = u.user_id
          AND role.role_code = 'SUPER_ADMIN') AS super_admin_role_count

     FROM users u
     INNER JOIN user_registration_reviews r
       ON r.user_id = u.user_id
     WHERE u.user_id = ?1
     LIMIT 1`
  ).bind(userId).first();

  if (!row) {
    throw httpError("Registration not found.", 404);
  }

  const method = row.registration_method;
  const isMethodB = method === "METHOD_B";
  const isMethodA = method === "METHOD_A" || method === "LEGACY";

  const expectedStatus = isMethodB
    ? "AWAITING_ADMIN_VERIFICATION"
    : "AWAITING_EMAIL_VERIFICATION";

  const blockers = [];

  if (!isMethodA && !isMethodB) {
    blockers.push("Registration method is not supported.");
  }

  if (row.registration_status !== expectedStatus) {
    blockers.push("Registration is not in a cancellable draft status.");
  }

  if (row.account_status !== "DISABLED") {
    blockers.push("Account must remain disabled.");
  }

  if (row.email !== null && String(row.email).trim() !== "") {
    blockers.push("Registration email must be empty.");
  }

  if (Number(row.bootstrap_owner_count) > 0) {
    blockers.push("The protected bootstrap owner cannot be cancelled.");
  }

  if (Number(row.super_admin_role_count) > 0) {
    blockers.push("A SUPER_ADMIN account cannot be cancelled.");
  }

  if (Number(row.verified_detail_count) > 0) {
    blockers.push("A verified registration identity exists.");
  }

  if (Number(row.verified_auth_count) > 0) {
    blockers.push("A verified authentication identity exists.");
  }

  if (isMethodA && Number(row.credential_count) > 0) {
    blockers.push("Method A registration must not have password credentials.");
  }

  if (
    isMethodB &&
    Number(row.active_credential_count) > 0
  ) {
    blockers.push("Method B password credentials must be revoked before cancellation.");
  }

  if (
    isMethodB &&
    Number(row.invalid_method_b_detail_count) > 0
  ) {
    blockers.push("Method B identity history contains an unsupported identity state.");
  }

  return {
    userId: row.user_id,
    fullName: row.full_name,
    registrationMethod: method,
    registrationStatus: row.registration_status,
    accountStatus: row.account_status,
    eligible: blockers.length === 0,
    blockers,
    identitiesToRevoke: isMethodA
      ? Number(row.unverified_detail_count)
      : 0,
    pendingAuthIdentitiesToRevoke: Number(row.pending_auth_count),
    activeOtpRequestsToInvalidate: Number(row.active_otp_count),
    activeRecoveryOtpsToInvalidate: Number(row.active_recovery_otp_count),
    activeRecoveryGrantsToInvalidate: Number(row.active_recovery_grant_count),
    activeEmailClaimsToRelease: isMethodA
      ? Number(row.active_email_claim_count)
      : 0,
    activePasswordCredentialsToRevoke: isMethodB
      ? Number(row.active_credential_count)
      : 0,
    activeSessionsToRevoke: Number(row.active_session_count)
  };
}

async function getEligibility({ db, userId }) {
  const cancellation = await getCancellationEligibility(db, userId);

  return json({
    ok: true,
    cancellation
  });
}

async function cancelRegistration({
  db,
  userId,
  administratorId,
  body
}) {
  const reason = typeof body?.reason === "string"
    ? body.reason.trim()
    : "";

  if (reason.length < 10 || reason.length > MAX_REASON_LENGTH) {
    throw httpError(
      `A cancellation reason of 10 to ${MAX_REASON_LENGTH} characters is required.`,
      400
    );
  }

  const eligibility = await getCancellationEligibility(db, userId);

  if (!eligibility.eligible) {
    throw httpError(
      `Registration cannot be cancelled: ${eligibility.blockers.join(" ")}`,
      409
    );
  }

  const method = eligibility.registrationMethod;
  const isMethodB = method === "METHOD_B";
  const expectedStatus = isMethodB
    ? "AWAITING_ADMIN_VERIFICATION"
    : "AWAITING_EMAIL_VERIFICATION";

  const now = new Date().toISOString();

  // D1 batch is transactional.
  // Session events are inserted before session rows are revoked.
  // Registration status is changed only after all prerequisites
  // have been resolved.

  const statements = [];

  // 1. Invalidate all outstanding authentication OTP requests.
  statements.push(
    db.prepare(
      `UPDATE auth_otp_requests
       SET invalidated_at = ?1
       WHERE user_id = ?2
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND EXISTS (
           SELECT 1
           FROM user_registration_reviews r
           WHERE r.user_id = ?2
             AND r.registration_status = ?3
         )`
    ).bind(now, userId, expectedStatus)
  );

  // 2. Invalidate outstanding registration recovery OTPs.
  statements.push(
    db.prepare(
      `UPDATE registration_recovery_otp_requests
       SET invalidated_at = ?1
       WHERE user_id = ?2
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND EXISTS (
           SELECT 1
           FROM user_registration_reviews r
           WHERE r.user_id = ?2
             AND r.registration_status = ?3
         )`
    ).bind(now, userId, expectedStatus)
  );

  // 3. Invalidate outstanding recovery grants.
  statements.push(
    db.prepare(
      `UPDATE registration_recovery_grants
       SET invalidated_at = ?1
       WHERE user_id = ?2
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND EXISTS (
           SELECT 1
           FROM user_registration_reviews r
           WHERE r.user_id = ?2
             AND r.registration_status = ?3
         )`
    ).bind(now, userId, expectedStatus)
  );

  // 4. Method A / LEGACY only:
  // release temporary email claims.
  if (!isMethodB) {
    statements.push(
      db.prepare(
        `UPDATE registration_draft_email_claims
         SET
           claim_status = 'RELEASED',
           released_at = ?1,
           release_reason = ?2,
           updated_at = ?1
         WHERE user_id = ?3
           AND claim_status = 'ACTIVE'
           AND EXISTS (
             SELECT 1
             FROM user_registration_reviews r
             WHERE r.user_id = ?3
               AND r.registration_status = ?4
           )`
      ).bind(now, reason, userId, expectedStatus)
    );

    // 5. Method A / LEGACY only:
    // revoke unverified registration identity details.
    statements.push(
      db.prepare(
        `UPDATE user_registration_identity_details
         SET
           identity_status = 'REVOKED',
           released_at = ?1,
           released_by = ?2,
           release_reason = ?3,
           updated_at = ?1
         WHERE user_id = ?4
           AND identity_status = 'UNVERIFIED'
           AND EXISTS (
             SELECT 1
             FROM user_registration_reviews r
             WHERE r.user_id = ?4
               AND r.registration_status = ?5
           )`
      ).bind(now, administratorId, reason, userId, expectedStatus)
    );
  }

  // 6. Revoke pending or expired authentication identities
  // that have never been verified.
  // Method B durable NATIONAL_ID detail is deliberately untouched.
  statements.push(
    db.prepare(
      `UPDATE user_auth_identities
       SET
         verification_status = 'REVOKED',
         revoked_at = ?1,
         revoked_by = ?2,
         updated_at = ?1
       WHERE user_id = ?3
         AND verification_status IN ('PENDING', 'EXPIRED')
         AND verified_at IS NULL
         AND EXISTS (
           SELECT 1
           FROM user_registration_reviews r
           WHERE r.user_id = ?3
             AND r.registration_status = ?4
         )`
    ).bind(now, administratorId, userId, expectedStatus)
  );

  // 7. Method B only:
  // revoke the draft password credential; never delete it.
  if (isMethodB) {
    statements.push(
      db.prepare(
        `UPDATE user_credentials
         SET
           revoked_at = ?1,
           updated_at = ?1
         WHERE user_id = ?2
           AND credential_type = 'PASSWORD'
           AND revoked_at IS NULL
           AND EXISTS (
             SELECT 1
             FROM user_registration_reviews r
             WHERE r.user_id = ?2
               AND r.registration_status = ?3
           )`
      ).bind(now, userId, expectedStatus)
    );
  }

  // 8. Record a SESSION_REVOKED event for every unrevoked session.
  // Events must be inserted before updating user_sessions because
  // auth_events has a composite foreign key to user_sessions.
  statements.push(
    db.prepare(
      `INSERT INTO auth_events (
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
           'reason', 'REGISTRATION_CANCELLED',
           'registrationMethod', ?1,
           'registrationStatus', ?2,
           'revocationReason', 'SECURITY_ACTION',
           'revokedBy', ?3
         ),
         ?4
       FROM user_sessions s
       WHERE s.user_id = ?5
         AND s.revoked_at IS NULL
         AND EXISTS (
           SELECT 1
           FROM user_registration_reviews r
           WHERE r.user_id = ?5
             AND r.registration_status = ?2
         )`
    ).bind(method, expectedStatus, administratorId, now, userId)
  );

  // 9. Revoke all unrevoked sessions.
  statements.push(
    db.prepare(
      `UPDATE user_sessions
       SET
         revoked_at = ?1,
         revocation_reason = 'SECURITY_ACTION'
       WHERE user_id = ?2
         AND revoked_at IS NULL
         AND EXISTS (
           SELECT 1
           FROM user_registration_reviews r
           WHERE r.user_id = ?2
             AND r.registration_status = ?3
         )`
    ).bind(now, userId, expectedStatus)
  );

  // 10. Complete cancellation last.
  // Migration 0027 validates method-specific prerequisites.
  // Migration 0032 blocks bootstrap/SUPER_ADMIN targets and
  // requires every session to have been revoked.
  statements.push(
    db.prepare(
      `UPDATE user_registration_reviews
       SET
         registration_status = 'CANCELLED',
         reviewed_by = ?1,
         reviewed_at = ?2,
         cancellation_reason = ?3,
         updated_at = ?2
       WHERE user_id = ?4
         AND registration_status = ?5
         AND registration_method = ?6
         AND reviewed_by IS NULL
         AND reviewed_at IS NULL
         AND EXISTS (
           SELECT 1
           FROM users u
           WHERE u.user_id = ?4
             AND u.account_status = 'DISABLED'
             AND (u.email IS NULL OR length(trim(u.email)) = 0)
         )
         AND NOT EXISTS (
           SELECT 1
           FROM auth_otp_requests o
           WHERE o.user_id = ?4
             AND o.consumed_at IS NULL
             AND o.invalidated_at IS NULL
         )
         AND NOT EXISTS (
           SELECT 1
           FROM user_auth_identities i
           WHERE i.user_id = ?4
             AND i.verification_status IN ('PENDING', 'VERIFIED')
         )
         AND NOT EXISTS (
           SELECT 1
           FROM user_sessions s
           WHERE s.user_id = ?4
             AND s.revoked_at IS NULL
         )
         AND (
           (
             ?6 IN ('METHOD_A', 'LEGACY')
             AND NOT EXISTS (
               SELECT 1
               FROM user_registration_identity_details d
               WHERE d.user_id = ?4
                 AND d.identity_status IN ('UNVERIFIED', 'VERIFIED')
             )
             AND NOT EXISTS (
               SELECT 1
               FROM user_credentials c
               WHERE c.user_id = ?4
             )
           )
           OR
           (
             ?6 = 'METHOD_B'
             AND NOT EXISTS (
               SELECT 1
               FROM user_credentials c
               WHERE c.user_id = ?4
                 AND c.revoked_at IS NULL
             )
             AND NOT EXISTS (
               SELECT 1
               FROM user_registration_identity_details d
               WHERE d.user_id = ?4
                 AND (
                   d.identity_type <> 'NATIONAL_ID'
                   OR d.identity_status <> 'UNVERIFIED'
                 )
             )
           )
         )`
    ).bind(
      administratorId,
      now,
      reason,
      userId,
      expectedStatus,
      method
    )
  );

  const results = await db.batch(statements);

  const reviewIndex = statements.length - 1;
  const reviewChanges = results?.[reviewIndex]?.meta?.changes ?? 0;

  if (reviewChanges !== 1) {
    throw httpError(
      "Registration cancellation could not be confirmed.",
      409
    );
  }

  const sessionEventIndex = reviewIndex - 2;
  const sessionRevokeIndex = reviewIndex - 1;

  const methodBCredentialIndex = isMethodB
    ? 6
    : null;

  const identityIndex = isMethodB
    ? 5
    : 5;

  return {
    userId,
    registrationMethod: method,
    registrationStatus: "CANCELLED",
    cancelledAt: now,
    otpRequestsInvalidated: results?.[0]?.meta?.changes ?? 0,
    recoveryOtpsInvalidated: results?.[1]?.meta?.changes ?? 0,
    recoveryGrantsInvalidated: results?.[2]?.meta?.changes ?? 0,
    emailClaimsReleased: isMethodB
      ? 0
      : results?.[3]?.meta?.changes ?? 0,
    identitiesRevoked: isMethodB
      ? 0
      : results?.[4]?.meta?.changes ?? 0,
    authenticationIdentitiesRevoked:
      results?.[identityIndex]?.meta?.changes ?? 0,
    passwordCredentialsRevoked: isMethodB
      ? results?.[methodBCredentialIndex]?.meta?.changes ?? 0
      : 0,
    sessionRevocationEventsRecorded:
      results?.[sessionEventIndex]?.meta?.changes ?? 0,
    sessionsRevoked:
      results?.[sessionRevokeIndex]?.meta?.changes ?? 0,
    auditRecordedByDatabaseTrigger: true
  };
}

export async function handleAdminRegistrationCancellationRequest(
  request,
  env,
  url
) {
  const eligibilityMatch = url.pathname.match(
    /^\/admin\/registrations\/([0-9a-f-]{36})\/cancellation-eligibility$/i
  );

  const cancelMatch = url.pathname.match(
    /^\/admin\/registrations\/([0-9a-f-]{36})\/cancel$/i
  );

  const isEligibilityRequest =
    Boolean(eligibilityMatch) && request.method === "GET";

  const isCancelRequest =
    Boolean(cancelMatch) && request.method === "POST";

  if (!isEligibilityRequest && !isCancelRequest) {
    return null;
  }

  try {
    const session = await requireAdminSession(request, env);
    const userId = (eligibilityMatch ?? cancelMatch)[1];

    if (!validUserId(userId)) {
      throw httpError("Invalid user ID.", 400);
    }

    if (isEligibilityRequest) {
      return await getEligibility({
        db: env.DB,
        userId
      });
    }

    const body = await readJson(request);

    const result = await cancelRegistration({
      db: env.DB,
      userId,
      administratorId: session.userId,
      body
    });

    return json({
      ok: true,
      message: "Incomplete registration cancelled. Outstanding recovery records and authentication identities were resolved, active sessions were revoked, and the registration history was retained.",
      cancellation: result
    });
  } catch (error) {
    return errorResponse(error);
  }
}
