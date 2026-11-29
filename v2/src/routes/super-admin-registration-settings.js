
import { json } from "../lib/http.js";
import { authenticateSession } from "../auth/sessions.js";
import { requireSuperAdminRole } from "../auth/authorization.js";

const BASE_PATH = "/super-admin/registration-lifecycle-settings";
const MAX_BODY_BYTES = 2048;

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

async function requireSuperAdmin(request, env) {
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

function validateRetentionDays(value) {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 1 ||
    value > 365
  ) {
    throw httpError(
      "retentionDays must be a whole number between 1 and 365.",
      400
    );
  }

  return value;
}

async function getSettings(db) {
  const row = await db.prepare(
    `SELECT
       setting_value,
       updated_by,
       updated_at
     FROM registration_lifecycle_settings
     WHERE setting_key = 'draft_retention_days'
     LIMIT 1`
  ).first();

  if (!row) {
    throw httpError(
      "Registration lifecycle setting is not configured. Apply the required database migration first.",
      503
    );
  }

  const retentionDays = Number(row.setting_value);

  if (
    !Number.isInteger(retentionDays) ||
    retentionDays < 1 ||
    retentionDays > 365
  ) {
    throw httpError(
      "Stored registration retention setting is invalid.",
      503
    );
  }

  return {
    retentionDays,
    minimumDays: 1,
    maximumDays: 365,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
    appliesTo: "NEW_REGISTRATION_DRAFTS_ONLY"
  };
}

async function updateSettings({
  db,
  administratorId,
  retentionDays
}) {
  const current = await getSettings(db);
  const now = new Date().toISOString();

  const before = {
    retentionDays: current.retentionDays
  };

  const after = {
    retentionDays
  };

  const results = await db.batch([
    db.prepare(
      `UPDATE registration_lifecycle_settings
       SET
         setting_value = ?1,
         updated_by = ?2,
         updated_at = ?3
       WHERE setting_key = 'draft_retention_days'
         AND setting_value = ?4`
    ).bind(
      String(retentionDays),
      administratorId,
      now,
      String(current.retentionDays)
    ),

    db.prepare(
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
         ?1,
         ?2,
         'REGISTRATION_DRAFT_RETENTION_UPDATED',
         'REGISTRATION_LIFECYCLE_SETTING',
         'draft_retention_days',
         ?3,
         ?4,
         'Super Admin updated registration draft retention.',
         ?5
       WHERE EXISTS (
         SELECT 1
         FROM registration_lifecycle_settings
         WHERE setting_key = 'draft_retention_days'
           AND setting_value = ?6
           AND updated_by = ?2
           AND updated_at = ?5
       )`
    ).bind(
      crypto.randomUUID(),
      administratorId,
      JSON.stringify(before),
      JSON.stringify(after),
      now,
      String(retentionDays)
    )
  ]);

  const settingChanges = results?.[0]?.meta?.changes ?? 0;
  const auditChanges = results?.[1]?.meta?.changes ?? 0;

  if (settingChanges !== 1 || auditChanges !== 1) {
    throw httpError(
      "The setting could not be updated and audited. Reload the current setting and try again.",
      409
    );
  }

  return {
    retentionDays,
    previousRetentionDays: current.retentionDays,
    updatedAt: now,
    updatedBy: administratorId,
    auditRecorded: true,
    appliesTo: "NEW_REGISTRATION_DRAFTS_ONLY"
  };
}

function errorResponse(error) {
  const status = Number.isInteger(error?.status)
    ? error.status
    : 500;

  if (status === 500) {
    console.error("SUPER_ADMIN_REGISTRATION_SETTINGS_ERROR", {
      name: error?.name ?? "Error",
      message: error?.message ?? "Unknown error"
    });
  }

  return json({
    error: status === 500
      ? "Registration settings service unavailable."
      : error.message
  }, status);
}

export async function handleSuperAdminRegistrationSettingsRequest(
  request,
  env,
  url
) {
  const isGet =
    url.pathname === BASE_PATH &&
    request.method === "GET";

  const isPatch =
    url.pathname === BASE_PATH &&
    request.method === "PATCH";

  if (!isGet && !isPatch) {
    return null;
  }

  try {
    const session = await requireSuperAdmin(request, env);

    if (isGet) {
      return json({
        ok: true,
        settings: await getSettings(env.DB)
      });
    }

    const body = await readJson(request);

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      throw httpError("A valid JSON object is required.", 400);
    }

    const retentionDays = validateRetentionDays(
      body.retentionDays
    );

    const result = await updateSettings({
      db: env.DB,
      administratorId: session.userId,
      retentionDays
    });

    return json({
      ok: true,
      message: "Registration draft retention setting updated.",
      settings: result
    });
  } catch (error) {
    return errorResponse(error);
  }
}
