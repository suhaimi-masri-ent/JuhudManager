import {
  encryptValue,
  hashValue,
  normalizeDestination
} from "../../crypto.js";

export const DEFAULT_RETENTION_DAYS = 30;
export const RESERVATION_MINUTES = 15;
export const IDEMPOTENCY_HOURS = 24;

export function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

export function normalizeNationalId(value) {
  const normalized = String(value ?? "").trim().toUpperCase();

  if (!normalized || normalized.length > 100) {
    throw httpError("A valid National ID is required.", 400);
  }

  return normalized;
}

function normalizeFullName(value) {
  return String(value ?? "").trim().toUpperCase();
}

export function validateRegistrationInput({
  fullName,
  countryCode,
  nationalId,
  email,
  whatsapp
}) {
  if (
    typeof fullName !== "string" ||
    !fullName.trim() ||
    fullName.trim().length > 150
  ) {
    throw httpError("A valid full name is required.", 400);
  }

  if (
    typeof countryCode !== "string" ||
    !/^[A-Za-z]{2}$/.test(countryCode.trim())
  ) {
    throw httpError(
      "A valid two-letter issuing country code is required.",
      400
    );
  }

  normalizeNationalId(nationalId);

  try {
    normalizeDestination("EMAIL", email);
    normalizeDestination("WHATSAPP", whatsapp);
  } catch (error) {
    throw httpError(error.message, 400);
  }
}

export function requireRegistrationSecrets(env) {
  if (!env?.HMAC_SECRET || !env?.ENCRYPTION_KEY) {
    throw new Error(
      "Registration security secrets are not configured."
    );
  }
}

export function addSeconds(date, seconds) {
  return new Date(date.getTime() + seconds * 1000).toISOString();
}

export function addDays(date, days) {
  return addSeconds(date, days * 86400);
}

export function isUniqueConstraintError(error) {
  const message = String(error?.message ?? "");

  return (
    message.includes("UNIQUE constraint failed") ||
    message.includes("constraint failed") ||
    message.includes("SQLITE_CONSTRAINT")
  );
}

export async function getRetentionDays(db) {
  const row = await db.prepare(
    `SELECT setting_value
     FROM registration_lifecycle_settings
     WHERE setting_key = 'draft_retention_days'
     LIMIT 1`
  ).first();

  const value = Number(
    row?.setting_value ?? DEFAULT_RETENTION_DAYS
  );

  if (!Number.isInteger(value) || value < 1 || value > 365) {
    throw new Error(
      "Registration draft retention setting is invalid."
    );
  }

  return value;
}

export async function prepareDurableIdentity({
  env,
  userId,
  identityType,
  identityValue,
  countryCode
}) {
  const identityScope = identityType === "NATIONAL_ID"
    ? countryCode
    : "GLOBAL";

  const normalized = identityType === "NATIONAL_ID"
    ? normalizeNationalId(identityValue)
    : normalizeDestination("WHATSAPP", identityValue);

  const identityHash = await hashValue(
    env.HMAC_SECRET,
    `${identityType}:${identityScope}:${normalized}`
  );

  const encryptedValue = await encryptValue(
    env.ENCRYPTION_KEY,
    normalized
  );

  return {
    detailId: crypto.randomUUID(),
    userId,
    identityType,
    countryCode: identityType === "NATIONAL_ID"
      ? countryCode
      : null,
    identityScope,
    identityHash,
    encryptedValue
  };
}

export async function calculateRegistrationHashes({
  env,
  fullName,
  countryCode,
  nationalId,
  email,
  whatsapp
}) {
  const normalizedName = normalizeFullName(fullName);
  const normalizedCountry = countryCode.trim().toUpperCase();
  const normalizedNationalId = normalizeNationalId(nationalId);
  const normalizedEmail = normalizeDestination("EMAIL", email);
  const normalizedWhatsApp = normalizeDestination(
    "WHATSAPP",
    whatsapp
  );

  const [
    nationalIdHash,
    emailHash,
    whatsappHash
  ] = await Promise.all([
    hashValue(
      env.HMAC_SECRET,
      `NATIONAL_ID:${normalizedCountry}:${normalizedNationalId}`
    ),
    hashValue(
      env.HMAC_SECRET,
      `EMAIL:GLOBAL:${normalizedEmail}`
    ),
    hashValue(
      env.HMAC_SECRET,
      `WHATSAPP:GLOBAL:${normalizedWhatsApp}`
    )
  ]);

  return {
    normalizedName,
    normalizedCountry,
    normalizedNationalId,
    normalizedEmail,
    normalizedWhatsApp,
    nationalIdHash,
    emailHash,
    whatsappHash
  };
}

export async function findExactRegistrationDraft({
  db,
  hashes
}) {
  return db.prepare(
    `SELECT
       u.user_id,
       u.full_name,
       u.account_status,
       r.draft_expires_at,
       r.draft_expired_at,
       e.identity_id,
       e.verification_status AS email_status,
       e.expires_at AS email_expires_at,
       n.detail_id AS national_id_detail_id,
       w.detail_id AS whatsapp_detail_id
     FROM users u
     INNER JOIN user_registration_reviews r
       ON r.user_id = u.user_id
     INNER JOIN user_auth_identities e
       ON e.user_id = u.user_id
      AND e.identity_type = 'EMAIL'
      AND e.identity_scope = 'GLOBAL'
      AND e.identity_hash = ?4
     INNER JOIN user_registration_identity_details n
       ON n.user_id = u.user_id
      AND n.identity_type = 'NATIONAL_ID'
      AND n.identity_scope = ?2
      AND n.identity_hash = ?3
      AND n.identity_status = 'UNVERIFIED'
     INNER JOIN user_registration_identity_details w
       ON w.user_id = u.user_id
      AND w.identity_type = 'WHATSAPP'
      AND w.identity_scope = 'GLOBAL'
      AND w.identity_hash = ?5
      AND w.identity_status = 'UNVERIFIED'
     WHERE LOWER(TRIM(u.full_name)) = LOWER(TRIM(?1))
       AND u.account_status = 'DISABLED'
       AND u.email IS NULL
       AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
       AND r.draft_expired_at IS NULL
       AND (
         r.draft_expires_at IS NULL
         OR r.draft_expires_at > ?6
       )
       AND e.verification_status IN ('PENDING', 'EXPIRED')
       AND e.verified_at IS NULL
     LIMIT 1`
  ).bind(
    hashes.normalizedName,
    hashes.normalizedCountry,
    hashes.nationalIdHash,
    hashes.emailHash,
    hashes.whatsappHash,
    new Date().toISOString()
  ).first();
}

export function draftResponse({
  userId,
  identityId,
  emailStatus = "PENDING",
  emailExpiresAt,
  nationalIdDetailId,
  whatsappDetailId,
  resumed = false
}) {
  return {
    userId,
    accountStatus: "DISABLED",
    registrationStatus: "AWAITING_EMAIL_VERIFICATION",
    reservationMinutes: RESERVATION_MINUTES,
    identities: {
      ...(nationalIdDetailId ? {
        nationalId: {
          detailId: nationalIdDetailId,
          status: "UNVERIFIED",
          expiresAt: null
        }
      } : {}),
      email: {
        identityId,
        status: emailStatus,
        expiresAt: emailExpiresAt
      },
      ...(whatsappDetailId ? {
        whatsapp: {
          detailId: whatsappDetailId,
          status: "UNVERIFIED",
          expiresAt: null
        }
      } : {})
    },
    nextStep: "REQUEST_EMAIL_OTP",
    ...(resumed ? { resumed: true } : {})
  };
}

export async function findExistingEmailOwner(
  db,
  normalizedEmail
) {
  return db.prepare(
    `SELECT user_id
     FROM users
     WHERE email IS NOT NULL
       AND LOWER(TRIM(email)) = LOWER(TRIM(?1))
     LIMIT 1`
  ).bind(normalizedEmail).first();
}
