
import {
  encryptValue,
  hashValue
} from "../crypto.js";

import {
  addDays,
  addSeconds,
  calculateRegistrationHashes,
  draftResponse,
  findExistingEmailOwner,
  findExactRegistrationDraft,
  getRetentionDays,
  httpError,
  isUniqueConstraintError,
  prepareDurableIdentity,
  requireRegistrationSecrets,
  validateRegistrationInput
} from "./shared/shared.js";

import {
  findIdempotencyRecord,
  removeExpiredIdempotencyRecord,
  storeIdempotencyRecord
} from "./idempotency.js";

import {
  resumeRegistrationDraft
} from "./resume.js";

import {
  RESERVATION_MINUTES,
  IDEMPOTENCY_HOURS
} from "./shared/shared.js";

async function createRequestFingerprint(env, hashes) {
  const canonical = [
    hashes.normalizedName,
    hashes.normalizedCountry,
    hashes.nationalIdHash,
    hashes.emailHash,
    hashes.whatsappHash
  ].join("|");

  return hashValue(
    env.HMAC_SECRET,
    `REGISTRATION_START:v1:${canonical}`
  );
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

async function findIdempotentDraft({
  db,
  keyHash,
  fingerprintHash
}) {
  const previous = await findIdempotencyRecord(db, keyHash);

  if (!previous) {
    return null;
  }

  if (previous.request_fingerprint_hash !== fingerprintHash) {
    throw httpError(
      "This Idempotency-Key was already used for different registration details.",
      409
    );
  }

  const previousDraft = await getDraftByUserId(
    db,
    previous.user_id
  );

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
    throw httpError(
      "A valid Idempotency-Key is required.",
      400
    );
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

  const fingerprintHash = await createRequestFingerprint(
    env,
    hashes
  );

  let keyHash = null;

  if (idempotencyKey) {
    keyHash = await hashValue(
      env.HMAC_SECRET,
      `REGISTRATION_IDEMPOTENCY:v1:${idempotencyKey}`
    );

    await removeExpiredIdempotencyRecord({
      db,
      keyHash,
      nowIso
    });

    const previousDraft = await findIdempotentDraft({
      db,
      keyHash,
      fingerprintHash
    });

    if (previousDraft) {
      return previousDraft;
    }
  }

  const existing = await findExactRegistrationDraft({
    db,
    hashes
  });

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
        if (!isUniqueConstraintError(error)) {
          throw error;
        }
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

  const idempotencyId = keyHash
    ? crypto.randomUUID()
    : null;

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
      draftExpiresAt,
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
         ?1,
         ?2,
         'WHATSAPP',
         NULL,
         'GLOBAL',
         ?3,
         1,
         ?4,
         'UNVERIFIED'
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
         ?1,
         ?2,
         'EMAIL',
         NULL,
         'GLOBAL',
         ?3,
         1,
         ?4,
         'PENDING',
         ?5,
         ?6,
         ?6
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
       VALUES (
         ?1,
         ?2,
         ?3,
         ?4,
         1,
         'ACTIVE',
         ?5,
         ?6
       )`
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
      results.some(
        result => (result?.meta?.changes ?? 0) !== 1
      )
    ) {
      throw new Error(
        "Registration draft transaction was incomplete."
      );
    }
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      if (keyHash) {
        const previousDraft = await findIdempotentDraft({
          db,
          keyHash,
          fingerprintHash
        });

        if (previousDraft) {
          return previousDraft;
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
