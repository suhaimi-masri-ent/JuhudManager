
import { AppError } from "../core/errors.js";
import { validateSession } from "./login-session-service.js";
import { getActiveAdminRoles } from "./admin-authorization.js";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const DEFAULT_WAITING_DAYS = 14;
const MAX_WAITING_DAYS = 90;
const MAX_MESSAGE_LENGTH = 5000;

function requiredText(value, code, message, max = MAX_MESSAGE_LENGTH) {
  if (typeof value !== "string" || !value.trim()) {
    throw new AppError(code, message, 400);
  }

  const result = value.trim();

  if (result.length > max) {
    throw new AppError(
      `${code}_TOO_LONG`,
      "Teks yang diberikan terlalu panjang.",
      400
    );
  }

  return result;
}

function iso(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("Invalid timestamp.");
  }

  return date.toISOString();
}

function validateDb(db) {
  if (
    !db ||
    typeof db.prepare !== "function" ||
    typeof db.batch !== "function"
  ) {
    throw new TypeError("A Cloudflare D1 database binding is required.");
  }
}

function validateSecret(value, name) {
  if (
    typeof value !== "string" ||
    new TextEncoder().encode(value).byteLength < 32
  ) {
    throw new AppError(
      "ASSISTANCE_CONFIGURATION_INVALID",
      `Konfigurasi ${name} tidak tersedia.`,
      503
    );
  }
}

function getBearer(request) {
  const value = request?.headers?.get("Authorization") || "";
  const match = /^Bearer ([A-Za-z0-9_-]{40,})$/.exec(value);
  return match?.[1] || null;
}

async function tokenDigest(secret, token) {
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
    .map(value => value.toString(16).padStart(2, "0"))
    .join("");
}

async function loadMethodACase(db, caseId) {
  const row = await db.prepare(`
    SELECT
      c.case_id,
      c.individual_id,
      c.registration_status,
      p.registration_method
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

  if (row.registration_method !== "METHOD_A") {
    throw new AppError(
      "ASSISTANCE_METHOD_NOT_SUPPORTED",
      "Modul bantuan ini hanya menyokong Method A.",
      409
    );
  }

  return row;
}

async function requireSuperAdmin({
  db,
  request,
  sessionTokenHmacSecret,
  now
}) {
  validateSecret(sessionTokenHmacSecret, "session token HMAC");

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

  const roles = await getActiveAdminRoles(db, session.userId);

  const allowed = roles.some(role =>
    role.role_code === "SUPER_ADMIN" &&
    role.scope_type === "GLOBAL" &&
    role.country_code === null
  );

  if (!allowed) {
    throw new AppError(
      "SUPER_ADMIN_REQUIRED",
      "Kuasa SUPER_ADMIN diperlukan.",
      403
    );
  }

  return session.userId;
}

async function requireApplicantJourney({
  db,
  request,
  caseId,
  journeyAccessHmacSecret,
  now
}) {
  validateSecret(journeyAccessHmacSecret, "journey access HMAC");

  const token = getBearer(request);

  if (!token || !TOKEN_PATTERN.test(token)) {
    throw new AppError(
      "JOURNEY_ACCESS_REQUIRED",
      "Pautan akses Applicant yang sah diperlukan.",
      401
    );
  }

  const digest = await tokenDigest(journeyAccessHmacSecret, token);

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
  `).bind(caseId, digest, iso(now)).first();

  if (!access) {
    throw new AppError(
      "JOURNEY_ACCESS_NOT_VALID",
      "Pautan akses tidak sah atau telah tamat tempoh.",
      401
    );
  }

  return "APPLICANT";
}

function dueDate(now, days) {
  return iso(new Date(new Date(now).getTime() + days * 86400000));
}

function auditStatement({
  id,
  action,
  actorType,
  actorId,
  caseId,
  assistanceId,
  reason,
  eventData,
  requestId,
  occurredAt
}) {
  return {
    sql: `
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
      VALUES (?, 'REGISTRATION', ?, 'SUCCESS', ?, ?,
              'ASSISTANCE_CASE', ?, ?, ?, ?, ?)
    `,
    values: [
      id,
      action,
      actorType,
      actorId,
      assistanceId,
      requestId,
      reason,
      JSON.stringify({ caseId, assistanceId, ...eventData }),
      occurredAt
    ]
  };
}

export async function requestRegistrationAssistance({
  db,
  request,
  sessionTokenHmacSecret,
  caseId,
  message,
  waitingPeriodDays = DEFAULT_WAITING_DAYS,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);

  const id = requiredText(
    caseId,
    "CASE_ID_REQUIRED",
    "Registration Case ID diperlukan.",
    128
  );

  const requestMessage = requiredText(
    message,
    "ASSISTANCE_MESSAGE_REQUIRED",
    "Maklumat yang diperlukan mesti dinyatakan."
  );

  if (
    !Number.isInteger(waitingPeriodDays) ||
    waitingPeriodDays < 1 ||
    waitingPeriodDays > MAX_WAITING_DAYS
  ) {
    throw new AppError(
      "ASSISTANCE_WAITING_PERIOD_INVALID",
      "Tempoh menunggu mesti antara 1 hingga 90 hari.",
      400
    );
  }

  const occurredAt = iso(now);
  const actorId = await requireSuperAdmin({
    db,
    request,
    sessionTokenHmacSecret,
    now
  });

  const registration = await loadMethodACase(db, id);

  if (!["SUBMITTED", "UNDER_REVIEW", "PENDING_INFORMATION"].includes(
    registration.registration_status
  )) {
    throw new AppError(
      "ASSISTANCE_REGISTRATION_NOT_ELIGIBLE",
      "Pendaftaran ini tidak boleh menerima permintaan maklumat.",
      409
    );
  }

  const existing = await db.prepare(`
    SELECT assistance_id, assistance_status, due_at
    FROM assistance_cases
    WHERE case_id = ?
      AND assistance_status IN ('OPEN', 'WAITING_FOR_APPLICANT')
    LIMIT 1
  `).bind(id).first();

  if (existing?.assistance_status === "WAITING_FOR_APPLICANT") {
    throw new AppError(
      "ASSISTANCE_ALREADY_WAITING",
      "Permintaan maklumat masih menunggu jawapan Applicant.",
      409
    );
  }

  const assistanceId = existing?.assistance_id || crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const auditId = crypto.randomUUID();
  const deadline = dueDate(occurredAt, waitingPeriodDays);

  const eventData = JSON.stringify({
    message: requestMessage,
    waitingPeriodDays,
    dueAt: deadline
  });

  const statements = [];

  if (existing) {
    statements.push(db.prepare(`
      UPDATE assistance_cases
      SET
        assistance_status = 'WAITING_FOR_APPLICANT',
        waiting_period_days = ?,
        waiting_since = ?,
        due_at = ?,
        updated_by = ?,
        updated_at = ?
      WHERE assistance_id = ?
        AND assistance_status = 'OPEN'
    `).bind(
      waitingPeriodDays,
      occurredAt,
      deadline,
      actorId,
      occurredAt,
      assistanceId
    ));
  } else {
    statements.push(db.prepare(`
      INSERT INTO assistance_cases (
        assistance_id,
        case_id,
        assistance_status,
        waiting_period_days,
        waiting_since,
        due_at,
        opened_at,
        created_by,
        updated_by,
        created_at,
        updated_at
      )
      VALUES (?, ?, 'WAITING_FOR_APPLICANT', ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      assistanceId,
      id,
      waitingPeriodDays,
      occurredAt,
      deadline,
      occurredAt,
      actorId,
      actorId,
      occurredAt,
      occurredAt
    ));
  }

  statements.push(db.prepare(`
    INSERT INTO assistance_case_events (
      event_id,
      assistance_id,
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
    VALUES (?, ?, 'INFORMATION_REQUESTED', ?, 'WAITING_FOR_APPLICANT',
            'ADMIN', ?, ?, ?, ?, ?)
  `).bind(
    eventId,
    assistanceId,
    existing ? "OPEN" : null,
    actorId,
    requestMessage,
    eventData,
    requestId,
    occurredAt
  ));

  statements.push(db.prepare(`
    INSERT INTO audit_events (
      audit_event_id, event_category, action, outcome,
      actor_type, actor_id, entity_type, entity_id,
      request_id, reason, event_data_json, occurred_at
    )
    VALUES (?, 'REGISTRATION', 'ASSISTANCE_INFORMATION_REQUESTED',
            'SUCCESS', 'SUPER_ADMIN', ?, 'ASSISTANCE_CASE', ?,
            ?, ?, ?, ?)
  `).bind(
    auditId,
    actorId,
    assistanceId,
    requestId,
    requestMessage,
    JSON.stringify({ caseId: id, waitingPeriodDays, dueAt: deadline }),
    occurredAt
  ));

  await db.batch(statements);

  const saved = await db.prepare(`
    SELECT assistance_id, assistance_status, waiting_period_days,
           waiting_since, due_at
    FROM assistance_cases
    WHERE assistance_id = ?
    LIMIT 1
  `).bind(assistanceId).first();

  if (!saved || saved.assistance_status !== "WAITING_FOR_APPLICANT") {
    throw new AppError(
      "ASSISTANCE_UPDATE_CONFLICT",
      "Permintaan bantuan tidak dapat disimpan.",
      409
    );
  }

  return {
    success: true,
    caseId: id,
    assistanceId,
    status: saved.assistance_status,
    waitingPeriodDays: saved.waiting_period_days,
    waitingSince: saved.waiting_since,
    dueAt: saved.due_at
  };
}


export async function submitRegistrationAssistanceResponse({
  db,
  request,
  journeyAccessHmacSecret,
  caseId,
  message,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);

  const id = requiredText(
    caseId,
    "CASE_ID_REQUIRED",
    "Registration Case ID diperlukan.",
    128
  );

  const responseMessage = requiredText(
    message,
    "ASSISTANCE_RESPONSE_REQUIRED",
    "Jawapan Applicant diperlukan."
  );

  const occurredAt = iso(now);

  await requireApplicantJourney({
    db,
    request,
    caseId: id,
    journeyAccessHmacSecret,
    now
  });

  const registration = await loadMethodACase(db, id);

  const assistance = await db.prepare(`
    SELECT assistance_id
    FROM assistance_cases
    WHERE case_id = ?
      AND assistance_status = 'WAITING_FOR_APPLICANT'
    LIMIT 1
  `).bind(id).first();

  if (!assistance) {
    throw new AppError(
      "ASSISTANCE_RESPONSE_NOT_EXPECTED",
      "Tiada permintaan maklumat yang sedang menunggu jawapan.",
      409
    );
  }

  const eventId = crypto.randomUUID();
  const auditId = crypto.randomUUID();
  const applicantId = registration.individual_id;

  const results = await db.batch([
    db.prepare(`
      UPDATE assistance_cases
      SET
        assistance_status = 'OPEN',
        waiting_since = NULL,
        due_at = NULL,
        updated_by = ?,
        updated_at = ?
      WHERE assistance_id = ?
        AND assistance_status = 'WAITING_FOR_APPLICANT'
    `).bind(
      applicantId,
      occurredAt,
      assistance.assistance_id
    ),

    db.prepare(`
      INSERT INTO assistance_case_events (
        event_id,
        assistance_id,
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
        ?, ?, 'INFORMATION_SUBMITTED',
        'WAITING_FOR_APPLICANT', 'OPEN',
        'APPLICANT', ?, ?,
        ?, ?, ?
      WHERE changes() = 1
    `).bind(
      eventId,
      assistance.assistance_id,
      applicantId,
      "Applicant submitted requested information.",
      JSON.stringify({
        caseId: id,
        message: responseMessage
      }),
      requestId,
      occurredAt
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
        ?, 'ASSISTANCE', 'ASSISTANCE_INFORMATION_SUBMITTED',
        'SUCCESS', 'APPLICANT', ?,
        'ASSISTANCE_CASE', ?, ?, ?, ?
      WHERE changes() = 1
    `).bind(
      auditId,
      applicantId,
      assistance.assistance_id,
      requestId,
      JSON.stringify({ caseId: id }),
      occurredAt
    )
  ]);

  if (
    Number(results?.[0]?.meta?.changes ?? 0) !== 1 ||
    Number(results?.[1]?.meta?.changes ?? 0) !== 1 ||
    Number(results?.[2]?.meta?.changes ?? 0) !== 1
  ) {
    throw new AppError(
      "ASSISTANCE_RESPONSE_CONFLICT",
      "Jawapan tidak dapat direkodkan. Sila muat semula status bantuan.",
      409
    );
  }

  return {
    success: true,
    caseId: id,
    assistanceId: assistance.assistance_id,
    status: "OPEN",
    nextAction: "WAIT_FOR_ADMIN_REVIEW"
  };
}


export async function extendRegistrationAssistance({
  db,
  request,
  sessionTokenHmacSecret,
  caseId,
  extensionDays,
  reason,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);

  const id = requiredText(
    caseId,
    "CASE_ID_REQUIRED",
    "Registration Case ID diperlukan.",
    128
  );

  const days = Number(extensionDays);

  if (!Number.isInteger(days) || days < 1 || days > MAX_WAITING_DAYS) {
    throw new AppError(
      "ASSISTANCE_EXTENSION_INVALID",
      "Lanjutan mesti antara 1 hingga 90 hari.",
      400
    );
  }

  const extensionReason = requiredText(
    reason,
    "ASSISTANCE_EXTENSION_REASON_REQUIRED",
    "Sebab lanjutan tempoh wajib diisi.",
    1000
  );

  const occurredAt = iso(now);
  const actorId = await requireSuperAdmin({
    db,
    request,
    sessionTokenHmacSecret,
    now
  });

  await loadMethodACase(db, id);

  const assistance = await db.prepare(`
    SELECT assistance_id, due_at
    FROM assistance_cases
    WHERE case_id = ?
      AND assistance_status = 'WAITING_FOR_APPLICANT'
    LIMIT 1
  `).bind(id).first();

  if (!assistance) {
    throw new AppError(
      "ASSISTANCE_NOT_WAITING",
      "Tiada bantuan yang sedang menunggu Applicant.",
      409
    );
  }

  const previousDueAt = assistance.due_at;
  const newDueAt = dueDate(previousDueAt, days);
  const extensionId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const auditId = crypto.randomUUID();

  await db.batch([
    db.prepare(`
      INSERT INTO assistance_extensions (
        extension_id, assistance_id, previous_due_at,
        new_due_at, extension_days, reason, extended_by, created_at
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      extensionId,
      assistance.assistance_id,
      previousDueAt,
      newDueAt,
      days,
      extensionReason,
      actorId,
      occurredAt
    ),

    db.prepare(`
      UPDATE assistance_cases
      SET
        due_at = ?,
        waiting_period_days = waiting_period_days + ?,
        updated_by = ?,
        updated_at = ?
      WHERE assistance_id = ?
        AND assistance_status = 'WAITING_FOR_APPLICANT'
        AND due_at = ?
    `).bind(
      newDueAt,
      days,
      actorId,
      occurredAt,
      assistance.assistance_id,
      previousDueAt
    ),

    db.prepare(`
      INSERT INTO assistance_case_events (
        event_id, assistance_id, event_type,
        from_status, to_status, actor_type, actor_id,
        reason, event_data_json, request_id, created_at
      )
      VALUES (?, ?, 'PERIOD_EXTENDED',
              'WAITING_FOR_APPLICANT', 'WAITING_FOR_APPLICANT',
              'ADMIN', ?, ?, ?, ?, ?)
    `).bind(
      eventId,
      assistance.assistance_id,
      actorId,
      extensionReason,
      JSON.stringify({ extensionDays: days, previousDueAt, newDueAt }),
      requestId,
      occurredAt
    ),

    db.prepare(`
      INSERT INTO audit_events (
        audit_event_id, event_category, action, outcome,
        actor_type, actor_id, entity_type, entity_id,
        request_id, reason, event_data_json, occurred_at
      )
      VALUES (?, 'REGISTRATION', 'ASSISTANCE_PERIOD_EXTENDED',
              'SUCCESS', 'SUPER_ADMIN', ?, 'ASSISTANCE_CASE', ?,
              ?, ?, ?, ?)
    `).bind(
      auditId,
      actorId,
      assistance.assistance_id,
      requestId,
      extensionReason,
      JSON.stringify({ extensionDays: days, previousDueAt, newDueAt }),
      occurredAt
    )
  ]);

  const saved = await db.prepare(`
    SELECT due_at
    FROM assistance_cases
    WHERE assistance_id = ?
      AND assistance_status = 'WAITING_FOR_APPLICANT'
    LIMIT 1
  `).bind(assistance.assistance_id).first();

  if (!saved || saved.due_at !== newDueAt) {
    throw new AppError(
      "ASSISTANCE_EXTENSION_CONFLICT",
      "Lanjutan tempoh tidak dapat disimpan.",
      409
    );
  }

  return {
    success: true,
    assistanceId: assistance.assistance_id,
    extensionDays: days,
    previousDueAt,
    dueAt: newDueAt
  };
}

export async function resolveRegistrationAssistance({
  db,
  request,
  sessionTokenHmacSecret,
  caseId,
  reason,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);

  const id = requiredText(
    caseId,
    "CASE_ID_REQUIRED",
    "Registration Case ID diperlukan.",
    128
  );

  const resolutionReason = requiredText(
    reason,
    "ASSISTANCE_RESOLUTION_REASON_REQUIRED",
    "Sebab penyelesaian bantuan wajib diisi.",
    1000
  );

  const occurredAt = iso(now);
  const actorId = await requireSuperAdmin({
    db,
    request,
    sessionTokenHmacSecret,
    now
  });

  await loadMethodACase(db, id);

  const assistance = await db.prepare(`
    SELECT assistance_id
    FROM assistance_cases
    WHERE case_id = ?
      AND assistance_status = 'OPEN'
    LIMIT 1
  `).bind(id).first();

  if (!assistance) {
    throw new AppError(
      "ASSISTANCE_NOT_OPEN",
      "Bantuan mesti berstatus OPEN sebelum boleh diselesaikan.",
      409
    );
  }

  const eventId = crypto.randomUUID();
  const auditId = crypto.randomUUID();

  await db.batch([
    db.prepare(`
      UPDATE assistance_cases
      SET
        assistance_status = 'RESOLVED',
        closed_at = ?,
        closure_reason = ?,
        updated_by = ?,
        updated_at = ?
      WHERE assistance_id = ?
        AND assistance_status = 'OPEN'
    `).bind(
      occurredAt,
      resolutionReason,
      actorId,
      occurredAt,
      assistance.assistance_id
    ),

    db.prepare(`
      INSERT INTO assistance_case_events (
        event_id, assistance_id, event_type,
        from_status, to_status, actor_type, actor_id,
        reason, request_id, created_at
      )
      VALUES (?, ?, 'RESOLVED', 'OPEN', 'RESOLVED',
              'ADMIN', ?, ?, ?, ?)
    `).bind(
      eventId,
      assistance.assistance_id,
      actorId,
      resolutionReason,
      requestId,
      occurredAt
    ),

    db.prepare(`
      INSERT INTO audit_events (
        audit_event_id, event_category, action, outcome,
        actor_type, actor_id, entity_type, entity_id,
        request_id, reason, event_data_json, occurred_at
      )
      VALUES (?, 'REGISTRATION', 'ASSISTANCE_RESOLVED',
              'SUCCESS', 'SUPER_ADMIN', ?, 'ASSISTANCE_CASE', ?,
              ?, ?, ?, ?)
    `).bind(
      auditId,
      actorId,
      assistance.assistance_id,
      requestId,
      resolutionReason,
      JSON.stringify({ caseId: id }),
      occurredAt
    )
  ]);

  const saved = await db.prepare(`
    SELECT assistance_status, closed_at
    FROM assistance_cases
    WHERE assistance_id = ?
    LIMIT 1
  `).bind(assistance.assistance_id).first();

  if (!saved || saved.assistance_status !== "RESOLVED") {
    throw new AppError(
      "ASSISTANCE_RESOLUTION_CONFLICT",
      "Bantuan tidak dapat diselesaikan.",
      409
    );
  }

  return {
    success: true,
    caseId: id,
    assistanceId: assistance.assistance_id,
    status: saved.assistance_status,
    closedAt: saved.closed_at
  };
}
