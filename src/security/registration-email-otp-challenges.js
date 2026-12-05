
import { AppError } from "../core/errors.js";
import {
  createLoginEmailFingerprints,
  normalizeLoginEmail
} from "./identity-fingerprint.js";

import {
  OTP_TTL_MINUTES,
  RESEND_DELAY_SECONDS,
  applyRequestRateLimit,
  createOtpDigest,
  id,
  loadEligibleCase,
  randomOtp,
  timestamp,
  validateDb,
  validateIp,
  validateSecret
} from "./registration-email-otp-shared.js";

import { getOrCreateEmailClaim } from "./registration-email-otp-claims.js";

import {
  requireMethodBApplicantAccess
} from "./method-b-applicant-access.js";

export async function requestRegistrationEmailOtp({
  db,
  caseId,
  email,
  clientIp,
  keyRing,
  otpHmacSecret,
  rateLimitHmacSecret,
  applicantAccessToken = null,
  applicantAccessTokenHmacSecret = null,
  sendEmail,
  requestId = null,
  now = new Date()
}) {
  validateDb(db);
  validateSecret(otpHmacSecret, "Registration OTP HMAC secret");
  validateSecret(rateLimitHmacSecret, "Registration OTP rate-limit secret");

  if (typeof sendEmail !== "function") {
    throw new TypeError("Registration OTP email sender is required.");
  }

  const idCase = typeof caseId === "string" ? caseId.trim() : "";

  if (!idCase) {
    throw new AppError(
      "CASE_ID_REQUIRED",
      "Case ID diperlukan.",
      400
    );
  }

  const registration = await loadEligibleCase(
    db,
    idCase,
    now
  );

  if (registration.registration_method === "METHOD_B") {
    await requireMethodBApplicantAccess({
      db,
      caseId: idCase,
      token: applicantAccessToken,
      secret: applicantAccessTokenHmacSecret
    });
  }

  const ip = validateIp(clientIp);
  const normalizedEmail = normalizeLoginEmail(email);

  const allowed = await applyRequestRateLimit({
    db,
    email: normalizedEmail,
    ip,
    secret: rateLimitHmacSecret,
    now
  });

  if (!allowed) {
    throw new AppError(
      "REGISTRATION_OTP_RATE_LIMITED",
      "Terlalu banyak permintaan. Cuba semula kemudian.",
      429
    );
  }

  const fingerprints = await createLoginEmailFingerprints(
    normalizedEmail,
    keyRing,
    { issuerScope: "GLOBAL" }
  );

  const claimId = await getOrCreateEmailClaim({
    db,
    registration,
    fingerprints,
    now,
    requestId,
    linkPurpose:
      registration.registration_method === "METHOD_B"
        ? "CONTACT"
        : "PRIMARY_IDENTITY"
  });

  const previous = await db.prepare(`
    SELECT challenge_id, issued_at, resend_after
    FROM registration_email_otp_challenges
    WHERE case_id = ?
    ORDER BY issued_at DESC
    LIMIT 1
  `).bind(idCase).first();

  if (
    previous &&
    new Date(previous.resend_after).getTime() >
      new Date(now).getTime()
  ) {
    throw new AppError(
      "REGISTRATION_OTP_RESEND_TOO_SOON",
      "Sila tunggu sekurang-kurangnya 60 saat sebelum meminta kod baharu.",
      429
    );
  }

  const issuedAt = timestamp(now);

  const expiresAt = new Date(
    new Date(now).getTime() + OTP_TTL_MINUTES * 60 * 1000
  ).toISOString();

  const resendAfter = new Date(
    new Date(now).getTime() + RESEND_DELAY_SECONDS * 1000
  ).toISOString();

  const challengeId = id();
  const otp = randomOtp();
  const digest = await createOtpDigest(otp, otpHmacSecret);

  const statements = [];

  if (previous) {
    statements.push(
      db.prepare(`
        UPDATE registration_email_otp_challenges
        SET invalidated_at = ?,
            invalidation_reason = 'REPLACED_BY_NEW_REQUEST'
        WHERE challenge_id = ?
          AND consumed_at IS NULL
          AND invalidated_at IS NULL
      `).bind(issuedAt, previous.challenge_id)
    );
  }

  statements.push(
    db.prepare(`
      INSERT INTO registration_email_otp_challenges (
        challenge_id,
        case_id,
        claim_id,
        otp_digest,
        issued_at,
        expires_at,
        resend_after
      )
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(
      challengeId,
      idCase,
      claimId,
      digest,
      issuedAt,
      expiresAt,
      resendAfter
    )
  );

  await db.batch(statements);

  try {
    await sendEmail({
      to: normalizedEmail,
      otp,
      expiresInMinutes: OTP_TTL_MINUTES,
      challengeId,
      claimId
    });
  } catch {
    const failedAt = timestamp(new Date());

    await db.prepare(`
      UPDATE registration_email_otp_challenges
      SET delivery_status = 'FAILED',
          invalidated_at = ?,
          invalidation_reason = 'EMAIL_DELIVERY_FAILED'
      WHERE challenge_id = ?
        AND consumed_at IS NULL
        AND invalidated_at IS NULL
    `).bind(failedAt, challengeId).run();

    throw new AppError(
      "REGISTRATION_OTP_DELIVERY_FAILED",
      "E-mel pengesahan tidak dapat dihantar. Sila cuba semula kemudian.",
      503
    );
  }

  const sentResult = await db.prepare(`
    UPDATE registration_email_otp_challenges
    SET delivery_status = 'SENT'
    WHERE challenge_id = ?
      AND delivery_status = 'PENDING'
      AND consumed_at IS NULL
      AND invalidated_at IS NULL
  `).bind(challengeId).run();

  if (Number(sentResult?.meta?.changes ?? 0) !== 1) {
    throw new AppError(
      "REGISTRATION_OTP_DELIVERY_STATE_CONFLICT",
      "Status penghantaran kod pengesahan tidak dapat disahkan. Sila semak e-mel sebelum meminta kod baharu.",
      409
    );
  }

  return {
    success: true,
    caseId: idCase,
    message: "Kod pengesahan telah dihantar.",
    expiresInMinutes: OTP_TTL_MINUTES,
    resendAfterSeconds: RESEND_DELAY_SECONDS
  };
}
