
import { json } from "../lib/http.js";

import {
  authenticateSession
} from "../auth/sessions.js";

import {
  requireAdminRole,
  getUserCountryScope
} from "../auth/authorization.js";

import {
  decryptValue,
  hashValue
} from "../auth/crypto.js";

const MAX_BODY_BYTES = 4096;
const MAX_REASON_LENGTH = 1000;

const ALLOWED_VERIFICATION_METHODS = [
  "ORIGINAL_DOCUMENT_CHECK",
  "DIRECT_CONTACT",
  "OTHER"
];

const ALLOWED_REVIEW_DECISIONS = [
  "APPROVED",
  "REJECTED"
];

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function getBearerToken(request) {
  const authorization = request.headers.get("Authorization");

  if (typeof authorization !== "string") {
    return null;
  }

  const match = authorization.match(
    /^Bearer ([A-Za-z0-9_-]{43})$/
  );

  return match ? match[1] : null;
}

function validUserId(value) {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      .test(value);
}

function errorResponse(error) {
  const status = Number.isInteger(error?.status)
    ? error.status
    : 500;

  if (status === 500) {
    console.error("ADMIN_METHOD_B_REGISTRATION_ERROR", {
      name: error?.name ?? "Error",
      message: error?.message ?? "Unknown error"
    });
  }

  return json({
    error: status === 500
      ? "Method B Admin service unavailable."
      : error.message
  }, status);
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

  if (
    new TextEncoder().encode(raw).byteLength >
    MAX_BODY_BYTES
  ) {
    throw httpError("Request body is too large.", 413);
  }

  try {
    return JSON.parse(raw);
  } catch {
    throw httpError("Invalid JSON request body.", 400);
  }
}

function validateReason(body) {
  if (
    !body ||
    typeof body.reason !== "string" ||
    !body.reason.trim() ||
    body.reason.trim().length > MAX_REASON_LENGTH
  ) {
    throw httpError(
      `A reason is required and must not exceed ${MAX_REASON_LENGTH} characters.`,
      400
    );
  }

  return body.reason.trim();
}

async function requireMethodBAdmin(request, env) {
  const token = getBearerToken(request);

  if (!token) {
    throw httpError(
      "A valid Bearer token is required.",
      401
    );
  }

  const session = await authenticateSession({
    db: env.DB,
    env,
    token
  });

  if (!session) {
    throw httpError(
      "Invalid or expired session.",
      401
    );
  }

  const administrator = await requireAdminRole({
    db: env.DB,
    session
  });

  const scope = await getUserCountryScope({
    db: env.DB,
    session
  });

  return {
    session,
    administrator,
    scope
  };
}

async function getAccessibleRegistration({
  db,
  userId,
  scope
}) {
  const registration = await db.prepare(
    `SELECT
       u.user_id,
       u.full_name,
       u.email,
       u.account_status,
       r.registration_method,
       r.registration_country_id,
       r.registration_status,
       r.created_at,
       r.updated_at,
       r.draft_expires_at,
       r.draft_expired_at,
       c.country_name,
       c.country_code
     FROM user_registration_reviews r
     INNER JOIN users u
       ON u.user_id = r.user_id
     INNER JOIN countries c
       ON c.country_id = r.registration_country_id
     WHERE r.user_id = ?1
       AND r.registration_method = 'METHOD_B'
       AND (
         ?3 = 1
         OR EXISTS (
           SELECT 1
           FROM user_country_assignments a
           WHERE a.user_id = ?2
             AND a.country_id = r.registration_country_id
             AND a.assignment_role_code = 'ADMIN'
             AND a.assignment_status = 'ACTIVE'
         )
       )
     LIMIT 1`
  ).bind(
    userId,
    scope.userId,
    scope.isGlobal ? 1 : 0
  ).first();

  if (!registration) {
    throw httpError(
      "Method B registration not found or access is not permitted.",
      404
    );
  }

  return registration;
}

async function listRegistrations({
  db,
  url,
  scope
}) {
  const requestedStatus = (
    url.searchParams.get("status") ??
    "AWAITING_ADMIN_VERIFICATION"
  ).trim().toUpperCase();

  const allowedStatuses = [
    "AWAITING_ADMIN_VERIFICATION",
    "PENDING_REVIEW"
  ];

  if (!allowedStatuses.includes(requestedStatus)) {
    throw httpError("Invalid registration status.", 400);
  }

  const limitValue = url.searchParams.get("limit");
  const limit = limitValue === null
    ? 20
    : Number(limitValue);

  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 50
  ) {
    throw httpError("Limit must be between 1 and 50.", 400);
  }

  const result = await db.prepare(
    `SELECT
       u.user_id,
       u.full_name,
       u.account_status,
       r.registration_country_id,
       c.country_name,
       r.registration_status,
       r.created_at,
       r.updated_at,
       r.draft_expires_at
     FROM user_registration_reviews r
     INNER JOIN users u
       ON u.user_id = r.user_id
     INNER JOIN countries c
       ON c.country_id = r.registration_country_id
     WHERE r.registration_method = 'METHOD_B'
       AND r.registration_status = ?1
       AND r.draft_expired_at IS NULL
       AND (
         ?2 = 1
         OR EXISTS (
           SELECT 1
           FROM user_country_assignments a
           WHERE a.user_id = ?3
             AND a.country_id = r.registration_country_id
             AND a.assignment_role_code = 'ADMIN'
             AND a.assignment_status = 'ACTIVE'
         )
       )
     ORDER BY r.created_at ASC, u.user_id ASC
     LIMIT ?4`
  ).bind(
    requestedStatus,
    scope.isGlobal ? 1 : 0,
    scope.userId,
    limit
  ).all();

  const registrations = (result?.results ?? []).map(row => ({
    userId: row.user_id,
    fullName: row.full_name,
    accountStatus: row.account_status,
    registrationCountryId: row.registration_country_id,
    countryName: row.country_name,
    registrationStatus: row.registration_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    draftExpiresAt: row.draft_expires_at
  }));

  return json({
    ok: true,
    status: requestedStatus,
    count: registrations.length,
    registrations
  });
}

async function getRegistrationDetails({
  db,
  userId,
  scope
}) {
  const registration = await getAccessibleRegistration({
    db,
    userId,
    scope
  });

  const identityResult = await db.prepare(
    `SELECT
       detail_id,
       identity_type,
       country_code,
       identity_status,
       created_at,
       updated_at
     FROM user_registration_identity_details
     WHERE user_id = ?1
     ORDER BY identity_type, created_at`
  ).bind(userId).all();

  const identities = (identityResult?.results ?? []).map(row => ({
    detailId: row.detail_id,
    type: row.identity_type,
    issuerCountryCode: row.country_code,
    value: "Hidden for security",
    status: row.identity_status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }));

  return json({
    ok: true,
    registration: {
      userId: registration.user_id,
      fullName: registration.full_name,
      email: registration.email,
      accountStatus: registration.account_status,
      registrationMethod: registration.registration_method,
      registrationCountryId: registration.registration_country_id,
      registrationCountryName: registration.country_name,
      registrationStatus: registration.registration_status,
      createdAt: registration.created_at,
      updatedAt: registration.updated_at,
      draftExpiresAt: registration.draft_expires_at,
      draftExpiredAt: registration.draft_expired_at
    },
    identities
  });
}

async function revealNationalId({
  db,
  env,
  userId,
  scope,
  administratorId,
  reason
}) {
  const registration = await getAccessibleRegistration({
    db,
    userId,
    scope
  });

  if (
    registration.registration_status !==
      "AWAITING_ADMIN_VERIFICATION" ||
    registration.draft_expired_at !== null
  ) {
    throw httpError(
      "National ID can only be revealed while awaiting Admin verification.",
      409
    );
  }

  const identity = await db.prepare(
    `SELECT
       detail_id,
       country_code,
       encrypted_value,
       identity_status
     FROM user_registration_identity_details
     WHERE user_id = ?1
       AND identity_type = 'NATIONAL_ID'
       AND identity_status = 'UNVERIFIED'
     LIMIT 1`
  ).bind(userId).first();

  if (!identity || !identity.encrypted_value) {
    throw httpError(
      "Unverified National ID record was not found.",
      404
    );
  }

  const nationalId = await decryptValue(
    env.ENCRYPTION_KEY,
    identity.encrypted_value
  );

  const now = new Date().toISOString();

  const audit = await db.prepare(
    `INSERT INTO audit_logs (
       audit_id,
       actor_user_id,
       action,
       entity_type,
       entity_id,
       before_json,
       after_json,
       reason,
       created_at
     )
     VALUES (
       lower(hex(randomblob(16))),
       ?1,
       'METHOD_B_NATIONAL_ID_REVEALED',
       'USER_REGISTRATION_IDENTITY',
       ?2,
       NULL,
       ?3,
       ?4,
       ?5
     )`
  ).bind(
    administratorId,
    identity.detail_id,
    JSON.stringify({
      userId,
      registrationCountryId:
        registration.registration_country_id,
      issuerCountryCode: identity.country_code
    }),
    reason,
    now
  ).run();

  if ((audit?.meta?.changes ?? 0) !== 1) {
    throw new Error(
      "National ID reveal audit record could not be created."
    );
  }

  return json({
    ok: true,
    userId,
    issuerCountryCode: identity.country_code,
    nationalId,
    revealedAt: now,
    warning: "This value is confidential. Do not copy it into ordinary notes, messages or audit records."
  });
}

async function verifyNationalId({
  db,
  userId,
  scope,
  administratorId,
  reason,
  verificationMethod
}) {
  if (!ALLOWED_VERIFICATION_METHODS.includes(verificationMethod)) {
    throw httpError(
      "Invalid National ID verification method.",
      400
    );
  }

  const registration = await getAccessibleRegistration({
    db,
    userId,
    scope
  });

  if (
    registration.registration_status !==
      "AWAITING_ADMIN_VERIFICATION" ||
    registration.draft_expired_at !== null ||
    !registration.draft_expires_at ||
    registration.draft_expires_at <= new Date().toISOString()
  ) {
    throw httpError(
      "Registration is not eligible for National ID verification.",
      409
    );
  }

  let identity = await db.prepare(
    `SELECT
       identity_id,
       verification_status,
       verification_method,
       verified_by,
       verified_at,
       expires_at
     FROM user_auth_identities
     WHERE user_id = ?1
       AND identity_type = 'NATIONAL_ID'
     LIMIT 1`
  ).bind(userId).first();

  if (!identity) {
    throw httpError(
      "National ID authentication identity was not found.",
      404
    );
  }

  let verifiedAt = identity.verified_at;
  let verificationRecordedNow = false;

  const alreadyVerified =
    identity.verification_status === "VERIFIED" &&
    identity.verification_method === "ADMIN_MANUAL" &&
    identity.verified_by &&
    identity.verified_at &&
    identity.expires_at === null;

  if (!alreadyVerified) {
    if (
      !["PENDING", "EXPIRED"].includes(
        identity.verification_status
      ) ||
      identity.verified_at !== null
    ) {
      throw httpError(
        "National ID identity is not eligible for manual verification.",
        409
      );
    }

    verifiedAt = new Date().toISOString();

    const updateStatement = db.prepare(
      `UPDATE user_auth_identities
       SET
         verification_status = 'VERIFIED',
         verification_method = 'ADMIN_MANUAL',
         verified_by = ?1,
         verified_at = ?2,
         expires_at = NULL,
         updated_at = ?2
       WHERE identity_id = ?3
         AND user_id = ?4
         AND identity_type = 'NATIONAL_ID'
         AND verification_status IN ('PENDING', 'EXPIRED')
         AND verified_at IS NULL
         AND EXISTS (
           SELECT 1
           FROM user_registration_reviews r
           WHERE r.user_id = ?4
             AND r.registration_method = 'METHOD_B'
             AND r.registration_status = 'AWAITING_ADMIN_VERIFICATION'
             AND r.draft_expired_at IS NULL
             AND r.draft_expires_at > ?2
         )`
    ).bind(
      administratorId,
      verifiedAt,
      identity.identity_id,
      userId
    );

    const auditStatement = db.prepare(
      `INSERT INTO audit_logs (
         audit_id,
         actor_user_id,
         action,
         entity_type,
         entity_id,
         before_json,
         after_json,
         reason,
         created_at
       )
       SELECT
         lower(hex(randomblob(16))),
         ?1,
         CASE
           WHEN changes() = 1
             AND EXISTS (
               SELECT 1
               FROM user_auth_identities i
               WHERE i.identity_id = ?7
                 AND i.user_id = ?2
                 AND i.verification_status = 'VERIFIED'
                 AND i.verification_method = 'ADMIN_MANUAL'
                 AND i.verified_by = ?1
                 AND i.verified_at = ?6
                 AND i.expires_at IS NULL
             )
           THEN 'METHOD_B_NATIONAL_ID_VERIFIED'
           ELSE NULL
         END,
         'USER_REGISTRATION',
         ?2,
         ?3,
         ?4,
         ?5,
         ?6`
    ).bind(
      administratorId,
      userId,
      JSON.stringify({
        verificationStatus: "PENDING"
      }),
      JSON.stringify({
        verificationStatus: "VERIFIED",
        verificationMethod: "ADMIN_MANUAL",
        verificationEvidenceMethod: verificationMethod,
        verifiedBy: administratorId,
        verifiedAt
      }),
      reason,
      verifiedAt,
      identity.identity_id
    );
    
    // D1 batch is transactional. If the audit insert fails,
    // the identity update and migration 0028 sync are rolled back.
    const batchResults = await db.batch([
      updateStatement,
      auditStatement
    ]);

    const updateChanges =
      batchResults?.[0]?.meta?.changes ?? 0;

    const auditChanges =
      batchResults?.[1]?.meta?.changes ?? 0;

    if (updateChanges !== 1 || auditChanges !== 1) {
      throw httpError(
        "National ID verification and its audit record could not both be committed. Refresh and retry.",
        409
      );
    }

    verificationRecordedNow = true;
  }

  // Reload the identity so retries use the original verifier
  // and timestamp, not a newly generated timestamp.
  identity = await db.prepare(
    `SELECT
       identity_id,
       verification_status,
       verification_method,
       verified_by,
       verified_at,
       expires_at
     FROM user_auth_identities
     WHERE identity_id = ?1
       AND user_id = ?2`
  ).bind(
    identity.identity_id,
    userId
  ).first();

  if (
    !identity ||
    identity.verification_status !== "VERIFIED" ||
    identity.verification_method !== "ADMIN_MANUAL" ||
    !identity.verified_by ||
    !identity.verified_at ||
    identity.expires_at !== null
  ) {
    throw httpError(
      "Manual National ID verification is incomplete.",
      409
    );
  }

  verifiedAt = identity.verified_at;

  // The database trigger validates the verifier's role and
  // country authority, and the migration 0028 trigger synchronizes
  // the durable identity detail.
  const reviewUpdate = await db.prepare(
    `UPDATE user_registration_reviews
     SET
       registration_status = 'PENDING_REVIEW',
       updated_at = ?1
     WHERE user_id = ?2
       AND registration_method = 'METHOD_B'
       AND registration_status = 'AWAITING_ADMIN_VERIFICATION'
       AND draft_expired_at IS NULL`
  ).bind(
    new Date().toISOString(),
    userId
  ).run();

  let finalStatus = "PENDING_REVIEW";

  if ((reviewUpdate?.meta?.changes ?? 0) !== 1) {
    const current = await db.prepare(
      `SELECT registration_status
       FROM user_registration_reviews
       WHERE user_id = ?1
         AND registration_method = 'METHOD_B'
       LIMIT 1`
    ).bind(userId).first();

    if (current?.registration_status !== "PENDING_REVIEW") {
      throw httpError(
        "Identity verification is recorded, but the registration has not moved to review. Refresh and retry.",
        409
      );
    }

    finalStatus = current.registration_status;
  }

  return json({
    ok: true,
    userId,
    identityVerificationStatus: "VERIFIED",
    verificationMethod: "ADMIN_MANUAL",
    verificationRecordedNow,
    verifiedBy: identity.verified_by,
    verifiedAt,
    registrationStatus: finalStatus,
    accountStatus: "DISABLED",
    message: "National ID verified. Registration is awaiting a separate approval decision."
  });
}

async function reviewRegistration({
  db,
  userId,
  scope,
  administratorId,
  decision,
  reason
}) {
  if (!ALLOWED_REVIEW_DECISIONS.includes(decision)) {
    throw httpError(
      "Decision must be APPROVED or REJECTED.",
      400
    );
  }

  const registration = await getAccessibleRegistration({
    db,
    userId,
    scope
  });

  if (registration.registration_status !== "PENDING_REVIEW") {
    throw httpError(
      "Only registrations awaiting review can be approved or rejected.",
      409
    );
  }

  if (registration.account_status !== "DISABLED") {
    throw httpError(
      "Registration account is not in the expected disabled state.",
      409
    );
  }

  const reviewedAt = new Date().toISOString();

  const result = await db.prepare(
    `UPDATE user_registration_reviews
     SET
       registration_status = ?1,
       reviewed_by = ?2,
       reviewed_at = ?3,
       rejection_reason = ?4,
       review_reason = ?5,
       updated_at = ?3
     WHERE user_id = ?6
       AND registration_method = 'METHOD_B'
       AND registration_status = 'PENDING_REVIEW'
       AND EXISTS (
         SELECT 1
         FROM users u
         WHERE u.user_id = ?6
           AND u.account_status = 'DISABLED'
       )`
  ).bind(
    decision,
    administratorId,
    reviewedAt,
    decision === "REJECTED" ? reason : null,
    reason,
    userId
  ).run();

  if ((result?.meta?.changes ?? 0) !== 1) {
    throw httpError(
      "Registration decision was not recorded. It may already have been reviewed. Refresh and check its current status.",
      409
    );
  }

  // Migration 0033 keeps Method B accounts DISABLED after approval.
  // The migration trigger records the decision audit.
  // Do not insert a second audit here.
  const updated = await db.prepare(
    `SELECT
       r.registration_status,
       r.reviewed_by,
       r.reviewed_at,
       r.review_reason,
       u.account_status
     FROM user_registration_reviews r
     INNER JOIN users u
       ON u.user_id = r.user_id
     WHERE r.user_id = ?1
       AND r.registration_method = 'METHOD_B'
     LIMIT 1`
  ).bind(userId).first();

  if (
    !updated ||
    updated.registration_status !== decision ||
    updated.reviewed_by !== administratorId ||
    updated.account_status !== "DISABLED"
  ) {
    throw new Error(
      "Registration decision did not reach its expected final state."
    );
  }

  return json({
    ok: true,
    userId,
    registrationStatus: updated.registration_status,
    accountStatus: updated.account_status,
    reviewedBy: updated.reviewed_by,
    reviewedAt: updated.reviewed_at,
    reason: updated.review_reason,
    message: decision === "APPROVED"
      ? "Registration approved. The account remains disabled until activation is completed."
      : "Registration rejected. The account remains disabled."
  });
}

function generateMethodBActivationCode() {
  const range = 1_000_000_000_000n;
  const max = 1n << 64n;
  const limit = (max / range) * range;
  const random = new Uint32Array(2);

  let value;

  do {
    crypto.getRandomValues(random);
    value =
      (BigInt(random[0]) << 32n) |
      BigInt(random[1]);
  } while (value >= limit);

  return String(value % range).padStart(12, "0");
}

async function issueMethodBActivationCode({
  db,
  env,
  userId,
  scope,
  administratorId,
  reason
}) {
  const registration = await getAccessibleRegistration({
    db,
    userId,
    scope
  });

  if (
    registration.registration_status !== "APPROVED" ||
    registration.account_status !== "DISABLED" ||
    (registration.email && registration.email.trim())
  ) {
    throw httpError(
      "Only an approved, disabled Method B account without an email address can receive an activation code.",
      409
    );
  }

  if (!env.HMAC_SECRET) {
    throw new Error("Activation security secret is not configured.");
  }

  const code = generateMethodBActivationCode();
  const codeHash = await hashValue(
    env.HMAC_SECRET,
    `method-b-activation:v1:${code}`
  );

  const activationCodeId = crypto.randomUUID();
  const issuedAt = new Date().toISOString();
  const expiresAt = new Date(
    Date.now() + 24 * 60 * 60 * 1000
  ).toISOString();

  const invalidatePrevious = db.prepare(
    `UPDATE method_b_activation_codes
     SET invalidated_at = ?1
     WHERE user_id = ?2
       AND consumed_at IS NULL
       AND invalidated_at IS NULL`
  ).bind(issuedAt, userId);

  const insertCode = db.prepare(
    `INSERT INTO method_b_activation_codes (
       activation_code_id,
       user_id,
       code_hash,
       hash_key_version,
       issued_by,
       issue_reason,
       expires_at,
       attempt_count,
       max_attempts,
       consumed_at,
       invalidated_at,
       created_at
     )
     VALUES (
       ?1, ?2, ?3, 1, ?4, ?5, ?6, 0, 5, NULL, NULL, ?7
     )`
  ).bind(
    activationCodeId,
    userId,
    codeHash,
    administratorId,
    reason,
    expiresAt,
    issuedAt
  );

  const auditCodeIssue = db.prepare(
    `INSERT INTO audit_logs (
       audit_id,
       actor_user_id,
       action,
       entity_type,
       entity_id,
       before_json,
       after_json,
       reason,
       created_at
     )
     SELECT
       lower(hex(randomblob(16))),
       ?1,
       'METHOD_B_ACTIVATION_CODE_ISSUED',
       'USER',
       ?2,
       NULL,
       ?3,
       ?4,
       ?5
     WHERE EXISTS (
       SELECT 1
       FROM method_b_activation_codes
       WHERE activation_code_id = ?6
         AND user_id = ?2
         AND issued_by = ?1
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
     )`
  ).bind(
    administratorId,
    userId,
    JSON.stringify({
      activationCodeId,
      issuedAt,
      expiresAt,
      maxAttempts: 5,
      hashKeyVersion: 1,
      handover: "ADMIN_CONTROLLED_MANUAL_HANDOVER"
    }),
    reason,
    issuedAt,
    activationCodeId
  );

  // D1 batch is transactional: if code creation or audit fails,
  // invalidation of the previous code is rolled back too.
  const results = await db.batch([
    invalidatePrevious,
    insertCode,
    auditCodeIssue
  ]);

  if (
    (results?.[1]?.meta?.changes ?? 0) !== 1 ||
    (results?.[2]?.meta?.changes ?? 0) !== 1
  ) {
    throw httpError(
      "Activation code could not be issued and audited. Refresh and retry.",
      409
    );
  }

  return json({
    ok: true,
    userId,
    activationCodeId,
    activationCode: code,
    issuedAt,
    expiresAt,
    maxAttempts: 5,
    message: "Show this code to the user once through an approved secure handover. It will not be shown again."
  });
}

export async function handleAdminMethodBRegistrationRequest(
  request,
  env,
  url
) {
  const basePath = "/admin/method-b/registrations";

  if (
    url.pathname !== basePath &&
    !url.pathname.startsWith(`${basePath}/`)
  ) {
    return null;
  }

  try {
    if (!["GET", "POST"].includes(request.method)) {
      throw httpError("Method not allowed.", 405);
    }

    const {
      session,
      scope
    } = await requireMethodBAdmin(request, env);

    if (
      url.pathname === basePath &&
      request.method === "GET"
    ) {
      return await listRegistrations({
        db: env.DB,
        url,
        scope
      });
    }

    const detailMatch = url.pathname.match(
      /^\/admin\/method-b\/registrations\/([0-9a-f-]{36})$/i
    );

    if (
      detailMatch &&
      request.method === "GET"
    ) {
      const userId = detailMatch[1];

      if (!validUserId(userId)) {
        throw httpError("Invalid user ID.", 400);
      }

      return await getRegistrationDetails({
        db: env.DB,
        userId,
        scope
      });
    }

    const revealMatch = url.pathname.match(
      /^\/admin\/method-b\/registrations\/([0-9a-f-]{36})\/reveal-national-id$/i
    );

    if (
      revealMatch &&
      request.method === "POST"
    ) {
      const userId = revealMatch[1];

      if (!validUserId(userId)) {
        throw httpError("Invalid user ID.", 400);
      }

      const body = await readJson(request);

      return await revealNationalId({
        db: env.DB,
        env,
        userId,
        scope,
        administratorId: session.userId,
        reason: validateReason(body)
      });
    }

    const verifyMatch = url.pathname.match(
      /^\/admin\/method-b\/registrations\/([0-9a-f-]{36})\/verify-national-id$/i
    );

    if (
      verifyMatch &&
      request.method === "POST"
    ) {
      const userId = verifyMatch[1];

      if (!validUserId(userId)) {
        throw httpError("Invalid user ID.", 400);
      }

      const body = await readJson(request);

      return await verifyNationalId({
        db: env.DB,
        userId,
        scope,
        administratorId: session.userId,
        reason: validateReason(body),
        verificationMethod: body.verificationMethod
      });
    }

    const reviewMatch = url.pathname.match(
      /^\/admin\/method-b\/registrations\/([0-9a-f-]{36})\/review$/i
    );

    if (
      reviewMatch &&
      request.method === "POST"
    ) {
      const userId = reviewMatch[1];

      if (!validUserId(userId)) {
        throw httpError("Invalid user ID.", 400);
      }

      const body = await readJson(request);

      return await reviewRegistration({
        db: env.DB,
        userId,
        scope,
        administratorId: session.userId,
        decision: typeof body.decision === "string"
          ? body.decision.trim().toUpperCase()
          : "",
        reason: validateReason(body)
      });
    }

    const activationMatch = url.pathname.match(
      /^\/admin\/method-b\/registrations\/([0-9a-f-]{36})\/activation-code$/i
    );

    if (
      activationMatch &&
      request.method === "POST"
    ) {
      const userId = activationMatch[1];

      if (!validUserId(userId)) {
        throw httpError("Invalid user ID.", 400);
      }

      const body = await readJson(request);

      return await issueMethodBActivationCode({
        db: env.DB,
        env,
        userId,
        scope,
        administratorId: session.userId,
        reason: validateReason(body)
      });
    }    

    throw httpError("Method B Admin endpoint not found.", 404);
  } catch (error) {
    return errorResponse(error);
  }
}
