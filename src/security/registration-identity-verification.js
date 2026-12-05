
import { AppError } from "../core/errors.js";
import { validateSession } from "./login-session-service.js";
import { requireCountryAdmin } from "./admin-authorization.js";
import { confirmMethodBIdentity } from "../registration/registration-lifecycle.js";
import {
  createIdentityDocumentFingerprint
} from "./identity-document-fingerprint.js";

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

function isUniqueConstraintError(error) {
  return /unique constraint|UNIQUE constraint/i.test(
    String(error?.message ?? error)
  );
}

export async function verifyMethodBIdentity({
  db,
  request,
  sessionTokenHmacSecret,
  identityFingerprintHmacSecret,
  identityType,
  documentNumber,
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

  if (registration.registration_status !== "SUBMITTED") {
    throw new AppError(
      "REGISTRATION_STATUS_NOT_ELIGIBLE",
      "Pendaftaran tidak berada dalam status yang boleh disahkan.",
      409
    );
  }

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

  const transition = confirmMethodBIdentity(
    {
      registrationMethod: registration.registration_method,
      workflowStage: registration.workflow_stage
    },
    actorId
  );

  const fingerprintData =
    await createIdentityDocumentFingerprint({
      identityType,
      documentNumber,
      issuerScope: countryCode,
      secret: identityFingerprintHmacSecret
    });

  const occurredAt = iso(now);

  const claimId = crypto.randomUUID();
  const fingerprintId = crypto.randomUUID();
  const slotId = crypto.randomUUID();
  const verificationId = crypto.randomUUID();
  const claimEventId = crypto.randomUUID();

  const linkId = crypto.randomUUID();
  const linkEventId = crypto.randomUUID();

  const caseEventId = crypto.randomUUID();
  const auditEventId = crypto.randomUUID();

  const eventData = JSON.stringify({
    registrationMethod: "METHOD_B",
    identityType: fingerprintData.identityType,
    issuerScope: fingerprintData.issuerScope,
    fingerprintKeyVersion: fingerprintData.keyVersion,
    normalizationVersion: fingerprintData.normalizationVersion,
    workflowStageFrom: registration.workflow_stage,
    workflowStageTo: transition.workflowStage
  });

  // Find an existing claim for this exact document fingerprint.
  // A fingerprint owned by another Individual must never be reused.
  const existing = await db.prepare(`
    SELECT
      c.claim_id,
      c.individual_id,
      c.claim_status,
      c.identity_type,
      c.issuer_scope
    FROM identity_claim_slots s
    JOIN identity_claims c
      ON c.claim_id = s.claim_id
    WHERE s.identity_type = ?
      AND s.issuer_scope = ?
      AND s.key_version = ?
      AND s.fingerprint = ?
    LIMIT 1
  `).bind(
    fingerprintData.identityType,
    fingerprintData.issuerScope,
    fingerprintData.keyVersion,
    fingerprintData.fingerprint
  ).first();

  if (
    existing &&
    existing.individual_id !== registration.individual_id
  ) {
    throw new AppError(
      "IDENTITY_DOCUMENT_ALREADY_CLAIMED",
      "Dokumen pengenalan ini telah dikaitkan dengan individu lain.",
      409
    );
  }

  if (
    existing &&
    existing.claim_status !== "VERIFIED"
  ) {
    throw new AppError(
      "IDENTITY_CLAIM_NOT_VERIFIED",
      "Rekod tuntutan identiti sedia ada tidak boleh digunakan.",
      409
    );
  }

  const useExistingClaim = Boolean(existing);
  const effectiveClaimId = existing?.claim_id ?? claimId;

  const statements = [];

  // First statement gates every subsequent write.
  statements.push(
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
          AND c.individual_id = ?
          AND c.registration_status = 'SUBMITTED'
          AND p.registration_method = 'METHOD_B'
          AND p.issuing_country_code = ?
          AND p.workflow_stage = 'AWAITING_ADMIN_VERIFICATION'
      )
    `).bind(
      caseEventId,
      id,
      transition.registrationStatus,
      actorType,
      actorId,
      eventData,
      requestId,
      occurredAt,
      id,
      registration.individual_id,
      countryCode
    )
  );

  if (!useExistingClaim) {
    // Create the claim as VERIFIED only after the authorized
    // administrator has reviewed the physical identity document.
    statements.push(
      db.prepare(`
        INSERT INTO identity_claims (
          claim_id,
          individual_id,
          identity_type,
          issuer_scope,
          claim_status,
          reserved_at,
          expires_at,
          verified_at,
          created_at,
          updated_at,
          created_by,
          updated_by
        )
        SELECT
          ?,
          ?,
          ?,
          ?,
          'VERIFIED',
          ?,
          ?,
          ?,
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
        claimId,
        registration.individual_id,
        fingerprintData.identityType,
        fingerprintData.issuerScope,
        occurredAt,
        occurredAt,
        occurredAt,
        occurredAt,
        occurredAt,
        actorId,
        actorId,
        caseEventId
      )
    );

    statements.push(
      db.prepare(`
        INSERT INTO identity_fingerprints (
          fingerprint_id,
          claim_id,
          key_version,
          fingerprint,
          normalization_version,
          created_at
        )
        SELECT
          ?,
          ?,
          ?,
          ?,
          ?,
          ?
        WHERE EXISTS (
          SELECT 1
          FROM identity_claims
          WHERE claim_id = ?
            AND claim_status = 'VERIFIED'
        )
      `).bind(
        fingerprintId,
        claimId,
        fingerprintData.keyVersion,
        fingerprintData.fingerprint,
        fingerprintData.normalizationVersion,
        occurredAt,
        claimId
      )
    );

    statements.push(
      db.prepare(`
        INSERT INTO identity_claim_slots (
          slot_id,
          claim_id,
          fingerprint_id,
          key_version,
          fingerprint,
          identity_type,
          issuer_scope,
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
          ?
        WHERE EXISTS (
          SELECT 1
          FROM identity_fingerprints
          WHERE fingerprint_id = ?
        )
      `).bind(
        slotId,
        claimId,
        fingerprintId,
        fingerprintData.keyVersion,
        fingerprintData.fingerprint,
        fingerprintData.identityType,
        fingerprintData.issuerScope,
        occurredAt,
        fingerprintId
      )
    );
  }

  // Verification history is append-only.
  statements.push(
    db.prepare(`
      INSERT INTO identity_verifications (
        verification_id,
        claim_id,
        verification_method,
        verification_status,
        attempt_count,
        verified_by,
        evidence_reference,
        created_at,
        completed_at
      )
      SELECT
        ?,
        ?,
        'METHOD_B_ADMIN_DOCUMENT_REVIEW',
        'SUCCESS',
        1,
        ?,
        NULL,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM identity_claims
        WHERE claim_id = ?
          AND individual_id = ?
          AND claim_status = 'VERIFIED'
      )
      AND EXISTS (
        SELECT 1
        FROM case_events
        WHERE event_id = ?
      )
    `).bind(
      verificationId,
      effectiveClaimId,
      actorId,
      occurredAt,
      occurredAt,
      effectiveClaimId,
      registration.individual_id,
      caseEventId
    )
  );

  statements.push(
    db.prepare(`
      INSERT INTO identity_claim_events (
        event_id,
        claim_id,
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
        'VERIFIED',
        ?,
        'VERIFIED',
        'ADMIN',
        ?,
        'METHOD_B_ADMIN_DOCUMENT_REVIEW',
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM identity_verifications
        WHERE verification_id = ?
          AND verification_status = 'SUCCESS'
      )
    `).bind(
      claimEventId,
      effectiveClaimId,
      useExistingClaim ? "VERIFIED" : null,
      actorId,
      eventData,
      requestId,
      occurredAt,
      verificationId
    )
  );

  // Link the verified identity claim to this Registration Case.
  statements.push(
    db.prepare(`
      INSERT INTO case_identity_claims (
        link_id,
        case_id,
        claim_id,
        individual_id,
        link_purpose,
        link_status,
        linked_at,
        created_by,
        updated_by,
        created_at,
        updated_at
      )
      SELECT
        ?,
        ?,
        ?,
        ?,
        'PRIMARY_IDENTITY',
        'ACTIVE',
        ?,
        ?,
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM identity_verifications
        WHERE verification_id = ?
          AND verification_status = 'SUCCESS'
      )
      AND EXISTS (
        SELECT 1
        FROM case_events
        WHERE event_id = ?
      )
    `).bind(
      linkId,
      id,
      effectiveClaimId,
      registration.individual_id,
      occurredAt,
      actorId,
      actorId,
      occurredAt,
      occurredAt,
      verificationId,
      caseEventId
    )
  );

  statements.push(
    db.prepare(`
      INSERT INTO case_identity_link_events (
        event_id,
        link_id,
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
        'LINKED',
        NULL,
        'ACTIVE',
        'ADMIN',
        ?,
        'METHOD_B_PRIMARY_IDENTITY',
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM case_identity_claims
        WHERE link_id = ?
          AND link_status = 'ACTIVE'
      )
    `).bind(
      linkEventId,
      linkId,
      id,
      actorId,
      eventData,
      requestId,
      occurredAt,
      linkId
    )
  );

  statements.push(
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
        FROM case_identity_link_events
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
      linkEventId
    )
  );

  statements.push(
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
          FROM case_identity_link_events
          WHERE event_id = ?
        )
    `).bind(
      transition.registrationStatus,
      occurredAt,
      actorId,
      id,
      linkEventId
    )
  );

  statements.push(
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
          FROM registration_cases
          WHERE case_id = ?
            AND registration_status = ?
        )
        AND EXISTS (
          SELECT 1
          FROM case_identity_link_events
          WHERE event_id = ?
        )
    `).bind(
      transition.workflowStage,
      occurredAt,
      id,
      id,
      transition.registrationStatus,
      linkEventId
    )
  );

  try {
    await db.batch(statements);
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      throw new AppError(
        "IDENTITY_DOCUMENT_ALREADY_CLAIMED",
        "Dokumen pengenalan ini telah digunakan atau tuntutan identiti bercanggah.",
        409
      );
    }

    throw error;
  }

  const finalState = await db.prepare(`
    SELECT
      c.registration_status,
      p.workflow_stage,
      ic.claim_status,
      iv.verification_status,
      l.link_status
    FROM registration_cases c
    JOIN registration_case_profiles p
      ON p.case_id = c.case_id
    JOIN case_identity_claims l
      ON l.case_id = c.case_id
     AND l.link_purpose = 'PRIMARY_IDENTITY'
     AND l.link_status = 'ACTIVE'
    JOIN identity_claims ic
      ON ic.claim_id = l.claim_id
    JOIN identity_verifications iv
      ON iv.claim_id = ic.claim_id
     AND iv.verification_id = ?
    WHERE c.case_id = ?
    LIMIT 1
  `).bind(verificationId, id).first();

  if (
    !finalState ||
    finalState.registration_status !== transition.registrationStatus ||
    finalState.workflow_stage !== transition.workflowStage ||
    finalState.claim_status !== "VERIFIED" ||
    finalState.verification_status !== "SUCCESS" ||
    finalState.link_status !== "ACTIVE"
  ) {
    throw new AppError(
      "IDENTITY_VERIFICATION_STATE_INVALID",
      "Rekod pengesahan identiti tidak dapat disahkan.",
      409
    );
  }

  return {
    success: true,
    caseId: id,
    registrationMethod: "METHOD_B",
    identityType: fingerprintData.identityType,
    issuerScope: fingerprintData.issuerScope,
    claimId: effectiveClaimId,
    verificationId,
    registrationStatus: transition.registrationStatus,
    workflowStage: transition.workflowStage,
    verifiedBy: actorId,
    verifierRole: actorType,
    verifiedAt: occurredAt
  };
}
