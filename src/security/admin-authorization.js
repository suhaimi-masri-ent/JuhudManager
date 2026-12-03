import { AppError } from "../core/errors.js";
import { validateSession } from "./login-session-service.js";

function validateDb(db) {
  if (!db ||
      typeof db.prepare !== "function" ||
      typeof db.batch !== "function") {
    throw new TypeError("A Cloudflare D1 database binding is required.");
  }
}

function timestamp(value = new Date()) {
  const date = value instanceof Date ? value : new Date(value);

  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("Invalid timestamp.");
  }

  return date.toISOString();
}

function requiredText(value, code, message) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new AppError(code, message, 400);
  }

  return value.trim();
}

export function canAccessCountry(roles, countryCode) {
  if (!Array.isArray(roles) ||
      typeof countryCode !== "string" ||
      !/^[A-Z]{2}$/.test(countryCode)) {
    return false;
  }

  return roles.some(role =>
    role.role_code === "SUPER_ADMIN" &&
      role.scope_type === "GLOBAL" &&
      role.country_code === null
  ) || roles.some(role =>
    role.role_code === "ADMIN" &&
      role.scope_type === "COUNTRY" &&
      role.country_code === countryCode
  );
}

export async function getActiveAdminRoles(db, userId) {
  validateDb(db);
  requiredText(userId, "USER_ID_REQUIRED", "User ID is required.");

  const result = await db.prepare(`
    SELECT
      r.assignment_id,
      r.role_code,
      r.scope_type,
      r.country_code,
      r.granted_at
    FROM admin_role_assignments r
    JOIN user_accounts u ON u.user_id = r.user_id
    WHERE r.user_id = ?
      AND r.assignment_status = 'ACTIVE'
      AND u.account_status = 'ACTIVE'
    ORDER BY r.granted_at ASC
  `).bind(userId).all();

  return result.results ?? [];
}

export async function requireSuperAdmin(db, userId) {
  const roles = await getActiveAdminRoles(db, userId);

  const authorized = roles.some(role =>
    role.role_code === "SUPER_ADMIN" &&
    role.scope_type === "GLOBAL" &&
    role.country_code === null
  );

  if (!authorized) {
    throw new AppError(
      "SUPER_ADMIN_REQUIRED",
      "Kuasa SUPER_ADMIN diperlukan untuk tindakan ini.",
      403
    );
  }

  return roles;
}

export async function requireCountryAdmin(db, userId, countryCode) {
  const normalizedCountry = requiredText(
    countryCode,
    "COUNTRY_CODE_REQUIRED",
    "Country code is required."
  ).toUpperCase();

  if (!/^[A-Z]{2}$/.test(normalizedCountry)) {
    throw new AppError(
      "INVALID_COUNTRY_CODE",
      "Country code tidak sah.",
      400
    );
  }

  const roles = await getActiveAdminRoles(db, userId);

  if (!canAccessCountry(roles, normalizedCountry)) {
    throw new AppError(
      "COUNTRY_ADMIN_REQUIRED",
      "Tiada kuasa untuk negara yang diminta.",
      403
    );
  }

  return roles;
}


/**
 * Creates the first SUPER_ADMIN assignment.
 *
 * The caller's identity is obtained from the existing authenticated
 * session. It is never accepted from a request body or query parameter.
 *
 * D1 batch makes the state transition, role assignment and audit event
 * one atomic operation. A unique attempt ID ensures a later request
 * cannot reuse an earlier successful bootstrap.
 */
export async function bootstrapFirstSuperAdmin({
  db,
  request,
  sessionTokenHmacSecret,
  designatedOwnerUserId,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);

  const ownerId = requiredText(
    designatedOwnerUserId,
    "BOOTSTRAP_OWNER_NOT_CONFIGURED",
    "Bootstrap owner is not configured."
  );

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

  if (session.userId !== ownerId) {
    throw new AppError(
      "BOOTSTRAP_OWNER_MISMATCH",
      "Sesi ini bukan milik pemilik bootstrap yang ditetapkan.",
      403
    );
  }

  const account = await db.prepare(`
    SELECT account_status
    FROM user_accounts
    WHERE user_id = ?
    LIMIT 1
  `).bind(session.userId).first();

  if (!account || account.account_status !== "ACTIVE") {
    throw new AppError(
      "BOOTSTRAP_OWNER_ACCOUNT_INACTIVE",
      "Akaun pemilik bootstrap mesti berstatus ACTIVE.",
      403
    );
  }

  const attemptId = crypto.randomUUID();
  const assignmentId = crypto.randomUUID();
  const occurredAt = timestamp(now);

  await db.batch([
    db.prepare(`
      UPDATE super_admin_bootstrap_state
      SET
        bootstrap_status = 'COMPLETED',
        bootstrap_user_id = ?,
        attempt_id = ?,
        completed_at = ?
      WHERE singleton_id = 1
        AND bootstrap_status = 'AVAILABLE'
    `).bind(session.userId, attemptId, occurredAt),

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
        ?,
        'SUPER_ADMIN',
        'GLOBAL',
        NULL,
        'ACTIVE',
        'super-admin-bootstrap',
        ?,
        'INITIAL_OWNER_BOOTSTRAP'
      WHERE EXISTS (
        SELECT 1
        FROM super_admin_bootstrap_state
        WHERE singleton_id = 1
          AND bootstrap_status = 'COMPLETED'
          AND bootstrap_user_id = ?
          AND attempt_id = ?
      )
    `).bind(
      assignmentId,
      session.userId,
      occurredAt,
      session.userId,
      attemptId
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
        'SUPER_ADMIN_BOOTSTRAPPED',
        'SUCCESS',
        'SERVICE',
        'super-admin-bootstrap',
        'USER_ACCOUNT',
        ?,
        ?,
        'INITIAL_OWNER_BOOTSTRAP',
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM super_admin_bootstrap_state
        WHERE singleton_id = 1
          AND bootstrap_status = 'COMPLETED'
          AND bootstrap_user_id = ?
          AND attempt_id = ?
      )
    `).bind(
      crypto.randomUUID(),
      session.userId,
      requestId,
      JSON.stringify({
        role: "SUPER_ADMIN",
        scope: "GLOBAL",
        assignmentId
      }),
      occurredAt,
      session.userId,
      attemptId
    )
  ]);

  const state = await db.prepare(`
    SELECT bootstrap_status, bootstrap_user_id, attempt_id
    FROM super_admin_bootstrap_state
    WHERE singleton_id = 1
  `).first();

  if (!state ||
      state.bootstrap_status !== "COMPLETED" ||
      state.bootstrap_user_id !== session.userId ||
      state.attempt_id !== attemptId) {
    throw new AppError(
      "SUPER_ADMIN_BOOTSTRAP_ALREADY_COMPLETED",
      "Bootstrap SUPER_ADMIN telah digunakan atau telah selesai.",
      409
    );
  }

  return {
    success: true,
    role: "SUPER_ADMIN",
    scope: "GLOBAL",
    userId: session.userId
  };
}
