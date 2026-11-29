
import {
  encryptValue,
  hashValue,
  normalizeDestination
} from "./crypto.js";

import {
  expireRegistrationDraftIfDue
} from "./registration-lifecycle.js";

const REGISTRATION_RETENTION_DAYS = 30;
const REGISTRATION_RESERVATION_MINUTES =
  REGISTRATION_RETENTION_DAYS * 24 * 60;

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
    throw httpError(
      "A valid two-letter issuing country code is required.",
      400
    );
  }

  normalizeNationalId(nationalId);

  try {
    normalizeDestination("EMAIL", email);
  } catch (error) {
    throw httpError(error.message, 400);
  }

  try {
    normalizeDestination("WHATSAPP", whatsapp);
  } catch (error) {
    throw httpError(error.message, 400);
  }
}

function requireRegistrationSecrets(env) {
  if (!env?.HMAC_SECRET || !env?.ENCRYPTION_KEY) {
    throw new Error(
      "Registration security secrets are not configured."
    );
  }
}

function addDays(date, days) {
  return new Date(
    date.getTime() + days * 24 * 60 * 60 * 1000
  ).toISOString();
}

function isUniqueConstraintError(error) {
  const message = String(error?.message ?? "");

  return (
    message.includes("UNIQUE constraint failed") ||
    message.includes("constraint failed") ||
    message.includes("SQLITE_CONSTRAINT")
  );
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
    countryCode: identityType === "NATIONAL_ID"
      ? countryCode
      : null,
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
  const normalizedWhatsApp = normalizeDestination(
    "WHATSAPP",
    whatsapp
  );

  const [nationalIdHash, emailHash, whatsappHash] =
    await Promise.all([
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

/**
 * Find a draft only when every submitted value matches the
 * same user's original registration.
 *
 * NULL draft_expires_at is intentionally accepted for legacy
 * drafts. New drafts always receive a fixed 30-day deadline.
 */
async function findExactRegistrationDraft({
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
    reservationMinutes: REGISTRATION_RESERVATION_MINUTES,
    identities: {
      ...(nationalIdDetailId
        ? {
            nationalId: {
              detailId: nationalIdDetailId,
              status: "UNVERIFIED",
              expiresAt: null
            }
          }
        : {}),
      email: {
        identityId,
        status: emailStatus,
        expiresAt: emailExpiresAt
      },
      ...(whatsappDetailId
        ? {
            whatsapp: {
              detailId: whatsappDetailId,
              status: "UNVERIFIED",
              expiresAt: null
            }
          }
        : {})
    },
    nextStep: "REQUEST_EMAIL_OTP",
    ...(resumed ? { resumed: true } : {})
  };
}

/**
 * Check whether an email is already attached to an existing
 * account. Pending registration drafts are handled separately
 * by findExactRegistrationDraft and identity reservations.
 */
async function findExistingEmailOwner(db, normalizedEmail) {
  return db.prepare(
    `SELECT user_id
     FROM users
     WHERE email IS NOT NULL
       AND LOWER(TRIM(email)) = LOWER(TRIM(?1))
     LIMIT 1`
  ).bind(normalizedEmail).first();
}

/**
 * Create a new registration draft, or return the existing draft
 * when the exact same registration is submitted again.
 *
 * All five records are inserted in one D1 batch:
 * users, review, National ID, WhatsApp and email identity.
 */
export async function createRegistrationDraft({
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

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAt = addDays(now, REGISTRATION_RETENTION_DAYS);

  const hashes = await calculateRegistrationHashes({
    env,
    fullName,
    countryCode,
    nationalId,
    email,
    whatsapp
  });

  // Exact retries return the original draft. This also handles
  // clients retrying after a network timeout.
  const existing = await findExactRegistrationDraft({
    db,
    hashes
  });

  if (existing) {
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

  // Do not allow an email already attached to another account
  // to be used for a new registration.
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

  try {
    const results = await db.batch([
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
        hashes.normalizedName
      ),

      db.prepare(
        `INSERT INTO user_registration_reviews (
           user_id,
           registration_status,
           draft_expires_at,
           retention_started_at
         )
         VALUES (
           ?1,
           'AWAITING_EMAIL_VERIFICATION',
           ?2,
           ?3
         )`
      ).bind(
        userId,
        expiresAt,
        nowIso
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
         VALUES (
           ?1, ?2, 'WHATSAPP', NULL, 'GLOBAL', ?3, 1, ?4, 'UNVERIFIED'
         )`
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
        expiresAt,
        nowIso
      )
    ]);

    const expectedChanges = [1, 1, 1, 1, 1];

    if (
      results?.length !== expectedChanges.length ||
      results.some((result, index) =>
        (result?.meta?.changes ?? 0) !== expectedChanges[index]
      )
    ) {
      throw new Error("Registration draft transaction was incomplete.");
    }
  } catch (error) {
    // D1 batch is transactional. Do not delete records to
    // compensate for a failed registration attempt.
    if (isUniqueConstraintError(error)) {
      // A concurrent exact retry may have won the unique-index
      // race. Re-query and return that same draft if it exists.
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
    emailExpiresAt: expiresAt,
    nationalIdDetailId: nationalIdDetail.detailId,
    whatsappDetailId: whatsappDetail.detailId
  });
}

/**
 * Resume an existing draft only.
 *
 * It never creates a user or replaces the original email identity.
 * An expired email identity may be renewed in place only while the
 * associated draft remains eligible. The original identity_id is
 * preserved.
 */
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

  const draft = await findExactRegistrationDraft({
    db,
    hashes
  });

  if (!draft?.user_id) {
    throw httpError(
      "Unable to resume this registration. Please check the details or contact Admin.",
      404
    );
  }

  // Inline expiry check. If this draft has reached its fixed
  // deadline, it is marked expired and cannot be resumed.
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
  ).bind(
    nowIso,
    draft.identity_id,
    draft.user_id
  ).run();

  // Re-read after lifecycle handling to avoid relying on stale
  // state if another request changed the reservation concurrently.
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

  if (
    current.verification_status === "PENDING" &&
    current.expires_at &&
    current.expires_at > nowIso
  ) {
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

  const renewedExpiry = current.draft_expires_at
    ? current.draft_expires_at
    : addDays(now, REGISTRATION_RETENTION_DAYS);

  // Renew the original email identity in place. The identity ID
  // is preserved; no replacement identity is created.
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
    if (!isUniqueConstraintError(error)) {
      throw error;
    }

    // If a concurrent resume renewed this exact identity, accept
    // that same row. Never create a second email identity.
    const latest = await db.prepare(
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

    if (!latest) {
      throw httpError(
        "This email address is no longer available for registration.",
        409
      );
    }

    renewed = latest;
  }

  if (!renewed) {
    const latest = await db.prepare(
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

    if (!latest) {
      throw httpError(
        "Unable to resume this registration. Please check the details or contact Admin.",
        409
      );
    }

    renewed = latest;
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
