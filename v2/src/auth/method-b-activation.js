import {
  hashValue,
  constantTimeEqual
} from "./crypto.js";

import {
  hashPassword,
  validatePassword
} from "./password.js";

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

const INVALID_CODE_MESSAGE =
  "Activation code is invalid or no longer available.";

function validUuid(value) {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  );
}

export async function completeMethodBActivation({
  db,
  env,
  activationCodeId,
  activationCode,
  password
}) {
  validatePassword(password);

  if (!env?.HMAC_SECRET) {
    throw new Error("Authentication secrets are not configured.");
  }

  if (!validUuid(activationCodeId)) {
    throw httpError(INVALID_CODE_MESSAGE, 400);
  }

  if (
    typeof activationCode !== "string" ||
    !/^\d{12}$/.test(activationCode)
  ) {
    throw httpError(INVALID_CODE_MESSAGE, 400);
  }

  const codeHash = await hashValue(
    env.HMAC_SECRET,
    `method-b-activation:v1:${activationCode}`
  );

  const record = await db.prepare(
    `SELECT
       activation_code_id,
       user_id,
       code_hash,
       expires_at,
       attempt_count,
       max_attempts,
       consumed_at,
       invalidated_at
     FROM method_b_activation_codes
     WHERE activation_code_id = ?1
     LIMIT 1`
  ).bind(activationCodeId).first();

  if (!record) {
    throw httpError(INVALID_CODE_MESSAGE, 400);
  }

  const now = new Date().toISOString();

  if (
    record.consumed_at ||
    record.invalidated_at ||
    record.expires_at <= now ||
    record.attempt_count >= record.max_attempts
  ) {
    throw httpError(INVALID_CODE_MESSAGE, 409);
  }

  if (!constantTimeEqual(codeHash, record.code_hash)) {
    const attempt = await db.prepare(
      `UPDATE method_b_activation_codes
       SET attempt_count = attempt_count + 1
       WHERE activation_code_id = ?1
         AND attempt_count = ?2
         AND attempt_count < max_attempts
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND expires_at > ?3`
    ).bind(
      activationCodeId,
      record.attempt_count,
      now
    ).run();

    if ((attempt?.meta?.changes ?? 0) !== 1) {
      throw httpError(INVALID_CODE_MESSAGE, 409);
    }

    throw httpError(INVALID_CODE_MESSAGE, 400);
  }

  const passwordHash = await hashPassword(password);
  const credentialId = crypto.randomUUID();
  const eventId = crypto.randomUUID();
  const auditId = crypto.randomUUID();

  const results = await db.batch([
    // 1. Consume the code only while the account is eligible.
    db.prepare(
      `UPDATE method_b_activation_codes
       SET consumed_at = ?1
       WHERE activation_code_id = ?2
         AND user_id = ?3
         AND code_hash = ?4
         AND consumed_at IS NULL
         AND invalidated_at IS NULL
         AND expires_at > ?1
         AND attempt_count < max_attempts
         AND EXISTS (
           SELECT 1
           FROM user_registration_reviews r
           INNER JOIN users u
             ON u.user_id = r.user_id
           INNER JOIN user_auth_identities i
             ON i.user_id = r.user_id
           WHERE r.user_id = ?3
             AND r.registration_method = 'METHOD_B'
             AND r.registration_status = 'APPROVED'
             AND r.reviewed_by IS NOT NULL
             AND r.reviewed_at IS NOT NULL
             AND u.account_status = 'DISABLED'
             AND (u.email IS NULL OR length(trim(u.email)) = 0)
             AND i.identity_type = 'NATIONAL_ID'
             AND i.verification_status = 'VERIFIED'
             AND i.verification_method = 'ADMIN_MANUAL'
             AND i.verified_by IS NOT NULL
             AND i.verified_at IS NOT NULL
             AND i.expires_at IS NULL
         )
         AND NOT EXISTS (
           SELECT 1
           FROM user_credentials c
           WHERE c.user_id = ?3
             AND c.credential_type = 'PASSWORD'
             AND c.revoked_at IS NULL
         )`
    ).bind(
      now,
      activationCodeId,
      record.user_id,
      codeHash
    ),

    // 2. Create the user's permanent password.
    // A failed code-consumption step forces this insert to fail.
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
         CASE
           WHEN EXISTS (
             SELECT 1
             FROM method_b_activation_codes
             WHERE activation_code_id = ?3
               AND user_id = ?2
               AND consumed_at = ?4
               AND code_hash = ?5
               AND invalidated_at IS NULL
           )
           AND EXISTS (
             SELECT 1
             FROM users
             WHERE user_id = ?2
               AND account_status = 'DISABLED'
           )
           AND NOT EXISTS (
             SELECT 1
             FROM user_credentials
             WHERE user_id = ?2
               AND credential_type = 'PASSWORD'
               AND revoked_at IS NULL
           )
           THEN ?6
           ELSE NULL
         END,
         ?4,
         ?4
       )`
    ).bind(
      credentialId,
      record.user_id,
      activationCodeId,
      now,
      codeHash,
      passwordHash
    ),

    // 3. Activate the account only after password creation.
    db.prepare(
      `UPDATE users
       SET account_status = 'ACTIVE',
           updated_at = ?1
       WHERE user_id = ?2
         AND account_status = 'DISABLED'
         AND EXISTS (
           SELECT 1
           FROM user_credentials
           WHERE credential_id = ?3
             AND user_id = ?2
             AND credential_type = 'PASSWORD'
             AND revoked_at IS NULL
         )
         AND EXISTS (
           SELECT 1
           FROM method_b_activation_codes
           WHERE activation_code_id = ?4
             AND user_id = ?2
             AND consumed_at = ?1
             AND invalidated_at IS NULL
         )
         AND EXISTS (
           SELECT 1
           FROM user_registration_reviews
           WHERE user_id = ?2
             AND registration_method = 'METHOD_B'
             AND registration_status = 'APPROVED'
             AND reviewed_by IS NOT NULL
             AND reviewed_at IS NOT NULL
         )`
    ).bind(
      now,
      record.user_id,
      credentialId,
      activationCodeId
    ),

    // 4. Record the authentication event.
    db.prepare(
      `INSERT INTO auth_events (
         event_id,
         user_id,
         session_id,
         event_type,
         event_status,
         event_details,
         created_at
       )
       VALUES (
         ?1,
         ?2,
         NULL,
         CASE
           WHEN EXISTS (
             SELECT 1
             FROM users
             WHERE user_id = ?2
               AND account_status = 'ACTIVE'
           )
           AND EXISTS (
             SELECT 1
             FROM user_credentials
             WHERE credential_id = ?3
               AND user_id = ?2
               AND revoked_at IS NULL
           )
           THEN 'PASSWORD_SETUP'
           ELSE NULL
         END,
         'SUCCESS',
         ?4,
         ?5
       )`
    ).bind(
      eventId,
      record.user_id,
      credentialId,
      JSON.stringify({
        setupMethod: "METHOD_B_ACTIVATION_CODE",
        credentialType: "PASSWORD",
        accountActivated: true,
        accessLevel: "LIMITED"
      }),
      now
    ),

    // 5. Record the mandatory audit event.
    // The raw activation code and password are never recorded.
    db.prepare(
      `INSERT INTO audit_logs (
         audit_id,
         actor_user_id,
         action,
         entity_type,
         entity_id,
         before_json,
         after_json,
         reason,
         created_at
       )
       VALUES (
         ?1,
         NULL,
         CASE
           WHEN EXISTS (
             SELECT 1
             FROM users
             WHERE user_id = ?2
               AND account_status = 'ACTIVE'
           )
           AND EXISTS (
             SELECT 1
             FROM user_credentials
             WHERE credential_id = ?3
               AND user_id = ?2
               AND revoked_at IS NULL
           )
           THEN 'METHOD_B_ACCOUNT_ACTIVATED'
           ELSE NULL
         END,
         'USER',
         ?2,
         ?4,
         ?5,
         'Method B one-time activation completed.',
         ?6
       )`
    ).bind(
      auditId,
      record.user_id,
      credentialId,
      JSON.stringify({
        accountStatus: "DISABLED",
        passwordSet: false
      }),
      JSON.stringify({
        accountStatus: "ACTIVE",
        passwordSet: true,
        accessLevel: "LIMITED"
      }),
      now
    )
  ]);

  const expectedChanges = [1, 1, 1, 1, 1];

  for (let index = 0; index < expectedChanges.length; index += 1) {
    if (
      (results?.[index]?.meta?.changes ?? 0) !==
      expectedChanges[index]
    ) {
      throw httpError(
        "Method B activation could not be completed. Refresh and check the account status.",
        409
      );
    }
  }

  return {
    passwordSet: true,
    userId: record.user_id,
    credentialId,
    credentialType: "PASSWORD",
    accountStatus: "ACTIVE",
    registrationStatus: "APPROVED",
    accessLevel: "LIMITED",
    nextStep: "LOGIN_LIMITED_ACCESS"
  };
}
