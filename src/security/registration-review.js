import { AppError } from "../core/errors.js";
import { validateSession } from "./login-session-service.js";
import {
  getActiveAdminRoles,
  requireCountryAdmin,
  requireSuperAdmin
} from "./admin-authorization.js";

function validateDb(db) {
  if (
    !db ||
    typeof db.prepare !== "function" ||
    typeof db.batch !== "function"
  ) {
    throw new TypeError("A Cloudflare D1 database binding is required.");
  }
}

function requiredText(value, code, message) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new AppError(code, message, 400);
  }

  return value.trim();
}

function timestamp(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("Invalid timestamp.");
  }

  return date.toISOString();
}

export function normalizeReviewDecision(value) {
  const decision = requiredText(
    value,
    "REVIEW_DECISION_REQUIRED",
    "Keputusan pendaftaran diperlukan."
  ).toUpperCase();

  if (!["APPROVED", "REJECTED"].includes(decision)) {
    throw new AppError(
      "INVALID_REVIEW_DECISION",
      "Keputusan mesti APPROVED atau REJECTED.",
      400
    );
  }

  return decision;
}

export function normalizeReviewReason(value, decision) {
  if (decision === "APPROVED") {
    if (value === undefined || value === null || value === "") {
      return null;
    }
  }

  const reason = requiredText(
    value,
    "REVIEW_REASON_REQUIRED",
    "Alasan penolakan wajib diisi."
  );

  if (reason.length > 1000) {
    throw new AppError(
      "REVIEW_REASON_TOO_LONG",
      "Alasan tidak boleh melebihi 1000 aksara.",
      400
    );
  }

  return reason;
}

function isSuperAdmin(roles) {
  return roles.some(role =>
    role.role_code === "SUPER_ADMIN" &&
    role.scope_type === "GLOBAL" &&
    role.country_code === null
  );
}

async function authorizeReviewer({
  db,
  userId,
  registrationMethod,
  countryCode
}) {
  if (registrationMethod === "METHOD_A") {
    await requireSuperAdmin(db, userId);
    return "SUPER_ADMIN";
  }

  if (
    registrationMethod !== "METHOD_B" ||
    typeof countryCode !== "string" ||
    !/^[A-Z]{2}$/.test(countryCode)
  ) {
    throw new AppError(
      "REGISTRATION_SCOPE_INVALID",
      "Bidang kuasa pendaftaran tidak dapat ditentukan.",
      409
    );
  }

  const roles = await requireCountryAdmin(db, userId, countryCode);

  return isSuperAdmin(roles) ? "SUPER_ADMIN" : "ADMIN";
}

export async function reviewRegistration({
  db,
  request,
  sessionTokenHmacSecret,
  caseId,
  decision,
  reason,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);

  if (
    typeof sessionTokenHmacSecret !== "string" ||
    new TextEncoder().encode(sessionTokenHmacSecret).byteLength < 32
  ) {
    throw new AppError(
      "SESSION_CONFIGURATION_INVALID",
      "Konfigurasi sesi tidak tersedia.",
      503
    );
  }

  const id = requiredText(
    caseId,
    "CASE_ID_REQUIRED",
    "Registration Case ID diperlukan."
  );

  const normalizedDecision = normalizeReviewDecision(decision);
  const normalizedReason = normalizeReviewReason(
    reason,
    normalizedDecision
  );

  const session = await validateSession({
    db,
    request,
    sessionTokenHmacSecret,
    now
  });

  if (!session.success || !session.userId) {
    throw new AppError(
      "AUTHENTICATION_REQUIRED",
      "Sesi log masuk yang sah diperlukan.",
      401
    );
  }

  const registration = await db.prepare(`
    SELECT
      c.case_id,
      c.individual_id,
      c.registration_status,
      p.registration_method,
      p.issuing_country_code,
      p.workflow_stage
    FROM registration_cases c
    LEFT JOIN registration_case_profiles p
      ON p.case_id = c.case_id
    WHERE c.case_id = ?
    LIMIT 1
  `).bind(id).first();

  if (!registration) {
    throw new AppError(
      "REGISTRATION_CASE_NOT_FOUND",
      "Pendaftaran tidak ditemui.",
      404
    );
  }

  if (!registration.registration_method) {
    throw new AppError(
      "REGISTRATION_PROFILE_NOT_FOUND",
      "Profil pendaftaran tidak ditemui.",
      409
    );
  }

  const actorType = await authorizeReviewer({
    db,
    userId: session.userId,
    registrationMethod: registration.registration_method,
    countryCode: registration.issuing_country_code
  });

  if (
    registration.workflow_stage !== "PENDING_REVIEW" ||
    !["SUBMITTED", "UNDER_REVIEW"].includes(
      registration.registration_status
    )
  ) {
    throw new AppError(
      "REGISTRATION_NOT_AWAITING_REVIEW",
      "Pendaftaran tidak berada dalam peringkat menunggu keputusan Admin.",
      409
    );
  }

  const nextStatus = normalizedDecision;
  const nextStage = normalizedDecision;
  const occurredAt = timestamp(now);

  const reviewId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const auditEventId = crypto.randomUUID();
  const notificationId = crypto.randomUUID();

  const notificationType =
    normalizedDecision === "APPROVED"
      ? "REGISTRATION_APPROVED"
      : "REGISTRATION_REJECTED";

  const permittedNextActions =
    normalizedDecision === "REJECTED"
      ? ["APPEAL", "START_NEW_REGISTRATION"]
      : ["SELF_SERVICE_ACCOUNT_ACTIVATION"];

  const eventData = JSON.stringify({
    decision: normalizedDecision,
    registrationMethod: registration.registration_method,
    issuingCountryCode: registration.issuing_country_code,
    reviewId
  });

  const notificationPayload = JSON.stringify({
    caseId: id,
    decision: normalizedDecision,
    reason: normalizedReason,
    permittedNextActions
  });

  // Every write is conditional on the same pending-review state.
  // D1 batch ensures the decision, history, audit and notification
  // outbox are committed together or rolled back together.
  await db.batch([
    db.prepare(`
      INSERT INTO case_reviews (
        review_id,
        case_id,
        review_round,
        review_outcome,
        reason,
        reviewed_by,
        created_at
      )
      SELECT
        ?,
        c.case_id,
        COALESCE((
          SELECT MAX(previous.review_round)
          FROM case_reviews previous
          WHERE previous.case_id = c.case_id
        ), 0) + 1,
        ?,
        ?,
        ?,
        ?
      FROM registration_cases c
      JOIN registration_case_profiles p
        ON p.case_id = c.case_id
      WHERE c.case_id = ?
        AND c.registration_status IN ('SUBMITTED', 'UNDER_REVIEW')
        AND p.workflow_stage = 'PENDING_REVIEW'
        AND p.registration_method = ?
        AND p.issuing_country_code IS ?
    `).bind(
      reviewId,
      normalizedDecision,
      normalizedReason,
      session.userId,
      occurredAt,
      id,
      registration.registration_method,
      registration.issuing_country_code
    ),

    db.prepare(`
      INSERT INTO case_events (
        event_id,
        case_id,
        event_type,
        from_status,
        to_status,
        actor_type,
        actor_id,
        reason,
        event_data_json,
        request_id,
        created_at
      )
      SELECT
        ?,
        ?,
        ?,
        ?,
        ?,
        ?,
        ?,
        ?,
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM case_reviews
        WHERE review_id = ?
      )
    `).bind(
      eventId,
      id,
      `REGISTRATION_${normalizedDecision}`,
      registration.registration_status,
      nextStatus,
      actorType,
      session.userId,
      normalizedReason,
      eventData,
      requestId,
      occurredAt,
      reviewId
    ),

    db.prepare(`
      INSERT INTO audit_events (
        audit_event_id,
        event_category,
        action,
        outcome,
        actor_type,
        actor_id,
        entity_type,
        entity_id,
        request_id,
        reason,
        event_data_json,
        occurred_at
      )
      SELECT
        ?,
        'REGISTRATION',
        ?,
        'SUCCESS',
        ?,
        ?,
        'REGISTRATION_CASE',
        ?,
        ?,
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM case_reviews
        WHERE review_id = ?
      )
    `).bind(
      auditEventId,
      `REGISTRATION_${normalizedDecision}`,
      actorType,
      session.userId,
      id,
      requestId,
      normalizedReason,
      eventData,
      occurredAt,
      reviewId
    ),

    db.prepare(`
      INSERT INTO registration_notification_outbox (
        notification_id,
        review_id,
        case_id,
        individual_id,
        notification_type,
        template_key,
        payload_json,
        created_at,
        updated_at
      )
      SELECT
        ?,
        ?,
        ?,
        ?,
        ?,
        ?,
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM case_reviews
        WHERE review_id = ?
      )
    `).bind(
      notificationId,
      reviewId,
      id,
      registration.individual_id,
      notificationType,
      notificationType,
      notificationPayload,
      occurredAt,
      occurredAt,
      reviewId
    ),

    db.prepare(`
      UPDATE registration_cases
      SET
        registration_status = ?,
        reviewed_at = ?,
        updated_at = ?,
        updated_by = ?
      WHERE case_id = ?
        AND registration_status IN ('SUBMITTED', 'UNDER_REVIEW')
        AND EXISTS (
          SELECT 1
          FROM case_reviews
          WHERE review_id = ?
        )
    `).bind(
      nextStatus,
      occurredAt,
      occurredAt,
      session.userId,
      id,
      reviewId
    ),

    db.prepare(`
      UPDATE registration_case_profiles
      SET
        workflow_stage = ?,
        updated_at = ?
      WHERE case_id = ?
        AND workflow_stage = 'PENDING_REVIEW'
        AND EXISTS (
          SELECT 1
          FROM case_reviews
          WHERE review_id = ?
        )
        AND EXISTS (
          SELECT 1
          FROM registration_cases
          WHERE case_id = ?
            AND registration_status = ?
        )
    `).bind(
      nextStage,
      occurredAt,
      id,
      reviewId,
      id,
      nextStatus
    )
  ]);

  const savedReview = await db.prepare(`
    SELECT
      review_id,
      case_id,
      review_round,
      review_outcome,
      reason,
      reviewed_by,
      created_at
    FROM case_reviews
    WHERE review_id = ?
    LIMIT 1
  `).bind(reviewId).first();

  const finalState = await db.prepare(`
    SELECT
      c.registration_status,
      p.workflow_stage
    FROM registration_cases c
    JOIN registration_case_profiles p
      ON p.case_id = c.case_id
    WHERE c.case_id = ?
    LIMIT 1
  `).bind(id).first();

  if (
    !savedReview ||
    !finalState ||
    finalState.registration_status !== nextStatus ||
    finalState.workflow_stage !== nextStage
  ) {
    throw new AppError(
      "REGISTRATION_REVIEW_CONFLICT",
      "Keputusan tidak dapat disimpan kerana status pendaftaran telah berubah.",
      409
    );
  }

  return {
    success: true,
    caseId: id,
    decision: normalizedDecision,
    registrationStatus: nextStatus,
    workflowStage: nextStage,
    reviewedBy: session.userId,
    reviewerRole: actorType,
    reviewedAt: occurredAt,
    reviewId,
    notification: {
      status: "QUEUED",
      notificationId
    },
    permittedNextActions
  };
}
