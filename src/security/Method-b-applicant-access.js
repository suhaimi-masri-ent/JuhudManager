
import { AppError } from "../core/errors.js";

function validateSecret(secret) {
  if (
    typeof secret !== "string" ||
    new TextEncoder().encode(secret).byteLength < 32
  ) {
    throw new AppError(
      "APPLICANT_ACCESS_CONFIGURATION_INVALID",
      "Konfigurasi akses pemohon tidak sah.",
      503
    );
  }
}

function validateToken(token) {
  return (
    typeof token === "string" &&
    /^aat_[a-f0-9]{64}$/i.test(token)
  );
}

async function hmac(secret, purpose, value) {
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
      `JUHUDMANAGER:${purpose}:${value}`
    )
  );

  return Array.from(new Uint8Array(signature))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

/*
 * Derive the same token for the same case and idempotency key.
 * The raw token is never stored in D1 or the idempotency response.
 */
export async function deriveMethodBApplicantAccessToken({
  caseId,
  idempotencyKey,
  secret
}) {
  validateSecret(secret);

  const tokenValue = await hmac(
    secret,
    "METHOD_B_APPLICANT_ACCESS_ISSUE",
    `${caseId}:${idempotencyKey}`
  );

  return `aat_${tokenValue}`;
}

export async function digestMethodBApplicantAccessToken({
  token,
  secret
}) {
  validateSecret(secret);

  if (!validateToken(token)) {
    throw new AppError(
      "APPLICANT_ACCESS_TOKEN_INVALID",
      "Akses pemohon tidak sah.",
      403
    );
  }

  return hmac(
    secret,
    "METHOD_B_APPLICANT_ACCESS_DIGEST",
    token
  );
}

export async function requireMethodBApplicantAccess({
  db,
  caseId,
  token,
  secret
}) {
  validateSecret(secret);

  if (!validateToken(token)) {
    throw new AppError(
      "APPLICANT_ACCESS_TOKEN_REQUIRED",
      "Token akses pemohon diperlukan.",
      403
    );
  }

  const digest = await digestMethodBApplicantAccessToken({
    token,
    secret
  });

  const record = await db.prepare(`
    SELECT
      t.case_id,
      t.token_digest
    FROM method_b_applicant_access_tokens t
    JOIN registration_case_profiles p
      ON p.case_id = t.case_id
    WHERE t.case_id = ?
      AND p.registration_method = 'METHOD_B'
      AND t.revoked_at IS NULL
    LIMIT 1
  `).bind(caseId).first();

  if (!record || record.token_digest !== digest) {
    throw new AppError(
      "APPLICANT_ACCESS_TOKEN_INVALID",
      "Token akses pemohon tidak sah atau telah dibatalkan.",
      403
    );
  }

  return true;
}

export async function revokeMethodBApplicantAccess({
  db,
  caseId,
  now = new Date(),
  reason = "ACCOUNT_ACTIVATED"
}) {
  await db.prepare(`
    UPDATE method_b_applicant_access_tokens
    SET
      revoked_at = ?,
      revocation_reason = ?
    WHERE case_id = ?
      AND revoked_at IS NULL
  `).bind(
    new Date(now).toISOString(),
    reason,
    caseId
  ).run();
}
