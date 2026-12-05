
import { AppError } from "../core/errors.js";

import {
  MAX_ATTEMPTS,
  applyConfirmationRateLimit,
  constantTimeEqual,
  createJourneyAccessDigest,
  createOtpDigest,
  id,
  loadEligibleCase,
  randomJourneyAccessToken,
  timestamp,
  validateDb,
  validateIp,
  validateSecret
} from "./registration-email-otp-shared.js";

import {
  requireMethodBApplicantAccess
} from "./method-b-applicant-access.js";

export async function confirmRegistrationEmailOtp({
  db,
  caseId,
  otp,
  clientIp,
  otpHmacSecret,
  rateLimitHmacSecret,
  applicantAccessToken = null,
  applicantAccessTokenHmacSecret = null,
  requestId = null,
  now = new Date(),
  journeyAccessHmacSecret = null
}) {
  validateDb(db);
  validateSecret(otpHmacSecret, "Registration OTP HMAC secret");
  validateSecret(rateLimitHmacSecret, "Registration OTP rate-limit secret");

  const idCase = typeof caseId === "string" ? caseId.trim() : "";

  if (!idCase) {
    throw new AppError(
      "CASE_ID_REQUIRED",
      "Case ID diperlukan.",
      400
    );
  }

  if (typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
    throw new AppError(
      "INVALID_REGISTRATION_OTP",
      "Kod pengesahan tidak sah.",
      400
    );
  }

  const registration = await loadEligibleCase(db, idCase, now);
  const isMethodB = registration.registration_method === "METHOD_B";

  if (isMethodB) {
    await requireMethodBApplicantAccess({
      db,
      caseId: idCase,
      token: applicantAccessToken,
      secret: applicantAccessTokenHmacSecret
    });
  }

  const ip = validateIp(clientIp);

  const challenge = await db.prepare(`
    SELECT
      challenge_id,
      claim_id,
      otp_digest,
      issued_at,
      expires_at,
      attempt_count,
      delivery_status,
      consumed_at,
      invalidated_at
    FROM registration_email_otp_challenges
    WHERE case_id = ?
    ORDER BY issued_at DESC
    LIMIT 1
  `).bind(idCase).first();

  if (!challenge) {
    throw new AppError(
      "REGISTRATION_OTP_NOT_FOUND",
      "Kod pengesahan tidak ditemui atau telah tamat tempoh.",
      400
    );
  }

  const rateAllowed = await applyConfirmationRateLimit({
    db,
    challengeId: challenge.challenge_id,
    ip,
    secret: rateLimitHmacSecret,
    now
  });

  if (!rateAllowed) {
    throw new AppError(
      "REGISTRATION_OTP_RATE_LIMITED",
      "Terlalu banyak percubaan. Cuba semula kemudian.",
      429
    );
  }

  if (
    challenge.consumed_at ||
    challenge.invalidated_at ||
    challenge.delivery_status !== "SENT" ||
    new Date(challenge.expires_at).getTime() <=
      new Date(now).getTime() ||
    challenge.attempt_count >= MAX_ATTEMPTS
  ) {
    throw new AppError(
      "REGISTRATION_OTP_NOT_VALID",
      "Kod pengesahan tidak sah atau telah tamat tempoh.",
      400
    );
  }

  const suppliedDigest = await createOtpDigest(
    otp,
    otpHmacSecret
  );

  if (!constantTimeEqual(suppliedDigest, challenge.otp_digest)) {
    const failedAt = timestamp(now);

    await db.prepare(`
      UPDATE registration_email_otp_challenges
      SET
        attempt_count = attempt_count + 1,
        invalidated_at = CASE
          WHEN attempt_count + 1 >= ?
          THEN ?
          ELSE invalidated_at
        END,
        invalidation_reason = CASE
          WHEN attempt_count + 1 >= ?
          THEN 'MAXIMUM_ATTEMPTS_REACHED'
          ELSE invalidation_reason
        END
      WHERE challenge_id = ?
        AND consumed_at IS NULL
        AND invalidated_at IS NULL
        AND attempt_count < ?
    `).bind(
      MAX_ATTEMPTS,
      failedAt,
      MAX_ATTEMPTS,
      challenge.challenge_id,
      MAX_ATTEMPTS
    ).run();

    throw new AppError(
      "REGISTRATION_OTP_INCORRECT",
      "Kod pengesahan tidak tepat.",
      400
    );
  }

  if (!isMethodB) {
    validateSecret(
      journeyAccessHmacSecret,
      "Registration journey access HMAC secret"
    );
  }

  const verifiedAt = timestamp(now);
  const attemptId = id();

  const verificationId = id();
  const claimEventId = id();
  const caseEventId = id();
  const auditEventId = id();

  const registrationMethod = isMethodB ? "METHOD_B" : "METHOD_A";
  const eventData = JSON.stringify({
    registrationMethod,
    verificationMethod: "EMAIL_OTP",
    verificationId,
    linkPurpose: isMethodB ? "CONTACT" : "PRIMARY_IDENTITY"
  });

  let journeyAccess = null;

  if (!isMethodB) {
    journeyAccess = {
      accessTokenId: id(),
      token: randomJourneyAccessToken()
    };

    journeyAccess.digest = await createJourneyAccessDigest(
      journeyAccess.token,
      journeyAccessHmacSecret
    );

    journeyAccess.expiresAt = new Date(
      new Date(verifiedAt).getTime() +
        30 * 24 * 60 * 60 * 1000
    ).toISOString();
  }

  const statements = [
    db.prepare(`
      UPDATE registration_email_otp_challenges
      SET consumed_at = ?,
          consumed_request_id = ?
      WHERE challenge_id = ?
        AND case_id = ?
        AND consumed_at IS NULL
        AND invalidated_at IS NULL
        AND delivery_status = 'SENT'
        AND attempt_count < ?
        AND expires_at > ?
        AND EXISTS (
          SELECT 1
          FROM identity_claims
          WHERE claim_id = ?
            AND claim_status = 'RESERVED'
            AND expires_at > ?
        )
    `).bind(
      verifiedAt,
      attemptId,
      challenge.challenge_id,
      idCase,
      MAX_ATTEMPTS,
      verifiedAt,
      challenge.claim_id,
      verifiedAt
    ),

    db.prepare(`
      UPDATE identity_claims
      SET claim_status = 'VERIFIED',
          verified_at = ?,
          updated_at = ?,
          updated_by = 'registration-email-verification'
      WHERE claim_id = ?
        AND claim_status = 'RESERVED'
        AND expires_at > ?
        AND EXISTS (
          SELECT 1
          FROM registration_email_otp_challenges
          WHERE challenge_id = ?
            AND consumed_request_id = ?
        )
    `).bind(
      verifiedAt,
      verifiedAt,
      challenge.claim_id,
      verifiedAt,
      challenge.challenge_id,
      attemptId
    ),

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
        'EMAIL_OTP',
        'SUCCESS',
        ?,
        'registration-email-verification',
        ?,
        ?,
        ?
      WHERE EXISTS (
        SELECT 1
        FROM identity_claims
        WHERE claim_id = ?
          AND claim_status = 'VERIFIED'
          AND verified_at = ?
      )
      AND EXISTS (
        SELECT 1
        FROM registration_email_otp_challenges
        WHERE challenge_id = ?
          AND consumed_request_id = ?
      )
    `).bind(
      verificationId,
      challenge.claim_id,
      challenge.attempt_count,
      `CASE:${idCase}`,
      verifiedAt,
      verifiedAt,
      challenge.claim_id,
      verifiedAt,
      challenge.challenge_id,
      attemptId
    ),

    db.prepare(`
      INSERT INTO identity_claim_events (
        event_id,
        claim_id,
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
        'EMAIL_VERIFIED',
        'RESERVED',
        'VERIFIED',
        'APPLICANT',
        'registration-email-verification',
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
      challenge.claim_id,
      eventData,
      requestId,
      verifiedAt,
      verificationId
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
      SELECT
        ?,
        ?,
        '${isMethodB ? "METHOD_B_CONTACT_EMAIL_VERIFIED" : "METHOD_A_EMAIL_VERIFIED"}',
        '${isMethodB ? "APPROVED" : "EMAIL_VERIFICATION_PENDING"}',
        '${isMethodB ? "APPROVED" : "SUBMITTED"}',
        'APPLICANT',
        'registration-email-verification',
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
        FROM registration_cases
        WHERE case_id = ?
          AND registration_status = '${isMethodB ? "APPROVED" : "EMAIL_VERIFICATION_PENDING"}'
      )
      AND EXISTS (
        SELECT 1
        FROM registration_case_profiles
        WHERE case_id = ?
          AND registration_method = '${registrationMethod}'
          AND workflow_stage = '${isMethodB ? "APPROVED" : "AWAITING_EMAIL_VERIFICATION"}'
      )
    `).bind(
      caseEventId,
      idCase,
      eventData,
      requestId,
      verifiedAt,
      verificationId,
      idCase,
      idCase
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
        '${isMethodB ? "METHOD_B_CONTACT_EMAIL_VERIFIED" : "METHOD_A_EMAIL_VERIFIED"}',
        'SUCCESS',
        'APPLICANT',
        'registration-email-verification',
        'REGISTRATION_CASE',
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
    `).bind(
      auditEventId,
      idCase,
      requestId,
      eventData,
      verifiedAt,
      verificationId
    )
  ];

  if (!isMethodB) {
    statements.push(
      db.prepare(`
        UPDATE registration_cases
        SET registration_status = 'SUBMITTED',
            updated_at = ?,
            updated_by = 'registration-email-verification'
        WHERE case_id = ?
          AND registration_status = 'EMAIL_VERIFICATION_PENDING'
          AND EXISTS (
            SELECT 1
            FROM identity_verifications
            WHERE verification_id = ?
              AND verification_status = 'SUCCESS'
          )
      `).bind(
        verifiedAt,
        idCase,
        verificationId
      ),

      db.prepare(`
        UPDATE registration_case_profiles
        SET workflow_stage = 'PENDING_REVIEW',
            updated_at = ?
        WHERE case_id = ?
          AND registration_method = 'METHOD_A'
          AND workflow_stage = 'AWAITING_EMAIL_VERIFICATION'
          AND EXISTS (
            SELECT 1
            FROM registration_cases
            WHERE case_id = ?
              AND registration_status = 'SUBMITTED'
          )
          AND EXISTS (
            SELECT 1
            FROM identity_verifications
            WHERE verification_id = ?
              AND verification_status = 'SUCCESS'
          )
      `).bind(
        verifiedAt,
        idCase,
        idCase,
        verificationId
      )
    );
  }

  if (!isMethodB) {
    statements.push(
      db.prepare(`
        INSERT INTO registration_journey_access_tokens (
          access_token_id,
          case_id,
          token_digest,
          issued_at,
          expires_at
        )
        SELECT ?, ?, ?, ?, ?
        WHERE EXISTS (
          SELECT 1
          FROM identity_verifications
          WHERE verification_id = ?
            AND claim_id = ?
            AND verification_status = 'SUCCESS'
        )
        AND EXISTS (
          SELECT 1
          FROM registration_email_otp_challenges
          WHERE challenge_id = ?
            AND consumed_request_id = ?
        )
        AND EXISTS (
          SELECT 1
          FROM registration_cases c
          JOIN registration_case_profiles p
            ON p.case_id = c.case_id
          WHERE c.case_id = ?
            AND c.registration_status = 'SUBMITTED'
            AND p.registration_method = 'METHOD_A'
            AND p.workflow_stage = 'PENDING_REVIEW'
        )
      `).bind(
        journeyAccess.accessTokenId,
        idCase,
        journeyAccess.digest,
        verifiedAt,
        journeyAccess.expiresAt,
        verificationId,
        challenge.claim_id,
        challenge.challenge_id,
        attemptId,
        idCase
      )
    );
  }

  await db.batch(statements);

  const finalState = await db.prepare(`
    SELECT
      c.registration_status,
      p.workflow_stage,
      ic.claim_status,
      (
        SELECT COUNT(*)
        FROM registration_journey_access_tokens
        WHERE access_token_id = ?
          AND case_id = ?
          AND token_digest = ?
          AND expires_at > ?
      ) AS journey_access_created
    FROM registration_cases c
    JOIN registration_case_profiles p
      ON p.case_id = c.case_id
    JOIN identity_claims ic
      ON ic.claim_id = ?
    WHERE c.case_id = ?
    LIMIT 1
  `).bind(
    journeyAccess?.accessTokenId ?? null,
    idCase,
    journeyAccess?.digest ?? null,
    verifiedAt,
    challenge.claim_id,
    idCase
  ).first();

  const expectedStatus = isMethodB ? "APPROVED" : "SUBMITTED";
  const expectedWorkflow = isMethodB ? "APPROVED" : "PENDING_REVIEW";
  const expectedJourneyTokens = isMethodB ? 0 : 1;

  if (
    !finalState ||
    finalState.registration_status !== expectedStatus ||
    finalState.workflow_stage !== expectedWorkflow ||
    finalState.claim_status !== "VERIFIED" ||
    Number(finalState.journey_access_created) !== expectedJourneyTokens
  ) {
    throw new AppError(
      "REGISTRATION_OTP_VERIFICATION_CONFLICT",
      "Pengesahan tidak dapat diselesaikan. Pendaftaran mungkin telah diproses.",
      409
    );
  }

  return {
    success: true,
    caseId: idCase,
    registrationMethod,
    registrationStatus: expectedStatus,
    workflowStage: expectedWorkflow,
    identityStatus: "VERIFIED",
    emailStatus: "VERIFIED",
    emailLinkPurpose: isMethodB ? "CONTACT" : "PRIMARY_IDENTITY",
    nextAction: isMethodB ? "ACCOUNT_ACTIVATION" : "AWAIT_ADMIN_REVIEW",
    ...(journeyAccess ? {
      journeyAccessToken: journeyAccess.token,
      journeyAccessExpiresAt: journeyAccess.expiresAt
    } : {})
  };
}
