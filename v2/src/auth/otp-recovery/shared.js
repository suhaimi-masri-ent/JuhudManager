
import {
  decryptValue,
  hashValue
} from "../crypto.js";

import {
  calculateEmailHashes,
  httpError,
  normalizeEmail,
  requireOtpSecrets
} from "../otp-common.js";

export const OTP_LIFETIME_SECONDS = 5 * 60;
export const OTP_RESEND_SECONDS = 60;
export const OTP_MAX_ATTEMPTS = 5;
export const RATE_WINDOW_SECONDS = 15 * 60;
export const RATE_MAX_REQUESTS = 5;
export const RECOVERY_GRANT_SECONDS = 10 * 60;
export const EMAIL_RESERVATION_SECONDS = 15 * 60;

export const GENERIC_REQUEST_RESPONSE = {
  requested: true,
  message:
    "If an eligible registration exists for this email, recovery instructions will be sent to its original email address."
};

export function maskEmail(value) {
  const [local, domain] = String(value).split("@");

  if (!local || !domain) return "********";

  const visibleLocal = local.length <= 2
    ? local.slice(0, 1)
    : local.slice(0, 2);

  const domainParts = domain.split(".");
  const domainName = domainParts.shift() ?? "";
  const suffix = domainParts.length
    ? `.${domainParts.join(".")}`
    : "";

  const visibleDomain = domainName.length
    ? domainName.slice(0, 1)
    : "";

  return `${visibleLocal}***@${visibleDomain}***${suffix}`;
}

export function maskName(value) {
  const words = String(value ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (!words.length) return null;

  return words
    .map(word => `${word.slice(0, 1)}***`)
    .join(" ");
}

export function randomGrantToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function requireRecoveryEnvironment(env) {
  requireOtpSecrets(env);

  if (!env.ENCRYPTION_KEY) {
    throw new Error("Encryption secret is not configured.");
  }

  if (
    !env.OTP_DELIVERY ||
    typeof env.OTP_DELIVERY.send !== "function"
  ) {
    throw httpError(
      "OTP delivery provider is not configured.",
      503
    );
  }
}

export async function findEligibleRecoveryClaim({
  db,
  env,
  normalizedEmail,
  currentTime
}) {
  const { identityHash } = await calculateEmailHashes(
    env,
    normalizedEmail
  );

  return db.prepare(
    `SELECT
       c.claim_id,
       c.user_id,
       c.identity_id,
       c.email_hash,
       i.encrypted_value,
       i.verification_status,
       i.expires_at AS identity_expires_at,
       u.full_name,
       r.registration_status,
       r.draft_expires_at
     FROM registration_draft_email_claims c
     INNER JOIN user_auth_identities i
       ON i.identity_id = c.identity_id
      AND i.user_id = c.user_id
     INNER JOIN users u
       ON u.user_id = c.user_id
     INNER JOIN user_registration_reviews r
       ON r.user_id = c.user_id
     WHERE c.email_hash = ?1
       AND c.claim_status = 'ACTIVE'
       AND c.expires_at > ?2
       AND i.identity_type = 'EMAIL'
       AND i.identity_scope = 'GLOBAL'
       AND i.identity_hash = ?1
       AND i.verification_status IN ('PENDING', 'EXPIRED')
       AND i.verified_at IS NULL
       AND u.account_status = 'DISABLED'
       AND u.email IS NULL
       AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
       AND r.draft_expired_at IS NULL
       AND r.draft_expires_at > ?2
     LIMIT 1`
  ).bind(
    identityHash,
    currentTime
  ).first();
}

export {
  decryptValue,
  hashValue,
  calculateEmailHashes,
  httpError,
  normalizeEmail,
  requireOtpSecrets
};
