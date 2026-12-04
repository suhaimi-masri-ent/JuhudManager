
import { AppError } from "../core/errors.js";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS = 5;

function newId() {
  return crypto.randomUUID();
}

function toIso(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (!Number.isFinite(date.getTime())) {
    throw new TypeError("Invalid registration creation timestamp.");
  }
  return date.toISOString();
}

function requireSecret(secret) {
  if (
    typeof secret !== "string" ||
    new TextEncoder().encode(secret).byteLength < 32
  ) {
    throw new AppError(
      "REGISTRATION_CREATION_CONFIGURATION_INVALID",
      "Registration creation is not configured correctly.",
      503
    );
  }
}

function validateIp(ip) {
  if (
    typeof ip !== "string" ||
    !ip.trim() ||
    ip.length > 128 ||
    /[\s,;]/.test(ip)
  ) {
    throw new AppError(
      "TRUSTED_CLIENT_IP_UNAVAILABLE",
      "Permintaan tidak dapat diproses buat masa ini.",
      503
    );
  }
  return ip.toLowerCase();
}

async function fingerprintIp(ip, secret) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const digest = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(
      `JUHUDMANAGER:REGISTRATION_CREATION_IP:${ip}`
    )
  );

  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function enforceRateLimit({
  db,
  ip,
  secret,
  now
}) {
  const fingerprint = await fingerprintIp(ip, secret);
  const currentTime = toIso(now);
  const windowStart = new Date(
    new Date(currentTime).getTime() - WINDOW_MS
  ).toISOString();

  const row = await db.prepare(`
    INSERT INTO registration_creation_rate_limits (
      ip_fingerprint,
      window_started_at,
      request_count,
      updated_at
    )
    VALUES (?, ?, 1, ?)
    ON CONFLICT(ip_fingerprint) DO UPDATE SET
      request_count = CASE
        WHEN registration_creation_rate_limits.window_started_at <= ?
        THEN 1
        ELSE registration_creation_rate_limits.request_count + 1
      END,
      window_started_at = CASE
        WHEN registration_creation_rate_limits.window_started_at <= ?
        THEN excluded.window_started_at
        ELSE registration_creation_rate_limits.window_started_at
      END,
      updated_at = excluded.updated_at
    RETURNING request_count
  `).bind(
    fingerprint,
    currentTime,
    currentTime,
    windowStart,
    windowStart
  ).first();

  await db.prepare(`
    DELETE FROM registration_creation_rate_limits
    WHERE updated_at < ?
  `).bind(
    new Date(new Date(currentTime).getTime() - 24 * 60 * 60 * 1000)
      .toISOString()
  ).run();

  if (!row || row.request_count > MAX_REQUESTS) {
    throw new AppError(
      "REGISTRATION_CREATION_RATE_LIMITED",
      "Terlalu banyak permintaan pendaftaran. Cuba semula selepas 15 minit.",
      429
    );
  }
}

function validateInput(registrationMethod, issuingCountryCode) {
  if (!["METHOD_A", "METHOD_B"].includes(registrationMethod)) {
    throw new AppError(
      "INVALID_REGISTRATION_METHOD",
      "Kaedah pendaftaran tidak sah.",
      400
    );
  }

  if (registrationMethod === "METHOD_A") {
    if (issuingCountryCode !== undefined && issuingCountryCode !== null) {
      throw new AppError(
        "UNEXPECTED_ISSUING_COUNTRY",
        "Method A tidak memerlukan negara pengeluar.",
        400
      );
    }
    return null;
  }

  if (
    typeof issuingCountryCode !== "string" ||
    !/^[A-Za-z]{2}$/.test(issuingCountryCode.trim())
  ) {
    throw new AppError(
      "ISSUING_COUNTRY_REQUIRED",
      "Kod negara dua huruf diperlukan untuk Method B.",
      400
    );
  }

  return issuingCountryCode.trim().toUpperCase();
}

export async function createRegistration({
  db,
  registrationMethod,
  issuingCountryCode = null,
  clientIp,
  rateLimitHmacSecret,
  requestId = null,
  now = new Date()
}) {
  if (!db || typeof db.prepare !== "function" ||
      typeof db.batch !== "function") {
    throw new TypeError("A Cloudflare D1 database binding is required.");
  }

  requireSecret(rateLimitHmacSecret);

  const countryCode = validateInput(
    registrationMethod,
    issuingCountryCode
  );

  const ip = validateIp(clientIp);
  const createdAt = toIso(now);

  await enforceRateLimit({
    db,
    ip,
    secret: rateLimitHmacSecret,
    now: createdAt
  });

  const individualId = newId();
  const caseId = newId();
  const eventId = newId();
  const auditEventId = newId();

  const registrationStatus =
    registrationMethod === "METHOD_A"
      ? "EMAIL_VERIFICATION_PENDING"
      : "SUBMITTED";

  const workflowStage =
    registrationMethod === "METHOD_A"
      ? "AWAITING_EMAIL_VERIFICATION"
      : "AWAITING_ADMIN_VERIFICATION";

  const eventData = JSON.stringify({
    registrationMethod,
    issuingCountryCode: countryCode
  });

  await db.batch([
    db.prepare(`
      INSERT INTO individuals (
        individual_id,
        individual_status,
        created_at,
        updated_at,
        created_by,
        updated_by
      )
      VALUES (?, 'ACTIVE', ?, ?, 'registration-creation', 'registration-creation')
    `).bind(individualId, createdAt, createdAt),

    db.prepare(`
      INSERT INTO registration_cases (
        case_id,
        individual_id,
        registration_status,
        submitted_at,
        created_at,
        updated_at,
        created_by,
        updated_by
      )
      VALUES (?, ?, ?, ?, ?, ?, 'registration-creation', 'registration-creation')
    `).bind(
      caseId,
      individualId,
      registrationStatus,
      registrationMethod === "METHOD_B" ? createdAt : null,
      createdAt,
      createdAt
    ),

    db.prepare(`
      INSERT INTO registration_case_profiles (
        case_id,
        registration_method,
        issuing_country_code,
        workflow_stage,
        created_at,
        updated_at
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(
      caseId,
      registrationMethod,
      countryCode,
      workflowStage,
      createdAt,
      createdAt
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
        event_data_json,
        request_id,
        created_at
      )
      VALUES (
        ?, ?, 'REGISTRATION_CREATED', NULL, ?,
        'SYSTEM', 'registration-creation', ?, ?, ?
      )
    `).bind(
      eventId,
      caseId,
      registrationStatus,
      eventData,
      requestId,
      createdAt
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
      VALUES (
        ?, 'REGISTRATION', 'REGISTRATION_CREATED', 'SUCCESS',
        'ANONYMOUS', NULL, 'REGISTRATION_CASE', ?, ?, ?, ?
      )
    `).bind(
      auditEventId,
      caseId,
      requestId,
      eventData,
      createdAt
    )
  ]);

  return {
    success: true,
    individualId,
    caseId,
    registrationMethod,
    registrationStatus,
    workflowStage,
    issuingCountryCode: countryCode,
    nextAction: registrationMethod === "METHOD_A"
      ? "REQUEST_EMAIL_VERIFICATION"
      : "AWAIT_ADMIN_IDENTITY_VERIFICATION"
  };
}

export const registrationCreationConfiguration = Object.freeze({
  maxRequests: MAX_REQUESTS,
  windowMinutes: 15
});
