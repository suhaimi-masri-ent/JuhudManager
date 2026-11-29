
import {
  encryptValue,
  hashValue,
  normalizeDestination
} from "./crypto.js";

import {
  expireRegistrationDraftIfDue
} from "./registration-lifecycle.js";

const DEFAULT_RETENTION_DAYS = 30;
const RESERVATION_MINUTES = 15;
const IDEMPOTENCY_HOURS = 24;

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function normalizeNationalId(value) {
  const normalized = String(value ?? "").trim().toUpperCase();
  if (!normalized || normalized.length > 100) {
    throw httpError("A valid National ID is required.", 400);
  }
  return normalized;
}

function normalizeFullName(value) {
  return String(value ?? "").trim().toUpperCase();
}

function validateRegistrationInput({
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
    throw httpError("A valid two-letter issuing country code is required.", 400);
  }

  normalizeNationalId(nationalId);

  try {
    normalizeDestination("EMAIL", email);
    normalizeDestination("WHATSAPP", whatsapp);
  } catch (error) {
    throw httpError(error.message, 400);
  }
}

function requireRegistrationSecrets(env) {
  if (!env?.HMAC_SECRET || !env?.ENCRYPTION_KEY) {
    throw new Error("Registration security secrets are not configured.");
  }
}

function addSeconds(date, seconds) {
  return new Date(date.getTime() + seconds * 1000).toISOString();
}

function addDays(date, days) {
  return addSeconds(date, days * 86400);
}

function isUniqueConstraintError(error) {
  const message = String(error?.message ?? "");
  return (
    message.includes("UNIQUE constraint failed") ||
    message.includes("constraint failed") ||
    message.includes("SQLITE_CONSTRAINT")
  );
}

async function getRetentionDays(db) {
  const row = await db.prepare(
    `SELECT setting_value
     FROM registration_lifecycle_settings
     WHERE setting_key = 'draft_retention_days'
     LIMIT 1`
  ).first();

  const value = Number(row?.setting_value ?? DEFAULT_RETENTION_DAYS);

  if (!Number.isInteger(value) || value < 1 || value > 365) {
    throw new Error("Registration draft retention setting is invalid.");
  }

  return value;
}

async function prepareDurableIdentity({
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
    countryCode: identityType === "NATIONAL_ID" ? countryCode : null,
    identityScope,
    identityHash,
    encryptedValue
  };
}

async function calculateRegistrationHashes({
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
  const normalizedWhatsApp = normalizeDestination("WHATSAPP", whatsapp);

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

async function createRequestFingerprint(env, hashes) {
  const canonical = [
    hashes.normalizedName,
    hashes.normalizedCountry,
    hashes.nationalIdHash,
    hashes.emailHash,
    hashes.whatsappHash
  ].join("|");

  return hashValue(env.HMAC_SECRET, `REGISTRATION_START:v1:${canonical}`);
}

async function findIdempotencyRecord(db, keyHash) {
  return db.prepare(
    `SELECT
       idempotency_key_hash,
       request_fingerprint_hash,
       user_id,
       expires_at
     FROM registration_start_idempotency
     WHERE idempotency_key_hash = ?1
       AND expires_at > ?2
     LIMIT 1`
  ).bind(keyHash, new Date().toISOString()).first();
}

async function findExactRegistrationDraft({ db, hashes }) {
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

function draftResponse({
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

async function findExistingEmailOwner(db, normalizedEmail) {
  return db.prepare(
    `SELECT user_id
     FROM users
     WHERE email IS NOT NULL
       AND LOWER(TRIM(email)) = LOWER(TRIM(?1))
     LIMIT 1`
  ).bind(normalizedEmail).first();
}

async function findClaim(db, userId, identityId) {
  return db.prepare(
    `SELECT claim_id, claim_status, expires_at
     FROM registration_draft_email_claims
     WHERE user_id = ?1
       AND identity_id = ?2
     ORDER BY created_at DESC
     LIMIT 1`
  ).bind(userId, identityId).first();
}

async function ensureEmailClaim({
  db,
  userId,
  identityId,
  emailHash,
  retentionStartedAt,
  draftExpiresAt
}) {
  const existing = await findClaim(db, userId, identityId);

  if (existing) {
    if (
      existing.claim_status !== "ACTIVE" ||
      existing.expires_at <= retentionStartedAt
    ) {
      throw httpError(
        "The registration email claim is no longer active.",
        409
      );
    }

    return existing.claim_id;
  }

  const claimId = crypto.randomUUID();

  try {
    await db.prepare(
      `INSERT INTO registration_draft_email_claims (
         claim_id,
         user_id,
         identity_id,
         email_hash,
         hash_key_version,
         claim_status,
         retention_started_at,
         expires_at
       )
       SELECT
         ?1, ?2, ?3, ?4, 1, 'ACTIVE', ?5, ?6
       WHERE EXISTS (
         SELECT 1
         FROM user_auth_identities
         WHERE identity_id = ?3
           AND user_id = ?2
           AND identity_type = 'EMAIL'
           AND identity_scope = 'GLOBAL'
           AND identity_hash = ?4
           AND verified_at IS NULL
       )`
    ).bind(
      claimId,
      userId,
      identityId,
      emailHash,
      retentionStartedAt,
      draftExpiresAt
    ).run();
  } catch (error) {
    // A concurrent resume may have inserted the same claim first.
    if (!isUniqueConstraintError(error)) {
      throw error;
    }
  }

  // Read the persisted claim again, including a concurrent winner.
  const claim = await findClaim(db, userId, identityId);

  if (
    !claim ||
    claim.claim_status !== "ACTIVE" ||
    claim.expires_at <= retentionStartedAt
  ) {
    throw httpError("Unable to reserve the registration email.", 409);
  }

  return claim.claim_id;
}

async function storeIdempotencyRecord({
  db,
  keyHash,
  fingerprintHash,
  userId,
  now
}) {
  await db.prepare(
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
    crypto.randomUUID(),
    keyHash,
    fingerprintHash,
    userId,
    now,
    addSeconds(new Date(now), IDEMPOTENCY_HOURS * 3600)
  ).run();
}

async function getDraftByUserId(db, userId) {
  return db.prepare(
    `SELECT
       u.user_id,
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
     LEFT JOIN user_registration_identity_details n
       ON n.user_id = u.user_id
      AND n.identity_type = 'NATIONAL_ID'
     LEFT JOIN user_registration_identity_details w
       ON w.user_id = u.user_id
      AND w.identity_type = 'WHATSAPP'
     WHERE u.user_id = ?1
       AND u.account_status = 'DISABLED'
       AND u.email IS NULL
       AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
       AND r.draft_expired_at IS NULL
     LIMIT 1`
  ).bind(userId).first();
}

export async function createRegistrationDraft({
  db,
  env,
  fullName,
  countryCode,
  nationalId,
  email,
  whatsapp,
  idempotencyKey
}) {
  validateRegistrationInput({
    fullName,
    countryCode,
    nationalId,
    email,
    whatsapp
  });

  requireRegistrationSecrets(env);

  if (
    idempotencyKey !== undefined &&
    (
      typeof idempotencyKey !== "string" ||
      idempotencyKey.length < 16 ||
      idempotencyKey.length > 200
    )
  ) {
    throw httpError("A valid Idempotency-Key is required.", 400);
  }

  const now = new Date();
  const nowIso = now.toISOString();

  const hashes = await calculateRegistrationHashes({
    env,
    fullName,
    countryCode,
    nationalId,
    email,
    whatsapp
  });

  const fingerprintHash = await createRequestFingerprint(env, hashes);

  let keyHash = null;

  if (idempotencyKey) {
    keyHash = await hashValue(
      env.HMAC_SECRET,
      `REGISTRATION_IDEMPOTENCY:v1:${idempotencyKey}`
    );

    // The 24-hour idempotency window is authoritative.
    // Hourly cleanup remains a backstop, not a prerequisite.
    await db.prepare(
      `DELETE FROM registration_start_idempotency
       WHERE idempotency_key_hash = ?1
         AND expires_at <= ?2`
    ).bind(keyHash, nowIso).run();

    const previous = await findIdempotencyRecord(db, keyHash);

    if (previous) {
      if (previous.request_fingerprint_hash !== fingerprintHash) {
        throw httpError(
          "This Idempotency-Key was already used for different registration details.",
          409
        );
      }

      const previousDraft = await getDraftByUserId(db, previous.user_id);

      if (!previousDraft) {
        throw httpError(
          "The original registration can no longer be resumed.",
          409
        );
      }

      return draftResponse({
        userId: previousDraft.user_id,
        identityId: previousDraft.identity_id,
        emailStatus: previousDraft.email_status,
        emailExpiresAt: previousDraft.email_expires_at,
        nationalIdDetailId: previousDraft.national_id_detail_id,
        whatsappDetailId: previousDraft.whatsapp_detail_id,
        resumed: true
      });
    }
  }

  const existing = await findExactRegistrationDraft({ db, hashes });

  if (existing) {
    const resumed = await resumeRegistrationDraft({
      db,
      env,
      fullName,
      countryCode,
      nationalId,
      email,
      whatsapp
    });

    if (keyHash) {
      try {
        await storeIdempotencyRecord({
          db,
          keyHash,
          fingerprintHash,
          userId: resumed.userId,
          now: nowIso
        });
      } catch (error) {
        if (!isUniqueConstraintError(error)) throw error;
      }
    }

    return resumed;
  }

  const existingEmailOwner = await findExistingEmailOwner(
    db,
    hashes.normalizedEmail
  );

  if (existingEmailOwner) {
    throw httpError(
      "This email address is already associated with an account.",
      409
    );
  }

  const retentionDays = await getRetentionDays(db);
  const draftExpiresAt = addDays(now, retentionDays);
  const emailReservationExpiresAt = addSeconds(
    now,
    RESERVATION_MINUTES * 60
  );

  const userId = crypto.randomUUID();
  const emailIdentityId = crypto.randomUUID();

  const nationalIdDetail = await prepareDurableIdentity({
    env,
    userId,
    identityType: "NATIONAL_ID",
    identityValue: hashes.normalizedNationalId,
    countryCode: hashes.normalizedCountry
  });

  const whatsappDetail = await prepareDurableIdentity({
    env,
    userId,
    identityType: "WHATSAPP",
    identityValue: hashes.normalizedWhatsApp,
    countryCode: null
  });

  const emailEncrypted = await encryptValue(
    env.ENCRYPTION_KEY,
    hashes.normalizedEmail
  );

  const claimId = crypto.randomUUID();
  const idempotencyId = keyHash ? crypto.randomUUID() : null;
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
    ).bind(userId, hashes.normalizedName),

    db.prepare(
      `INSERT INTO user_registration_reviews (
         user_id,
         registration_status,
         draft_expires_at,
         retention_started_at
       )
       VALUES (?1, 'AWAITING_EMAIL_VERIFICATION', ?2, ?3)`
    ).bind(userId, draftExpiresAt, nowIso),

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
       VALUES (?1, ?2, 'NATIONAL_ID', ?3, ?4, ?5, 1, ?6, 'UNVERIFIED')`
    ).bind(
      nationalIdDetail.detailId,
      userId,
      nationalIdDetail.countryCode,
      nationalIdDetail.identityScope,
      nationalIdDetail.identityHash,
      nationalIdDetail.encryptedValue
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
       VALUES (?1, ?2, 'WHATSAPP', NULL, 'GLOBAL', ?3, 1, ?4, 'UNVERIFIED')`
    ).bind(
      whatsappDetail.detailId,
      userId,
      whatsappDetail.identityHash,
      whatsappDetail.encryptedValue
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
         ?1, ?2, 'EMAIL', NULL, 'GLOBAL', ?3, 1, ?4,
         'PENDING', ?5, ?6, ?6
       )`
    ).bind(
      emailIdentityId,
      userId,
      hashes.emailHash,
      emailEncrypted,
      emailReservationExpiresAt,
      nowIso
    ),

    db.prepare(
      `INSERT INTO registration_draft_email_claims (
         claim_id,
         user_id,
         identity_id,
         email_hash,
         hash_key_version,
         claim_status,
         retention_started_at,
         expires_at
       )
       VALUES (?1, ?2, ?3, ?4, 1, 'ACTIVE', ?5, ?6)`
    ).bind(
      claimId,
      userId,
      emailIdentityId,
      hashes.emailHash,
      nowIso,
      draftExpiresAt
    )
  ];

  if (keyHash) {
    statements.push(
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
    );
  }

  try {
    const results = await db.batch(statements);

    const expected = statements.length;

    if (
      results?.length !== expected ||
      results.some(result => (result?.meta?.changes ?? 0) !== 1)
    ) {
      throw new Error("Registration draft transaction was incomplete.");
    }
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      if (keyHash) {
        const previous = await findIdempotencyRecord(db, keyHash);

        if (previous) {
          if (previous.request_fingerprint_hash !== fingerprintHash) {
            throw httpError(
              "This Idempotency-Key was already used for different registration details.",
              409
            );
          }

          const previousDraft = await getDraftByUserId(db, previous.user_id);

          if (previousDraft) {
            return draftResponse({
              userId: previousDraft.user_id,
              identityId: previousDraft.identity_id,
              emailStatus: previousDraft.email_status,
              emailExpiresAt: previousDraft.email_expires_at,
              nationalIdDetailId: previousDraft.national_id_detail_id,
              whatsappDetailId: previousDraft.whatsapp_detail_id,
              resumed: true
            });
          }
        }
      }

      const concurrentDraft = await findExactRegistrationDraft({
        db,
        hashes
      });

      if (concurrentDraft) {
        return resumeRegistrationDraft({
          db,
          env,
          fullName,
          countryCode,
          nationalId,
          email,
          whatsapp
        });
      }

      throw httpError(
        "One of the supplied identities is already registered or reserved.",
        409
      );
    }

    throw error;
  }

  return draftResponse({
    userId,
    identityId: emailIdentityId,
    emailStatus: "PENDING",
    emailExpiresAt: emailReservationExpiresAt,
    nationalIdDetailId: nationalIdDetail.detailId,
    whatsappDetailId: whatsappDetail.detailId
  });
}

export async function resumeRegistrationDraft({
  db,
  env,
  fullName,
  countryCode,
  nationalId,
  email,
  whatsapp
}) {
  validateRegistrationInput({
    fullName,
    countryCode,
    nationalId,
    email,
    whatsapp
  });

  requireRegistrationSecrets(env);

  const hashes = await calculateRegistrationHashes({
    env,
    fullName,
    countryCode,
    nationalId,
    email,
    whatsapp
  });

  const now = new Date();
  const nowIso = now.toISOString();

  const draft = await findExactRegistrationDraft({ db, hashes });

  if (!draft?.user_id) {
    throw httpError(
      "Unable to resume this registration. Please check the details or contact Admin.",
      404
    );
  }

  const expiryResult = await expireRegistrationDraftIfDue({
    db,
    userId: draft.user_id,
    now: nowIso
  });

  if (expiryResult.expired) {
    throw httpError(
      "This registration draft has expired. Please contact Admin for assistance.",
      409
    );
  }

  const claim = await findClaim(db, draft.user_id, draft.identity_id);

  if (claim && claim.claim_status !== "ACTIVE") {
    throw httpError("The registration email claim is no longer active.", 409);
  }

  await db.prepare(
    `UPDATE user_auth_identities
     SET
       verification_status = 'EXPIRED',
       updated_at = ?1
     WHERE identity_id = ?2
       AND user_id = ?3
       AND identity_type = 'EMAIL'
       AND verification_status = 'PENDING'
       AND expires_at <= ?1
       AND EXISTS (
         SELECT 1
         FROM user_registration_reviews r
         WHERE r.user_id = ?3
           AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
           AND r.draft_expired_at IS NULL
           AND (
             r.draft_expires_at IS NULL
             OR r.draft_expires_at > ?1
           )
       )`
  ).bind(nowIso, draft.identity_id, draft.user_id).run();

  const current = await db.prepare(
    `SELECT
       e.identity_id,
       e.verification_status,
       e.expires_at,
       r.draft_expires_at,
       r.draft_expired_at
     FROM user_auth_identities e
     INNER JOIN user_registration_reviews r
       ON r.user_id = e.user_id
     INNER JOIN users u
       ON u.user_id = e.user_id
     WHERE e.identity_id = ?1
       AND e.user_id = ?2
       AND e.identity_type = 'EMAIL'
       AND e.identity_scope = 'GLOBAL'
       AND e.identity_hash = ?3
       AND e.verification_status IN ('PENDING', 'EXPIRED')
       AND e.verified_at IS NULL
       AND u.account_status = 'DISABLED'
       AND u.email IS NULL
       AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
       AND r.draft_expired_at IS NULL
       AND (
         r.draft_expires_at IS NULL
         OR r.draft_expires_at > ?4
       )
     LIMIT 1`
  ).bind(
    draft.identity_id,
    draft.user_id,
    hashes.emailHash,
    nowIso
  ).first();

  if (!current) {
    throw httpError(
      "Unable to resume this registration. Please check the details or contact Admin.",
      404
    );
  }

  const retentionExpiry = current.draft_expires_at ??
    addDays(now, await getRetentionDays(db));

  if (
    current.verification_status === "PENDING" &&
    current.expires_at &&
    current.expires_at > nowIso
  ) {
    if (!claim) {
      await ensureEmailClaim({
        db,
        userId: draft.user_id,
        identityId: draft.identity_id,
        emailHash: hashes.emailHash,
        retentionStartedAt: nowIso,
        draftExpiresAt: retentionExpiry
      });
    }

    return draftResponse({
      userId: draft.user_id,
      identityId: current.identity_id,
      emailStatus: "PENDING",
      emailExpiresAt: current.expires_at,
      nationalIdDetailId: draft.national_id_detail_id,
      whatsappDetailId: draft.whatsapp_detail_id,
      resumed: true
    });
  }

  const renewedExpiry = addSeconds(now, RESERVATION_MINUTES * 60);

  let renewed = null;

  try {
    renewed = await db.prepare(
      `UPDATE user_auth_identities
       SET
         verification_status = 'PENDING',
         expires_at = ?1,
         updated_at = ?2
       WHERE identity_id = ?3
         AND user_id = ?4
         AND identity_type = 'EMAIL'
         AND identity_scope = 'GLOBAL'
         AND identity_hash = ?5
         AND verification_status = 'EXPIRED'
         AND verified_at IS NULL
         AND EXISTS (
           SELECT 1
           FROM user_registration_reviews r
           WHERE r.user_id = ?4
             AND r.registration_status = 'AWAITING_EMAIL_VERIFICATION'
             AND r.draft_expired_at IS NULL
             AND (
               r.draft_expires_at IS NULL
               OR r.draft_expires_at > ?2
             )
         )
       RETURNING identity_id, expires_at`
    ).bind(
      renewedExpiry,
      nowIso,
      current.identity_id,
      draft.user_id,
      hashes.emailHash
    ).first();
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
  }

  if (!renewed) {
    renewed = await db.prepare(
      `SELECT identity_id, expires_at
       FROM user_auth_identities
       WHERE identity_id = ?1
         AND user_id = ?2
         AND identity_type = 'EMAIL'
         AND identity_scope = 'GLOBAL'
         AND identity_hash = ?3
         AND verification_status = 'PENDING'
         AND verified_at IS NULL
         AND expires_at > ?4
       LIMIT 1`
    ).bind(
      current.identity_id,
      draft.user_id,
      hashes.emailHash,
      nowIso
    ).first();
  }

  if (!renewed) {
    throw httpError(
      "Unable to renew the original email reservation.",
      409
    );
  }

  if (!claim) {
    await ensureEmailClaim({
      db,
      userId: draft.user_id,
      identityId: draft.identity_id,
      emailHash: hashes.emailHash,
      retentionStartedAt: nowIso,
      draftExpiresAt: retentionExpiry
    });
  }

  return draftResponse({
    userId: draft.user_id,
    identityId: renewed.identity_id,
    emailStatus: "PENDING",
    emailExpiresAt: renewed.expires_at,
    nationalIdDetailId: draft.national_id_detail_id,
    whatsappDetailId: draft.whatsapp_detail_id,
    resumed: true
  });
}
