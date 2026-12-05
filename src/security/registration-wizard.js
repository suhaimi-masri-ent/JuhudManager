import { AppError } from "../core/errors.js";
import { validateSession } from "./login-session-service.js";
import {
  canAccessCountry,
  getActiveAdminRoles
} from "./admin-authorization.js";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function validateDb(db) {
  if (!db || typeof db.prepare !== "function") {
    throw new TypeError("A Cloudflare D1 database binding is required.");
  }
}

function validateSecret(value, label = "Journey access HMAC secret") {
  if (
    typeof value !== "string" ||
    new TextEncoder().encode(value).byteLength < 32
  ) {
    throw new AppError(
      "JOURNEY_ACCESS_CONFIGURATION_INVALID",
      `Konfigurasi ${label} tidak tersedia.`,
      503
    );
  }
}

function iso(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("Invalid timestamp.");
  }

  return date.toISOString();
}

function bearer(request) {
  const header = request?.headers?.get("Authorization") || "";
  const match = /^Bearer ([A-Za-z0-9_-]{40,})$/.exec(header);

  return match?.[1] || null;
}

async function digest(secret, token) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(
      `JUHUDMANAGER:REGISTRATION_JOURNEY_ACCESS:${token}`
    )
  );

  return Array.from(new Uint8Array(signature))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function loadCase(db, caseId) {
  const row = await db.prepare(`
    SELECT
      c.case_id,
      c.individual_id,
      c.registration_status,
      c.submitted_at,
      c.reviewed_at,
      c.completed_at,
      p.registration_method,
      p.issuing_country_code,
      p.workflow_stage,
      p.expires_at AS registration_expires_at
    FROM registration_cases c
    JOIN registration_case_profiles p
      ON p.case_id = c.case_id
    WHERE c.case_id = ?
    LIMIT 1
  `).bind(caseId).first();

  if (!row) {
    throw new AppError(
      "REGISTRATION_CASE_NOT_FOUND",
      "Pendaftaran tidak ditemui.",
      404
    );
  }

  return row;
}

async function authorizeJourneyToken({
  db,
  caseId,
  token,
  secret,
  now
}) {
  if (!token || !TOKEN_PATTERN.test(token)) {
    throw new AppError(
      "JOURNEY_ACCESS_REQUIRED",
      "Akses Applicant yang sah diperlukan.",
      401
    );
  }

  const tokenDigest = await digest(secret, token);

  const access = await db.prepare(`
    SELECT t.access_token_id
    FROM registration_journey_access_tokens t
    JOIN registration_cases c
      ON c.case_id = t.case_id
    JOIN registration_case_profiles p
      ON p.case_id = c.case_id
    WHERE t.case_id = ?
      AND t.token_digest = ?
      AND t.revoked_at IS NULL
      AND t.expires_at > ?
      AND p.registration_method = 'METHOD_A'
      AND EXISTS (
        SELECT 1
        FROM case_identity_claims l
        JOIN identity_claims ic
          ON ic.claim_id = l.claim_id
         AND ic.individual_id = l.individual_id
        WHERE l.case_id = c.case_id
          AND l.individual_id = c.individual_id
          AND l.link_purpose = 'PRIMARY_IDENTITY'
          AND l.link_status = 'ACTIVE'
          AND ic.identity_type = 'LOGIN_EMAIL'
          AND ic.issuer_scope = 'GLOBAL'
          AND ic.claim_status = 'VERIFIED'
          AND EXISTS (
            SELECT 1
            FROM identity_verifications v
            WHERE v.claim_id = ic.claim_id
              AND v.verification_method = 'EMAIL_OTP'
              AND v.verification_status = 'SUCCESS'
          )
      )
    LIMIT 1
  `).bind(caseId, tokenDigest, now).first();

  if (!access) {
    throw new AppError(
      "JOURNEY_ACCESS_NOT_VALID",
      "Pautan akses perjalanan tidak sah atau telah tamat tempoh.",
      401
    );
  }

  return {
    actorType: "APPLICANT",
    actorId: null
  };
}

async function authorizeLinkedApplicant({
  db,
  caseId,
  userId
}) {
  const link = await db.prepare(`
    SELECT cal.case_account_link_id
    FROM case_account_links cal
    JOIN registration_cases c
      ON c.case_id = cal.case_id
     AND c.individual_id = cal.individual_id
    JOIN individual_account_links ial
      ON ial.link_id = cal.individual_account_link_id
     AND ial.individual_id = cal.individual_id
     AND ial.user_id = cal.user_id
    JOIN individuals i
      ON i.individual_id = cal.individual_id
    JOIN user_accounts u
      ON u.user_id = cal.user_id
    WHERE cal.case_id = ?
      AND cal.user_id = ?
      AND cal.link_status = 'ACTIVE'
      AND ial.link_status = 'ACTIVE'
      AND i.individual_status = 'ACTIVE'
      AND u.account_status IN ('ACTIVE', 'LIMITED')
    LIMIT 1
  `).bind(caseId, userId).first();

  if (!link) {
    throw new AppError(
      "REGISTRATION_CASE_ACCESS_DENIED",
      "Akaun ini tidak mempunyai akses kepada pendaftaran tersebut.",
      403
    );
  }

  return {
    actorType: "APPLICANT",
    actorId: userId
  };
}

async function authorizeAdmin({
  db,
  userId,
  caseRow
}) {
  const roles = await getActiveAdminRoles(db, userId);

  const isSuperAdmin = roles.some(role =>
    role.role_code === "SUPER_ADMIN" &&
    role.scope_type === "GLOBAL" &&
    role.country_code === null
  );

  if (caseRow.registration_method === "METHOD_A") {
    if (!isSuperAdmin) {
      return null;
    }
  } else if (
    !canAccessCountry(roles, caseRow.issuing_country_code)
  ) {
    return null;
  }

  return {
    actorType: isSuperAdmin ? "SUPER_ADMIN" : "ADMIN",
    actorId: userId
  };
}

async function loadJourneyFacts(db, caseId) {
  const [
    identity,
    review,
    assistance,
    appeal,
    account
  ] = await Promise.all([
    db.prepare(`
      SELECT EXISTS (
        SELECT 1
        FROM registration_cases c
        JOIN registration_case_profiles p
          ON p.case_id = c.case_id
        JOIN case_identity_claims l
          ON l.case_id = c.case_id
         AND l.individual_id = c.individual_id
        JOIN identity_claims ic
          ON ic.claim_id = l.claim_id
         AND ic.individual_id = l.individual_id
        WHERE c.case_id = ?
          AND l.link_purpose = 'PRIMARY_IDENTITY'
          AND l.link_status = 'ACTIVE'
          AND ic.claim_status = 'VERIFIED'
          AND (
            (
              p.registration_method = 'METHOD_A'
              AND ic.identity_type = 'LOGIN_EMAIL'
              AND ic.issuer_scope = 'GLOBAL'
              AND EXISTS (
                SELECT 1
                FROM identity_verifications v
                WHERE v.claim_id = ic.claim_id
                  AND v.verification_method = 'EMAIL_OTP'
                  AND v.verification_status = 'SUCCESS'
              )
            )
            OR
            (
              p.registration_method = 'METHOD_B'
              AND ic.identity_type IN ('NATIONAL_ID', 'PASSPORT')
              AND ic.issuer_scope = p.issuing_country_code
              AND EXISTS (
                SELECT 1
                FROM identity_verifications v
                WHERE v.claim_id = ic.claim_id
                  AND v.verification_method =
                    'METHOD_B_ADMIN_DOCUMENT_REVIEW'
                  AND v.verification_status = 'SUCCESS'
              )
            )
          )
      ) AS verified
    `).bind(caseId).first(),

    db.prepare(`
      SELECT review_outcome, reason, reviewed_by, created_at
      FROM case_reviews
      WHERE case_id = ?
      ORDER BY created_at DESC
      LIMIT 1
    `).bind(caseId).first(),

    db.prepare(`
      SELECT
        assistance_id,
        assistance_status,
        due_at,
        waiting_since,
        closed_at,
        closure_reason
      FROM assistance_cases
      WHERE case_id = ?
      ORDER BY created_at DESC
      LIMIT 1
    `).bind(caseId).first(),

    db.prepare(`
      SELECT
        appeal_id,
        appeal_status,
        submitted_at,
        reviewed_at,
        decision_reason
      FROM registration_appeals
      WHERE case_id = ?
      ORDER BY created_at DESC
      LIMIT 1
    `).bind(caseId).first(),

    db.prepare(`
      SELECT
        l.user_id,
        u.account_status,
        l.link_status
      FROM case_account_links l
      JOIN user_accounts u
        ON u.user_id = l.user_id
      WHERE l.case_id = ?
        AND l.link_status = 'ACTIVE'
      ORDER BY l.linked_at DESC
      LIMIT 1
    `).bind(caseId).first()
  ]);

  return {
    identityVerified: Boolean(identity?.verified),
    review: review || null,
    assistance: assistance || null,
    appeal: appeal || null,
    account: account || null
  };
}

function applicantNextAction(row, facts) {
  if (
    facts.account?.link_status === "ACTIVE" &&
    ["ACTIVE", "LIMITED"].includes(facts.account.account_status)
  ) {
    return "SIGN_IN";
  }

  if (
    facts.appeal &&
    ["SUBMITTED", "UNDER_REVIEW"].includes(facts.appeal.appeal_status)
  ) {
    return "WAIT_FOR_APPEAL_DECISION";
  }

  if (facts.assistance?.assistance_status === "WAITING_FOR_APPLICANT") {
    return "PROVIDE_REQUESTED_INFORMATION";
  }

  if (facts.assistance?.assistance_status === "OPEN") {
    return "WAIT_FOR_ASSISTANCE";
  }

  if (row.registration_status === "REJECTED") {
    return "APPEAL_OR_START_NEW_REGISTRATION";
  }

  if (row.registration_status === "APPROVED") {
    return "SELF_SERVICE_ACCOUNT_ACTIVATION";
  }

  if (row.registration_status === "EMAIL_VERIFICATION_PENDING") {
    return "VERIFY_EMAIL";
  }

  if (row.workflow_stage === "AWAITING_ADMIN_VERIFICATION") {
    return "WAIT_FOR_IDENTITY_VERIFICATION";
  }

  if (
    ["SUBMITTED", "UNDER_REVIEW", "PENDING_INFORMATION"].includes(
      row.registration_status
    )
  ) {
    return "WAIT_FOR_ADMIN_REVIEW";
  }

  if (row.registration_status === "DRAFT") {
    return "COMPLETE_REGISTRATION";
  }

  if (row.registration_status === "COMPLETED") {
    return "SIGN_IN";
  }

  return "CHECK_REGISTRATION_STATUS";
}

function adminNextAction(row, facts) {
  if (
    facts.appeal &&
    ["SUBMITTED", "UNDER_REVIEW"].includes(facts.appeal.appeal_status)
  ) {
    return "REVIEW_APPEAL";
  }

  if (facts.assistance?.assistance_status === "WAITING_FOR_APPLICANT") {
    return "WAIT_FOR_APPLICANT";
  }

  if (row.workflow_stage === "AWAITING_ADMIN_VERIFICATION") {
    return "VERIFY_APPLICANT_IDENTITY";
  }

  if (
    ["SUBMITTED", "UNDER_REVIEW", "PENDING_INFORMATION"].includes(
      row.registration_status
    )
  ) {
    return "REVIEW_REGISTRATION";
  }

  if (row.registration_status === "APPROVED") {
    return "WAIT_FOR_ACCOUNT_ACTIVATION";
  }

  return "MONITOR_REGISTRATION";
}

export async function getRegistrationWizard({
  db,
  request,
  caseId,
  journeyAccessHmacSecret,
  sessionTokenHmacSecret,
  now = new Date()
}) {
  validateDb(db);
  validateSecret(sessionTokenHmacSecret, "session token HMAC secret");

  const id = typeof caseId === "string" ? caseId.trim() : "";

  if (!id) {
    throw new AppError(
      "CASE_ID_REQUIRED",
      "Registration Case ID diperlukan.",
      400
    );
  }

  const currentTime = iso(now);
  const token = bearer(request);

  const row = await loadCase(db, id);

  const session = await validateSession({
    db,
    request,
    sessionTokenHmacSecret,
    now: new Date(currentTime)
  });

  let actor = null;

  if (session.success && session.userId) {
    actor = await authorizeAdmin({
      db,
      userId: session.userId,
      caseRow: row
    });

    if (!actor) {
      actor = await authorizeLinkedApplicant({
        db,
        caseId: id,
        userId: session.userId
      });
    }
  } else {
    validateSecret(journeyAccessHmacSecret);

    actor = await authorizeJourneyToken({
      db,
      caseId: id,
      token,
      secret: journeyAccessHmacSecret,
      now: currentTime
    });
  }

  const facts = await loadJourneyFacts(db, id);

  const nextAction = actor.actorType === "APPLICANT"
    ? applicantNextAction(row, facts)
    : adminNextAction(row, facts);

  return {
    success: true,
    caseId: row.case_id,
    viewer: actor.actorType,
    registration: {
      method: row.registration_method,
      countryCode: row.issuing_country_code,
      status: row.registration_status,
      workflowStage: row.workflow_stage,
      submittedAt: row.submitted_at,
      reviewedAt: row.reviewed_at,
      completedAt: row.completed_at,
      expiresAt: row.registration_expires_at
    },
    progress: {
      registrationSubmitted: Boolean(row.submitted_at),
      identityVerified: facts.identityVerified,
      adminDecisionRecorded: Boolean(facts.review),
      accountActivated: Boolean(
        facts.account?.link_status === "ACTIVE" &&
        ["ACTIVE", "LIMITED"].includes(facts.account.account_status)
      )
    },
    assistance: facts.assistance ? {
      status: facts.assistance.assistance_status,
      dueAt: facts.assistance.due_at,
      waitingSince: facts.assistance.waiting_since,
      closedAt: facts.assistance.closed_at,
      closureReason: facts.assistance.closure_reason
    } : null,
    appeal: facts.appeal ? {
      status: facts.appeal.appeal_status,
      submittedAt: facts.appeal.submitted_at,
      reviewedAt: facts.appeal.reviewed_at,
      decisionReason: facts.appeal.decision_reason
    } : null,
    nextAction
  };
}
