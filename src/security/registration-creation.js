
import { AppError } from "../core/errors.js";
import {
  deriveMethodBApplicantAccessToken,
  digestMethodBApplicantAccessToken
} from "./method-b-applicant-access.js";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_REQUESTS = 5;
const IDEMPOTENCY_SCOPE = "PUBLIC_REGISTRATION";
const IDEMPOTENCY_OPERATION = "REGISTRATION_CREATE";

function id() {
  return crypto.randomUUID();
}

function iso(value) {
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

function validateIp(value) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.length > 128 ||
    /[\s,;]/.test(value)
  ) {
    throw new AppError(
      "TRUSTED_CLIENT_IP_UNAVAILABLE",
      "Permintaan tidak dapat diproses buat masa ini.",
      503
    );
  }

  return value.toLowerCase();
}

function validateIdempotencyKey(value) {
  if (
    typeof value !== "string" ||
    !/^[A-Za-z0-9._~-]{16,128}$/.test(value)
  ) {
    throw new AppError(
      "IDEMPOTENCY_KEY_REQUIRED",
      "Idempotency-Key yang sah diperlukan untuk permintaan ini.",
      400
    );
  }

  return value;
}

async function hmac(secret, purpose, value) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const result = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(
      `JUHUDMANAGER:${purpose}:${value}`
    )
  );

  return Array.from(new Uint8Array(result))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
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
    if (
      issuingCountryCode !== undefined &&
      issuingCountryCode !== null &&
      issuingCountryCode !== ""
    ) {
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

function validateDb(db) {
  if (
    !db ||
    typeof db.prepare !== "function" ||
    typeof db.batch !== "function"
  ) {
    throw new TypeError("A Cloudflare D1 database binding is required.");
  }
}

async function findIdempotencyRecord(db, keyHash) {
  return db.prepare(`
    SELECT
      request_hash,
      execution_status,
      response_status,
      response_body_json
    FROM idempotency_records
    WHERE scope_type = 'ANONYMOUS'
      AND scope_id = ?
      AND operation = ?
      AND key_hash = ?
    LIMIT 1
  `).bind(
    IDEMPOTENCY_SCOPE,
    IDEMPOTENCY_OPERATION,
    keyHash
  ).first();
}

function replayOrReject(record, requestHash) {
  if (record.request_hash !== requestHash) {
    throw new AppError(
      "IDEMPOTENCY_KEY_REUSED",
      "Idempotency-Key ini telah digunakan untuk permintaan yang berbeza.",
      409
    );
  }

  if (record.execution_status !== "COMPLETED") {
    throw new AppError(
      "REGISTRATION_CREATION_IN_PROGRESS",
      "Permintaan terdahulu masih diproses. Cuba semula menggunakan kunci yang sama.",
      409
    );
  }

  return JSON.parse(record.response_body_json);
}

async function attachApplicantAccessToken({
  response,
  registrationMethod,
  idempotencyKey,
  secret
}) {
  if (registrationMethod !== "METHOD_B") {
    return response;
  }

  const token = await deriveMethodBApplicantAccessToken({
    caseId: response.caseId,
    idempotencyKey,
    secret
  });

  return {
    ...response,
    applicantAccessToken: token
  };
}

async function enforceRateLimitInTransaction({
  db,
  ipFingerprint,
  now
}) {
  const currentTime = iso(now);
  const windowStart = new Date(
    new Date(currentTime).getTime() - WINDOW_MS
  ).toISOString();

  return db.prepare(`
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
  `).bind(
    ipFingerprint,
    currentTime,
    currentTime,
    windowStart,
    windowStart
  );
}

async function rateLimitHasBeenReached(db, ipFingerprint) {
  const row = await db.prepare(`
    SELECT request_count
    FROM registration_creation_rate_limits
    WHERE ip_fingerprint = ?
    LIMIT 1
  `).bind(ipFingerprint).first();

  return (row?.request_count ?? 0) >= MAX_REQUESTS;
}

export async function createRegistration({
  db,
  registrationMethod,
  issuingCountryCode = null,
  clientIp,
  idempotencyKey,
  rateLimitHmacSecret,
  applicantAccessTokenHmacSecret = null,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);
  requireSecret(rateLimitHmacSecret);

  if (registrationMethod === "METHOD_B") {
    requireSecret(applicantAccessTokenHmacSecret);
  }

  const countryCode = validateInput(
    registrationMethod,
    issuingCountryCode
  );

  const ip = validateIp(clientIp);
  const rawKey = validateIdempotencyKey(idempotencyKey);
  const createdAt = iso(now);

  const normalizedRequest = JSON.stringify({
    registrationMethod,
    issuingCountryCode: countryCode
  });

  const [ipFingerprint, keyHash, requestHash] = await Promise.all([
    hmac(
      rateLimitHmacSecret,
      "REGISTRATION_CREATION_IP",
      ip
    ),
    hmac(
      rateLimitHmacSecret,
      "REGISTRATION_CREATION_IDEMPOTENCY_KEY",
      rawKey
    ),
    hmac(
      rateLimitHmacSecret,
      "REGISTRATION_CREATION_REQUEST",
      normalizedRequest
    )
  ]);

  const existing = await findIdempotencyRecord(db, keyHash);

  if (existing) {
    const replayed = replayOrReject(existing, requestHash);

    return attachApplicantAccessToken({
      response: replayed,
      registrationMethod,
      idempotencyKey: rawKey,
      secret: applicantAccessTokenHmacSecret
    });
  }

  const individualId = id();
  const caseId = id();
  const eventId = id();
  const auditEventId = id();
  const idempotencyId = id();
  const leaseToken = id();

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

  const response = {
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

  const responseJson = JSON.stringify(response);

  let applicantAccessTokenDigest = null;

  if (registrationMethod === "METHOD_B") {
    const applicantAccessToken =
      await deriveMethodBApplicantAccessToken({
        caseId,
        idempotencyKey: rawKey,
        secret: applicantAccessTokenHmacSecret
      });

    applicantAccessTokenDigest =
      await digestMethodBApplicantAccessToken({
        token: applicantAccessToken,
        secret: applicantAccessTokenHmacSecret
      });
  }

  const statements = [
    db.prepare(`
      INSERT INTO idempotency_records (
        idempotency_id,
        scope_type,
        scope_id,
        operation,
        key_hash,
        request_hash,
        execution_status,
        started_at,
        lease_expires_at,
        lease_token,
        created_at,
        updated_at
      )
      VALUES (
        ?, 'ANONYMOUS', ?, ?, ?, ?,
        'PROCESSING', ?, ?, ?, ?, ?
      )
    `).bind(
      idempotencyId,
      IDEMPOTENCY_SCOPE,
      IDEMPOTENCY_OPERATION,
      keyHash,
      requestHash,
      createdAt,
      new Date(
        new Date(createdAt).getTime() + 60 * 1000
      ).toISOString(),
      leaseToken,
      createdAt,
      createdAt
    ),

    await enforceRateLimitInTransaction({
      db,
      ipFingerprint,
      now: createdAt
    }),

    db.prepare(`
      INSERT INTO individuals (
        individual_id,
        individual_status,
        created_at,
        updated_at,
        created_by,
        updated_by
      )
      VALUES (
        ?, 'ACTIVE', ?, ?,
        'registration-creation',
        'registration-creation'
      )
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
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(
      caseId,
      individualId,
      registrationStatus,
      registrationMethod === "METHOD_B" ? createdAt : null,
      createdAt,
      createdAt,
      "registration-creation",
      "registration-creation"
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

    ...(registrationMethod === "METHOD_B" ? [
      db.prepare(`
        INSERT INTO method_b_applicant_access_tokens (
          case_id,
          token_digest,
          issued_at
        )
        VALUES (?, ?, ?)
      `).bind(
        caseId,
        applicantAccessTokenDigest,
        createdAt
      )
    ] : []),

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
        'SERVICE', 'registration-creation', ?, ?, ?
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
        source_ip_hash,
        occurred_at
      )
      VALUES (
        ?, 'REGISTRATION', 'REGISTRATION_CREATED', 'SUCCESS',
        'ANONYMOUS', NULL, 'REGISTRATION_CASE', ?, ?, ?, ?, ?
      )
    `).bind(
      auditEventId,
      caseId,
      requestId,
      eventData,
      ipFingerprint,
      createdAt
    ),

    db.prepare(`
      UPDATE idempotency_records
      SET
        execution_status = 'COMPLETED',
        response_status = 201,
        response_body_json = ?,
        response_headers_json = '{}',
        completed_at = ?,
        updated_at = ?
      WHERE idempotency_id = ?
        AND lease_token = ?
        AND execution_status = 'PROCESSING'
    `).bind(
      responseJson,
      createdAt,
      createdAt,
      idempotencyId,
      leaseToken
    )
  ];

  try {
    await db.batch(statements);

    return attachApplicantAccessToken({
      response,
      registrationMethod,
      idempotencyKey: rawKey,
      secret: applicantAccessTokenHmacSecret
    });
  } catch {
    const racedRecord = await findIdempotencyRecord(db, keyHash);

    if (racedRecord) {
      const replayed = replayOrReject(
        racedRecord,
        requestHash
      );

      return attachApplicantAccessToken({
        response: replayed,
        registrationMethod,
        idempotencyKey: rawKey,
        secret: applicantAccessTokenHmacSecret
      });
    }

    if (await rateLimitHasBeenReached(db, ipFingerprint)) {
      throw new AppError(
        "REGISTRATION_CREATION_RATE_LIMITED",
        "Terlalu banyak permintaan pendaftaran. Cuba semula selepas had 15 minit.",
        429
      );
    }

    throw new AppError(
      "REGISTRATION_CREATION_CONFLICT",
      "Pendaftaran tidak dapat disimpan. Cuba semula menggunakan Idempotency-Key yang sama.",
      409
    );
  }
}

export const registrationCreationConfiguration = Object.freeze({
  maxRequests: MAX_REQUESTS,
  windowMinutes: 15,
  idempotencyRequired: true
});
