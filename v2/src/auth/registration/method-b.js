
import {
  encryptValue,
  hashValue
} from "../crypto.js";

import {
  hashPassword,
  validatePassword
} from "../password.js";

import {
  addDays,
  addSeconds,
  getRetentionDays,
  httpError,
  isUniqueConstraintError,
  normalizeNationalId,
  normalizeRegistrationName,
  prepareDurableIdentity,
  requireRegistrationSecrets
} from "./shared/shared.js";

import {
  findIdempotencyRecord,
  removeExpiredIdempotencyRecord
} from "./idempotency.js";

import {
  IDEMPOTENCY_HOURS
} from "./shared/shared.js";

function normalizeCountryCode(value, fieldName) {
  if (
    typeof value !== "string" ||
    !/^[A-Za-z]{2}$/.test(value.trim())
  ) {
    throw httpError(
      `A valid two-letter ${fieldName} is required.`,
      400
    );
  }

  return value.trim().toUpperCase();
}

async function requireActiveRegistrationCountry(db, countryId) {
  const country = await db.prepare(
    `SELECT country_id
     FROM countries
     WHERE country_id = ?1
       AND country_status = 'ACTIVE'
     LIMIT 1`
  ).bind(countryId).first();

  if (!country) {
    throw httpError(
      "The selected registration country is unavailable.",
      400
    );
  }

  return country.country_id;
}

async function createMethodBFingerprint({
  env,
  fullName,
  issuerCountryCode,
  registrationCountryId,
  nationalIdHash,
  password
}) {
  const passwordFingerprint = await hashValue(
    env.HMAC_SECRET,
    `METHOD_B_PASSWORD:v1:${password}`
  );

  return hashValue(
    env.HMAC_SECRET,
    [
      "REGISTRATION_METHOD_B:v1",
      fullName,
      issuerCountryCode,
      registrationCountryId,
      nationalIdHash,
      passwordFingerprint
    ].join("|")
  );
}

async function getMethodBDraftByUserId(db, userId) {
  return db.prepare(
    `SELECT
       u.user_id,
       r.registration_status,
       r.registration_method,
       r.registration_country_id,
       r.draft_expires_at,
       r.draft_expired_at,
       i.identity_id,
       i.verification_status,
       i.expires_at AS identity_expires_at
     FROM users u
     INNER JOIN user_registration_reviews r
       ON r.user_id = u.user_id
     INNER JOIN user_auth_identities i
       ON i.user_id = u.user_id
      AND i.identity_type = 'NATIONAL_ID'
     WHERE u.user_id = ?1
       AND u.account_status = 'DISABLED'
       AND u.email IS NULL
       AND r.registration_method = 'METHOD_B'
       AND r.registration_status = 'AWAITING_ADMIN_VERIFICATION'
       AND r.draft_expired_at IS NULL
       AND (
         r.draft_expires_at IS NULL
         OR r.draft_expires_at > ?2
       )
     LIMIT 1`
  ).bind(
    userId,
    new Date().toISOString()
  ).first();
}

function methodBDraftResponse({
  userId,
  identityId,
  identityStatus = "PENDING",
  identityExpiresAt,
  registrationCountryId,
  resumed = false
}) {
  return {
    userId,
    registrationMethod: "METHOD_B",
    registrationCountryId,
    accountStatus: "DISABLED",
    registrationStatus: "AWAITING_ADMIN_VERIFICATION",
    identities: {
      nationalId: {
        identityId,
        status: identityStatus,
        expiresAt: identityExpiresAt ?? null,
        verificationMethod: "ADMIN_MANUAL"
      }
    },
    nextStep: "WAIT_FOR_ADMIN_ID_VERIFICATION",
    ...(resumed ? { resumed: true } : {})
  };
}

async function findIdempotentMethodBDraft({
  db,
  keyHash,
  fingerprintHash
}) {
  const previous = await findIdempotencyRecord(
    db,
    keyHash
  );

  if (!previous) {
    return null;
  }

  if (
    previous.request_fingerprint_hash !== fingerprintHash
  ) {
    throw httpError(
      "This Idempotency-Key was already used for different registration details.",
      409
    );
  }

  const draft = await getMethodBDraftByUserId(
    db,
    previous.user_id
  );

  if (!draft) {
    throw httpError(
      "The original Method B registration can no longer be resumed.",
      409
    );
  }

  return methodBDraftResponse({
    userId: draft.user_id,
    identityId: draft.identity_id,
    identityStatus: draft.verification_status,
    identityExpiresAt: draft.identity_expires_at,
    registrationCountryId: draft.registration_country_id,
    resumed: true
  });
}

export async function createMethodBRegistrationDraft({
  db,
  env,
  fullName,
  nationalIdCountryCode,
  registrationCountryId,
  nationalId,
  password,
  idempotencyKey
}) {
  if (!db || typeof db.prepare !== "function") {
    throw new Error("D1 database binding is unavailable.");
  }

  requireRegistrationSecrets(env);

  const normalizedName = normalizeRegistrationName(fullName);
  const issuerCountryCode = normalizeCountryCode(
    nationalIdCountryCode,
    "National ID issuing country code"
  );
  const requestedRegistrationCountry = normalizeCountryCode(
    registrationCountryId,
    "registration country"
  );
  const normalizedNationalId = normalizeNationalId(nationalId);

  validatePassword(password);

  if (
    typeof idempotencyKey !== "string" ||
    idempotencyKey.length < 16 ||
    idempotencyKey.length > 200 ||
    !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey)
  ) {
    throw httpError(
      "A valid Idempotency-Key is required.",
      400
    );
  }

  const registrationCountry = await requireActiveRegistrationCountry(
    db,
    requestedRegistrationCountry
  );

  const nationalIdHash = await hashValue(
    env.HMAC_SECRET,
    `NATIONAL_ID:${issuerCountryCode}:${normalizedNationalId}`
  );

  const fingerprintHash = await createMethodBFingerprint({
    env,
    fullName: normalizedName,
    issuerCountryCode,
    registrationCountryId: registrationCountry,
    nationalIdHash,
    password
  });

  const keyHash = await hashValue(
    env.HMAC_SECRET,
    `REGISTRATION_IDEMPOTENCY:v1:${idempotencyKey}`
  );

  const now = new Date();
  const nowIso = now.toISOString();

  await removeExpiredIdempotencyRecord({
    db,
    keyHash,
    nowIso
  });

  const previousDraft = await findIdempotentMethodBDraft({
    db,
    keyHash,
    fingerprintHash
  });

  if (previousDraft) {
    return previousDraft;
  }

  const existingIdentity = await db.prepare(
    `SELECT user_id
     FROM user_registration_identity_details
     WHERE identity_type = 'NATIONAL_ID'
       AND identity_scope = ?1
       AND identity_hash = ?2
       AND identity_status IN ('UNVERIFIED', 'VERIFIED')
     LIMIT 1`
  ).bind(
    issuerCountryCode,
    nationalIdHash
  ).first();

  if (existingIdentity) {
    throw httpError(
      "This National ID is already registered or reserved.",
      409
    );
  }

  const retentionDays = await getRetentionDays(db);
  const draftExpiresAt = addDays(now, retentionDays);
  const identityExpiresAt = addSeconds(
    now,
    retentionDays * 86400
  );

  const userId = crypto.randomUUID();
  const identityId = crypto.randomUUID();
  const credentialId = crypto.randomUUID();
  const detailId = crypto.randomUUID();
  const idempotencyId = crypto.randomUUID();
  const idempotencyExpiresAt = addSeconds(
    now,
    IDEMPOTENCY_HOURS * 3600
  );

  const durableIdentity = await prepareDurableIdentity({
    env,
    userId,
    identityType: "NATIONAL_ID",
    identityValue: normalizedNationalId,
    countryCode: issuerCountryCode
  });

  const passwordHash = await hashPassword(password);

  const statements = [
    db.prepare(
      `INSERT INTO users (
         user_id,
         full_name,
         email,
         account_status
       )
       VALUES (?1, ?2, NULL, 'DISABLED')`
    ).bind(
      userId,
      normalizedName
    ),

    db.prepare(
      `INSERT INTO user_registration_identity_details (
         detail_id,
         user_id,
         identity_type,
         country_code,
         identity_scope,
         identity_hash,
         hash_key_version,
         encrypted_value,
         identity_status
       )
       VALUES (
         ?1,
         ?2,
         'NATIONAL_ID',
         ?3,
         ?4,
         ?5,
         1,
         ?6,
         'UNVERIFIED'
       )`
    ).bind(
      detailId,
      userId,
      durableIdentity.countryCode,
      durableIdentity.identityScope,
      durableIdentity.identityHash,
      durableIdentity.encryptedValue
    ),

    db.prepare(
      `INSERT INTO user_auth_identities (
         identity_id,
         user_id,
         identity_type,
         country_code,
         identity_scope,
         identity_hash,
         hash_key_version,
         encrypted_value,
         verification_status,
         expires_at,
         created_at,
         updated_at
       )
       VALUES (
         ?1,
         ?2,
         'NATIONAL_ID',
         ?3,
         ?4,
         ?5,
         1,
         ?6,
         'PENDING',
         ?7,
         ?8,
         ?8
       )`
    ).bind(
      identityId,
      userId,
      issuerCountryCode,
      issuerCountryCode,
      nationalIdHash,
      await encryptValue(
        env.ENCRYPTION_KEY,
        normalizedNationalId
      ),
      identityExpiresAt,
      nowIso
    ),

    db.prepare(
      `INSERT INTO user_credentials (
         credential_id,
         user_id,
         credential_type,
         password_hash,
         created_at,
         updated_at
       )
       VALUES (
         ?1,
         ?2,
         'PASSWORD',
         ?3,
         ?4,
         ?4
       )`
    ).bind(
      credentialId,
      userId,
      passwordHash,
      nowIso
    ),

    db.prepare(
      `INSERT INTO user_registration_reviews (
         user_id,
         registration_status,
         registration_method,
         registration_country_id,
         draft_expires_at,
         retention_started_at
       )
       VALUES (
         ?1,
         'AWAITING_ADMIN_VERIFICATION',
         'METHOD_B',
         ?2,
         ?3,
         ?4
       )`
    ).bind(
      userId,
      registrationCountry,
      draftExpiresAt,
      nowIso
    ),

    db.prepare(
      `INSERT INTO registration_start_idempotency (
         idempotency_id,
         idempotency_key_hash,
         request_fingerprint_hash,
         user_id,
         created_at,
         expires_at
       )
       VALUES (?1, ?2, ?3, ?4, ?5, ?6)`
    ).bind(
      idempotencyId,
      keyHash,
      fingerprintHash,
      userId,
      nowIso,
      idempotencyExpiresAt
    )
  ];

  try {
    const results = await db.batch(statements);

    if (
      results?.length !== statements.length ||
      results.some(
        result => (result?.meta?.changes ?? 0) !== 1
      )
    ) {
      throw new Error(
        "Method B registration transaction was incomplete."
      );
    }
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const idempotentRetry = await findIdempotentMethodBDraft({
        db,
        keyHash,
        fingerprintHash
      });

      if (idempotentRetry) {
        return idempotentRetry;
      }

      throw httpError(
        "This National ID is already registered or reserved.",
        409
      );
    }

    throw error;
  }

  return methodBDraftResponse({
    userId,
    identityId,
    identityStatus: "PENDING",
    identityExpiresAt,
    registrationCountryId: registrationCountry
  });
}
