import { AppError } from "../core/errors.js";
import { validateSession } from "./login-session-service.js";
import { requireSuperAdmin } from "./admin-authorization.js";

function validateDb(db) {
  if (!db ||
      typeof db.prepare !== "function" ||
      typeof db.batch !== "function") {
    throw new TypeError("A Cloudflare D1 database binding is required.");
  }
}

function requiredText(value, code, message) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new AppError(code, message, 400);
  }

  return value.trim();
}

export function normalizeCountryCode(value) {
  const countryCode = requiredText(
    value,
    "COUNTRY_CODE_REQUIRED",
    "Kod negara diperlukan."
  ).toUpperCase();

  if (!/^[A-Z]{2}$/.test(countryCode)) {
    throw new AppError(
      "INVALID_COUNTRY_CODE",
      "Kod negara mesti dua huruf ISO.",
      400
    );
  }

  return countryCode;
}

export function normalizeRevocationReason(value) {
  const reason = requiredText(
    value,
    "REVOCATION_REASON_REQUIRED",
    "Alasan penarikan balik wajib diisi."
  );

  if (reason.length > 1000) {
    throw new AppError(
      "REVOCATION_REASON_TOO_LONG",
      "Alasan tidak boleh melebihi 1000 aksara.",
      400
    );
  }

  return reason;
}

function normalizeOptionalReason(value) {
  if (value === undefined || value === null || value === "") {
    return null;
  }

  const reason = requiredText(
    value,
    "INVALID_REASON",
    "Alasan tidak sah."
  );

  if (reason.length > 1000) {
    throw new AppError(
      "REASON_TOO_LONG",
      "Alasan tidak boleh melebihi 1000 aksara.",
      400
    );
  }

  return reason;
}

function iso(value) {
  const date = value instanceof Date ? value : new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("Invalid timestamp.");
  }

  return date.toISOString();
}

async function authenticatedSuperAdmin({
  db,
  request,
  sessionTokenHmacSecret,
  now
}) {
  if (typeof sessionTokenHmacSecret !== "string" ||
      new TextEncoder().encode(sessionTokenHmacSecret).byteLength < 32) {
    throw new AppError(
      "SESSION_CONFIGURATION_INVALID",
      "Konfigurasi sesi tidak tersedia.",
      503
    );
  }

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

  await requireSuperAdmin(db, session.userId);

  return session.userId;
}

/**
 * Only an authenticated active SUPER_ADMIN may appoint a country ADMIN.
 * The target user must already have an ACTIVE account.
 */
export async function grantCountryAdmin({
  db,
  request,
  sessionTokenHmacSecret,
  targetUserId,
  countryCode,
  reason = null,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);

  const actorId = await authenticatedSuperAdmin({
    db,
    request,
    sessionTokenHmacSecret,
    now
  });

  const targetId = requiredText(
    targetUserId,
    "TARGET_USER_REQUIRED",
    "User ID penerima pelantikan diperlukan."
  );

  const country = normalizeCountryCode(countryCode);
  const grantReason = normalizeOptionalReason(reason);
  const occurredAt = iso(now);
  const assignmentId = crypto.randomUUID();

  const target = await db.prepare(`
    SELECT user_id, account_status
    FROM user_accounts
    WHERE user_id = ?
    LIMIT 1
  `).bind(targetId).first();

  if (!target) {
    throw new AppError(
      "TARGET_USER_NOT_FOUND",
      "Akaun penerima tidak ditemui.",
      404
    );
  }

  if (target.account_status !== "ACTIVE") {
    throw new AppError(
      "TARGET_ACCOUNT_NOT_ACTIVE",
      "Hanya akaun ACTIVE boleh dilantik sebagai ADMIN.",
      409
    );
  }

  const existing = await db.prepare(`
    SELECT assignment_id
    FROM admin_role_assignments
    WHERE user_id = ?
      AND role_code = 'ADMIN'
      AND scope_type = 'COUNTRY'
      AND country_code = ?
      AND assignment_status = 'ACTIVE'
    LIMIT 1
  `).bind(targetId, country).first();

  if (existing) {
    throw new AppError(
      "ADMIN_ASSIGNMENT_ALREADY_ACTIVE",
      "Pengguna sudah mempunyai pelantikan ADMIN aktif bagi negara ini.",
      409
    );
  }

  await db.batch([
    db.prepare(`
      INSERT INTO admin_role_assignments (
        assignment_id,
        user_id,
        role_code,
        scope_type,
        country_code,
        assignment_status,
        granted_by,
        granted_at,
        reason
      )
      SELECT
        ?,
        user_id,
        'ADMIN',
        'COUNTRY',
        ?,
        'ACTIVE',
        ?,
        ?,
        ?
      FROM user_accounts
      WHERE user_id = ?
        AND account_status = 'ACTIVE'
    `).bind(
      assignmentId,
      country,
      actorId,
      occurredAt,
      grantReason,
      targetId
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
        'AUTHORIZATION',
        'COUNTRY_ADMIN_GRANTED',
        'SUCCESS',
        'SUPER_ADMIN',
        ?,
        'ADMIN_ROLE_ASSIGNMENT',
        ?,
        ?,
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM admin_role_assignments
        WHERE assignment_id = ?
          AND assignment_status = 'ACTIVE'
      )
    `).bind(
      crypto.randomUUID(),
      actorId,
      assignmentId,
      requestId,
      grantReason,
      JSON.stringify({
        targetUserId: targetId,
        role: "ADMIN",
        scope: "COUNTRY",
        countryCode: country
      }),
      occurredAt,
      assignmentId
    )
  ]);

  const assignment = await db.prepare(`
    SELECT
      assignment_id,
      user_id,
      role_code,
      scope_type,
      country_code,
      assignment_status,
      granted_by,
      granted_at,
      reason
    FROM admin_role_assignments
    WHERE assignment_id = ?
      AND assignment_status = 'ACTIVE'
    LIMIT 1
  `).bind(assignmentId).first();

  if (!assignment) {
    throw new AppError(
      "ADMIN_ASSIGNMENT_FAILED",
      "Pelantikan tidak dapat diselesaikan. Sila semak status akaun dan pelantikan.",
      409
    );
  }

  return {
    success: true,
    assignment
  };
}

/**
 * Only an authenticated SUPER_ADMIN may revoke an active country ADMIN.
 * The reason is mandatory. The original assignment remains in history.
 */
export async function revokeCountryAdmin({
  db,
  request,
  sessionTokenHmacSecret,
  assignmentId,
  reason,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);

  const actorId = await authenticatedSuperAdmin({
    db,
    request,
    sessionTokenHmacSecret,
    now
  });

  const id = requiredText(
    assignmentId,
    "ASSIGNMENT_ID_REQUIRED",
    "ID pelantikan diperlukan."
  );

  const revocationReason = normalizeRevocationReason(reason);
  const occurredAt = iso(now);

  const existing = await db.prepare(`
    SELECT
      assignment_id,
      user_id,
      role_code,
      scope_type,
      country_code,
      assignment_status
    FROM admin_role_assignments
    WHERE assignment_id = ?
    LIMIT 1
  `).bind(id).first();

  if (!existing) {
    throw new AppError(
      "ADMIN_ASSIGNMENT_NOT_FOUND",
      "Rekod pelantikan tidak ditemui.",
      404
    );
  }

  if (existing.role_code !== "ADMIN" ||
      existing.scope_type !== "COUNTRY" ||
      !existing.country_code) {
    throw new AppError(
      "INVALID_ADMIN_ASSIGNMENT",
      "Rekod ini bukan pelantikan ADMIN negara.",
      409
    );
  }

  if (existing.assignment_status !== "ACTIVE") {
    throw new AppError(
      "ADMIN_ASSIGNMENT_NOT_ACTIVE",
      "Pelantikan ini bukan lagi pelantikan aktif.",
      409
    );
  }

  await db.batch([
    db.prepare(`
      UPDATE admin_role_assignments
      SET
        assignment_status = 'REVOKED',
        revoked_by = ?,
        revoked_at = ?
      WHERE assignment_id = ?
        AND role_code = 'ADMIN'
        AND scope_type = 'COUNTRY'
        AND assignment_status = 'ACTIVE'
    `).bind(actorId, occurredAt, id),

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
        'AUTHORIZATION',
        'COUNTRY_ADMIN_REVOKED',
        'SUCCESS',
        'SUPER_ADMIN',
        ?,
        'ADMIN_ROLE_ASSIGNMENT',
        ?,
        ?,
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM admin_role_assignments
        WHERE assignment_id = ?
          AND assignment_status = 'REVOKED'
          AND revoked_by = ?
          AND revoked_at = ?
      )
    `).bind(
      crypto.randomUUID(),
      actorId,
      id,
      requestId,
      revocationReason,
      JSON.stringify({
        targetUserId: existing.user_id,
        role: "ADMIN",
        scope: "COUNTRY",
        countryCode: existing.country_code
      }),
      occurredAt,
      id,
      actorId,
      occurredAt
    )
  ]);

  const revoked = await db.prepare(`
    SELECT
      assignment_id,
      user_id,
      role_code,
      scope_type,
      country_code,
      assignment_status,
      granted_by,
      granted_at,
      revoked_by,
      revoked_at,
      reason
    FROM admin_role_assignments
    WHERE assignment_id = ?
      AND assignment_status = 'REVOKED'
      AND revoked_by = ?
      AND revoked_at = ?
    LIMIT 1
  `).bind(id, actorId, occurredAt).first();

  if (!revoked) {
    throw new AppError(
      "ADMIN_ASSIGNMENT_REVOCATION_CONFLICT",
      "Pelantikan telah berubah atau telah ditarik balik oleh tindakan lain.",
      409
    );
  }

  return {
    success: true,
    assignment: revoked
  };
}
