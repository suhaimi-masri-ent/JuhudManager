import { AppError } from "../core/errors.js";
import { validateSession } from "./login-session-service.js";
import { requireCountryAdmin } from "./admin-authorization.js";
import { confirmMethodBIdentity } from "../registration/registration-lifecycle.js";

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

function iso(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("Invalid timestamp.");
  }

  return date.toISOString();
}

export async function verifyMethodBIdentity({
  db,
  request,
  sessionTokenHmacSecret,
  caseId,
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

  if (registration.registration_method !== "METHOD_B") {
    throw new AppError(
      "METHOD_B_REQUIRED",
      "Pengesahan identiti ini hanya tersedia untuk Method B.",
      409
    );
  }

  const countryCode = registration.issuing_country_code;

  if (
    typeof countryCode !== "string" ||
    !/^[A-Z]{2}$/.test(countryCode)
  ) {
    throw new AppError(
      "INVALID_ISSUING_COUNTRY",
      "Kod negara pengeluar tidak sah.",
      409
    );
  }

  // SUPER_ADMIN has global access.
  // Country ADMIN is restricted to the matching country.
  const roles = await requireCountryAdmin(
    db,
    session.userId,
    countryCode
  );

  const isSuperAdmin = roles.some(role =>
    role.role_code === "SUPER_ADMIN" &&
    role.scope_type === "GLOBAL" &&
    role.country_code === null
  );

  const actorType = isSuperAdmin ? "SUPER_ADMIN" : "ADMIN";
  const actorId = session.userId;

  if (registration.registration_status !== "SUBMITTED") {
    throw new AppError(
      "REGISTRATION_STATUS_NOT_ELIGIBLE",
      "Pendaftaran tidak berada dalam status yang boleh disahkan.",
      409
    );
  }

  const transition = confirmMethodBIdentity(
    {
      registrationMethod: registration.registration_method,
      workflowStage: registration.workflow_stage
    },
    actorId
  );

  const occurredAt = iso(now);
  const eventId = crypto.randomUUID();
  const auditEventId = crypto.randomUUID();

  const eventData = JSON.stringify({
    registrationMethod: "METHOD_B",
    issuingCountryCode: countryCode,
    workflowStageFrom: registration.workflow_stage,
    workflowStageTo: transition.workflowStage
  });

  // The event is inserted only while the case is still awaiting
  // Method B verification. Its unique ID gates the following writes.
  // All statements execute atomically through D1 batch.
  await db.batch([
    db.prepare(`
      INSERT INTO case_events (
        event_id,
        case_id,
        event_type,
        from_status,
        to_status,
        actor_type,
        actor_id,
        event_data_json,
        request_id,
        created_at
      )
      SELECT
        ?,
        ?,
        'METHOD_B_IDENTITY_VERIFIED',
        'SUBMITTED',
        ?,
        ?,
        ?,
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM registration_cases c
        JOIN registration_case_profiles p
          ON p.case_id = c.case_id
        WHERE c.case_id = ?
          AND c.registration_status = 'SUBMITTED'
          AND p.registration_method = 'METHOD_B'
          AND p.issuing_country_code = ?
          AND p.workflow_stage = 'AWAITING_ADMIN_VERIFICATION'
      )
    `).bind(
      eventId,
      id,
      transition.registrationStatus,
      actorType,
      actorId,
      eventData,
      requestId,
      occurredAt,
      id,
      countryCode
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
        event_data_json,
        occurred_at
      )
      SELECT
        ?,
        'IDENTITY',
        'METHOD_B_IDENTITY_VERIFIED',
        'SUCCESS',
        ?,
        ?,
        'REGISTRATION_CASE',
        ?,
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM case_events
        WHERE event_id = ?
      )
    `).bind(
      auditEventId,
      actorType,
      actorId,
      id,
      requestId,
      eventData,
      occurredAt,
      eventId
    ),

    db.prepare(`
      UPDATE registration_cases
      SET
        registration_status = ?,
        updated_at = ?,
        updated_by = ?
      WHERE case_id = ?
        AND registration_status = 'SUBMITTED'
        AND EXISTS (
          SELECT 1
          FROM case_events
          WHERE event_id = ?
        )
    `).bind(
      transition.registrationStatus,
      occurredAt,
      actorId,
      id,
      eventId
    ),

    db.prepare(`
      UPDATE registration_case_profiles
      SET
        workflow_stage = ?,
        updated_at = ?
      WHERE case_id = ?
        AND registration_method = 'METHOD_B'
        AND workflow_stage = 'AWAITING_ADMIN_VERIFICATION'
        AND EXISTS (
          SELECT 1
          FROM case_events
          WHERE event_id = ?
        )
        AND EXISTS (
          SELECT 1
          FROM registration_cases
          WHERE case_id = ?
            AND registration_status = ?
        )
    `).bind(
      transition.workflowStage,
      occurredAt,
      id,
      eventId,
      id,
      transition.registrationStatus
    )
  ]);

  // A concurrent or repeated request cannot reuse the transition.
  const event = await db.prepare(`
    SELECT event_id
    FROM case_events
    WHERE event_id = ?
    LIMIT 1
  `).bind(eventId).first();

  if (!event) {
    throw new AppError(
      "IDENTITY_VERIFICATION_CONFLICT",
      "Pengesahan telah diproses atau status pendaftaran telah berubah.",
      409
    );
  }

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
    !finalState ||
    finalState.registration_status !== transition.registrationStatus ||
    finalState.workflow_stage !== transition.workflowStage
  ) {
    throw new AppError(
      "IDENTITY_VERIFICATION_STATE_INVALID",
      "Status pengesahan tidak dapat disahkan.",
      409
    );
  }

  return {
    success: true,
    caseId: id,
    registrationMethod: "METHOD_B",
    registrationStatus: transition.registrationStatus,
    workflowStage: transition.workflowStage,
    verifiedBy: actorId,
    verifierRole: actorType,
    verifiedAt: occurredAt
  };
}
