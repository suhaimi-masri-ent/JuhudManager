
import {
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
  prepareDurableIdentity,
  requireRegistrationSecrets
} from "./shared/shared.js";

import {
  findIdempotencyRecord,
  removeExpiredIdempotencyRecord
} from "./idempotency.js";

import {
  IDEMPOTENCY_HOURS,
  RESERVATION_MINUTES
} from "./shared/shared.js";

function normalizeFullName(value) {
  if (
    typeof value !== "string" ||
    !value.trim() ||
    value.trim().length > 150
  ) {
    throw httpError("A valid full name is required.", 400);
  }

  return value.trim().toUpperCase();
}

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

function validateIdempotencyKey(value) {
  if (
    typeof value !== "string" ||
    value.length < 16 ||
    value.length > 200 ||
    !/^[A-Za-z0-9._:-]+$/.test(value)
  ) {
    throw httpError(
      "A valid Idempotency-Key is required.",
      400
    );
  }
}

async function requireActiveRegistrationCountry(
  db,
  countryId
) {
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

async function createRequestFingerprint(
  env,
  {
    normalizedName,
    issuerCountry,
    nationalIdHash,
    registrationCountryId,
    password
  }
) {
  const passwordFingerprint = await hashValue(
    env.HMAC_SECRET,
    `METHOD_B_PASSWORD:v1:${password}`
  );

  const canonical = JSON.stringify([
    normalizedName,
    issuerCountry,
    nationalIdHash,
    registrationCountryId,
    passwordFingerprint
  ]);

  return hashValue(
    env.HMAC_SECRET,
    `METHOD_B_REGISTRATION_START:v1:${canonical}`
  );
}

function methodBDraftResponse({
  userId,
  nationalIdIdentityId,
  nationalIdDetailId,
  registrationCountryId,
  expiresAt,
  resumed = false
}) {
  return {
    userId,
    accountStatus: "DISABLED",
    registrationMethod: "METHOD_B",
    registrationCountryId,
    registrationStatus: "AWAITING_ADMIN_VERIFICATION",
    reservationMinutes: RESERVATION_MINUTES,
    identities: {
      nationalId: {
        identityId: nationalIdIdentityId,
        detailId: nationalIdDetailId,
        status: "PENDING",
        expiresAt
      }
    },
    nextStep: "WAIT_FOR_ADMIN_NATIONAL_ID_VERIFICATION",
    ...(resumed ? { resumed: true } : {})
  };
}

async function getMethodBDraftByUserId(db, userId) {
  return db.prepare(
    `SELECT
       u.user_id,
       r.registration_country_id,
       r.registration_status,
       r.draft_expires_at,
       r.draft_expired_at,
       i.identity_id,
       i.expires_at,
       d.detail_id
     FROM users u
     INNER JOIN user_registration_reviews r
       ON r.user_id = u.user_id
     INNER JOIN user_auth_identities i
       ON i.user_id = u.user_id
      AND i.identity_type = 'NATIONAL_ID'
     INNER JOIN user_registration_identity_details d
       ON d.user_id = u.user_id
      AND d.identity_type = 'NATIONAL_ID'
      AND d.identity_status = 'UNVERIFIED'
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
       AND i.verification_status IN ('PENDING', 'EXPIRED')
       AND i.verified_at IS NULL
       AND i.expires_at IS NOT NULL
       AND d.identity_scope = i.identity_scope
       AND d.identity_hash = i.identity_hash
     LIMIT 1`
  ).bind(
    userId,
    new Date().toISOString()
  ).first();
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
      "The original registration can no longer be resumed.",
      409
    );
  }

  return methodBDraftResponse({
    userId: draft.user_id,
    nationalIdIdentityId: draft.identity_id,
    nationalIdDetailId: draft.detail_id,
    registrationCountryId: draft.registration_country_id,
    expiresAt: draft.expires_at,
    resumed: true
  });
}

export async function createMethodBRegistrationDraft({
  db,
  env,
  fullName,
  countryCode,
  nationalId,
  registrationCountryId,
  password,
  idempotencyKey
}) {
  if (!db || typeof db.prepare !== "function") {
    throw new Error("D1 database binding is unavailable.");
  }

  requireRegistrationSecrets(env);

  validateIdempotencyKey(idempotencyKey);
  validatePassword(password);

  const normalizedName = normalizeFullName(fullName);
  const issuerCountry = normalizeCountryCode(
    countryCode,
    "National ID issuing country code"
  );

  const normalizedRegistrationCountry =
    normalizeCountryCode(
      registrationCountryId,
      "registration country code"
    );

  const normalizedNationalId = String(
    nationalId ?? ""
  ).trim().toUpperCase();

  if (
    !normalizedNationalId ||
    normalizedNationalId.length > 100
  ) {
    throw httpError(
      "A valid National ID is required.",
      400
    );
  }

  const activeRegistrationCountry =
    await requireActiveRegistrationCountry(
      db,
      normalizedRegistrationCountry
    );

  const nationalIdHash = await hashValue(
    env.HMAC_SECRET,
    `NATIONAL_ID:${issuerCountry}:${normalizedNationalId}`
  );

  const fingerprintHash =
    await createRequestFingerprint(env, {
      normalizedName,
      issuerCountry,
      nationalIdHash,
      registrationCountryId: activeRegistrationCountry,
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

  const retentionDays = await getRetentionDays(db);
  const draftExpiresAt = addDays(now, retentionDays);

  const identityExpiresAt = addSeconds(
    now,
    RESERVATION_MINUTES * 60
  );

  const userId = crypto.randomUUID();
  const identityId = crypto.randomUUID();
  const credentialId = crypto.randomUUID();

  const durableIdentity = await prepareDurableIdentity({
    env,
    userId,
    identityType: "NATIONAL_ID",
    identityValue: normalizedNationalId,
    countryCode: issuerCountry
  });

  const passwordHash = await hashPassword(password);

  const idempotencyId = crypto.randomUUID();
  const idempotencyExpiresAt = addSeconds(
    now,
    IDEMPOTENCY_HOURS * 3600
  );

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
         ?1, ?2, 'NATIONAL_ID', ?3, ?4, ?5, 1, ?6, 'UNVERIFIED'
       )`
    ).bind(
      durableIdentity.detailId,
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
         ?1, ?2, 'NATIONAL_ID', ?3, ?4, ?5, 1, ?6,
         'PENDING', ?7, ?8, ?8
       )`
    ).bind(
      identityId,
      userId,
      durableIdentity.countryCode,
      durableIdentity.identityScope,
      durableIdentity.identityHash,
      durableIdentity.encryptedValue,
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
         updated_at,
         changed_at,
         revoked_at
       )
       VALUES (?1, ?2, 'PASSWORD', ?3, ?4, ?4, ?4, NULL)`
    ).bind(
      credentialId,
      userId,
      passwordHash,
      nowIso
    ),

    db.prepare(
      `INSERT INTO user_registration_reviews (
         user_id,
         registration_method,
         registration_country_id,
         registration_status,
         draft_expires_at,
         retention_started_at
       )
       VALUES (
         ?1, 'METHOD_B', ?2, 'AWAITING_ADMIN_VERIFICATION', ?3, ?4
       )`
    ).bind(
      userId,
      activeRegistrationCountry,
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
      const concurrentDraft =
        await findIdempotentMethodBDraft({
          db,
          keyHash,
          fingerprintHash
        });

      if (concurrentDraft) {
        return concurrentDraft;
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
    nationalIdIdentityId: identityId,
    nationalIdDetailId: durableIdentity.detailId,
    registrationCountryId: activeRegistrationCountry,
    expiresAt: identityExpiresAt
  });
}
