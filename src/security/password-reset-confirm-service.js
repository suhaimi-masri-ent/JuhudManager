
import {
  digestResetToken,
  isValidResetTokenFormat
} from "./reset-token.js";

import { hashPassword } from "./password-hasher.js";

function createId() {
  return crypto.randomUUID();
}

function getTimestamp() {
  return new Date().toISOString();
}

function validateDependencies({ db, tokenHmacSecret }) {
  if (
    !db ||
    typeof db.prepare !== "function" ||
    typeof db.batch !== "function"
  ) {
    throw new TypeError("A Cloudflare D1 database binding is required.");
  }

  if (
    typeof tokenHmacSecret !== "string" ||
    new TextEncoder().encode(tokenHmacSecret).byteLength < 32
  ) {
    throw new TypeError("Password reset HMAC secret is invalid.");
  }
}

function getChanges(result) {
  return result?.meta?.changes ?? result?.changes ?? 0;
}

export async function confirmPasswordReset({
  db,
  token,
  newPassword,
  tokenHmacSecret,
  requestId = null
}) {
  validateDependencies({ db, tokenHmacSecret });

  // Reject malformed tokens before performing expensive password hashing.
  if (!isValidResetTokenFormat(token)) {
    return { success: false };
  }

  const timestamp = getTimestamp();

  const tokenDigest = await digestResetToken(
    token,
    tokenHmacSecret
  );

  // Preliminary lookup only. The actual consumption is conditional
  // and atomic inside the D1 batch below.
  const resetRecord = await db.prepare(`
    SELECT
      t.reset_token_id,
      t.user_id,
      t.credential_version
    FROM password_reset_tokens t
    JOIN user_accounts u
      ON u.user_id = t.user_id
    JOIN user_credentials c
      ON c.user_id = t.user_id
    WHERE t.token_digest = ?
      AND t.delivery_status = 'SENT'
      AND t.consumed_at IS NULL
      AND t.revoked_at IS NULL
      AND t.issued_at <= ?
      AND t.expires_at > ?
      AND u.account_status IN ('ACTIVE', 'LIMITED')
      AND c.credential_version = t.credential_version
    LIMIT 1
  `).bind(
    tokenDigest,
    timestamp,
    timestamp
  ).first();

  if (!resetRecord) {
    return { success: false };
  }

  // Reuse the established Argon2id implementation and password policy.
  const password = await hashPassword(newPassword);

  const resetTokenId = resetRecord.reset_token_id;
  const userId = resetRecord.user_id;
  const oldVersion = resetRecord.credential_version;
  const newVersion = oldVersion + 1;

  const statements = [];

  // 1. Consume the token exactly once.
  statements.push(
    db.prepare(`
      UPDATE password_reset_tokens
      SET consumed_at = ?
      WHERE reset_token_id = ?
        AND token_digest = ?
        AND delivery_status = 'SENT'
        AND consumed_at IS NULL
        AND revoked_at IS NULL
        AND issued_at <= ?
        AND expires_at > ?
        AND EXISTS (
          SELECT 1
          FROM user_accounts u
          JOIN user_credentials c
            ON c.user_id = u.user_id
          WHERE u.user_id = password_reset_tokens.user_id
            AND u.account_status IN ('ACTIVE', 'LIMITED')
            AND c.credential_version =
                password_reset_tokens.credential_version
        )
    `).bind(
      timestamp,
      resetTokenId,
      tokenDigest,
      timestamp,
      timestamp
    )
  );

  // 2. Update the password and increment credential_version once.
  statements.push(
    db.prepare(`
      UPDATE user_credentials
      SET password_hash = ?,
          hash_algorithm = ?,
          hash_parameters_json = ?,
          credential_version = credential_version + 1,
          password_changed_at = ?,
          updated_at = ?,
          updated_by = 'password-reset-confirm-service'
      WHERE user_id = ?
        AND credential_version = ?
        AND EXISTS (
          SELECT 1
          FROM password_reset_tokens t
          JOIN user_accounts u
            ON u.user_id = t.user_id
          WHERE t.reset_token_id = ?
            AND t.consumed_at = ?
            AND t.user_id = user_credentials.user_id
            AND t.credential_version = ?
            AND u.account_status IN ('ACTIVE', 'LIMITED')
        )
    `).bind(
      password.passwordHash,
      password.hashAlgorithm,
      password.hashParametersJson,
      timestamp,
      timestamp,
      userId,
      oldVersion,
      resetTokenId,
      timestamp,
      oldVersion
    )
  );

  // 3. Revoke every session that has not already been revoked.
  statements.push(
    db.prepare(`
      UPDATE user_sessions
      SET revoked_at = ?,
          revocation_reason = 'PASSWORD_RESET'
      WHERE user_id = ?
        AND revoked_at IS NULL
        AND EXISTS (
          SELECT 1
          FROM user_credentials c
          WHERE c.user_id = user_sessions.user_id
            AND c.credential_version = ?
        )
    `).bind(
      timestamp,
      userId,
      newVersion
    )
  );

  // 4. Record token consumption.
  statements.push(
    db.prepare(`
      INSERT INTO password_recovery_events (
        recovery_event_id,
        user_id,
        reset_token_id,
        event_type,
        actor_type,
        actor_id,
        reason,
        request_id,
        event_data_json,
        occurred_at
      )
      SELECT
        ?, ?, ?, 'RESET_TOKEN_CONSUMED',
        'SERVICE', 'password-reset-confirm-service',
        'PASSWORD_RESET_CONFIRMED',
        ?, ?, ?
      WHERE EXISTS (
        SELECT 1
        FROM password_reset_tokens t
        JOIN user_credentials c
          ON c.user_id = t.user_id
        WHERE t.reset_token_id = ?
          AND t.consumed_at = ?
          AND c.credential_version = ?
      )
    `).bind(
      createId(),
      userId,
      resetTokenId,
      requestId,
      JSON.stringify({ credentialVersion: newVersion }),
      timestamp,
      resetTokenId,
      timestamp,
      newVersion
    )
  );

  // 5. Record successful password recovery.
  statements.push(
    db.prepare(`
      INSERT INTO password_recovery_events (
        recovery_event_id,
        user_id,
        reset_token_id,
        event_type,
        actor_type,
        actor_id,
        reason,
        request_id,
        event_data_json,
        occurred_at
      )
      SELECT
        ?, ?, ?, 'PASSWORD_RESET_COMPLETED',
        'SERVICE', 'password-reset-confirm-service',
        'PASSWORD_RESET_CONFIRMED',
        ?, ?, ?
      WHERE EXISTS (
        SELECT 1
        FROM password_reset_tokens t
        JOIN user_credentials c
          ON c.user_id = t.user_id
        WHERE t.reset_token_id = ?
          AND t.consumed_at = ?
          AND c.credential_version = ?
      )
    `).bind(
      createId(),
      userId,
      resetTokenId,
      requestId,
      JSON.stringify({ credentialVersion: newVersion }),
      timestamp,
      resetTokenId,
      timestamp,
      newVersion
    )
  );

  // 6. Record the password change in the authentication audit trail.
  statements.push(
    db.prepare(`
      INSERT INTO user_auth_events (
        auth_event_id,
        user_id,
        event_type,
        actor_type,
        actor_id,
        reason,
        request_id,
        event_data_json,
        occurred_at
      )
      SELECT
        ?, ?, 'PASSWORD_CHANGED',
        'SERVICE', 'password-reset-confirm-service',
        'PASSWORD_RESET',
        ?, ?, ?
      WHERE EXISTS (
        SELECT 1
        FROM user_credentials c
        WHERE c.user_id = ?
          AND c.credential_version = ?
      )
    `).bind(
      createId(),
      userId,
      requestId,
      JSON.stringify({ credentialVersion: newVersion }),
      timestamp,
      userId,
      newVersion
    )
  );

  // 7. Record session revocation when sessions were affected.
  statements.push(
    db.prepare(`
      INSERT INTO user_auth_events (
        auth_event_id,
        user_id,
        event_type,
        actor_type,
        actor_id,
        reason,
        request_id,
        event_data_json,
        occurred_at
      )
      SELECT
        ?, ?, 'SESSION_REVOKED',
        'SERVICE', 'password-reset-confirm-service',
        'PASSWORD_RESET',
        ?, ?, ?
      WHERE EXISTS (
        SELECT 1
        FROM user_sessions
        WHERE user_id = ?
          AND revoked_at = ?
          AND revocation_reason = 'PASSWORD_RESET'
      )
    `).bind(
      createId(),
      userId,
      requestId,
      JSON.stringify({ reason: "PASSWORD_RESET" }),
      timestamp,
      userId,
      timestamp
    )
  );

  // Cloudflare D1 batch executes these statements transactionally.
  const results = await db.batch(statements);

  // A concurrent request may have consumed the token first.
  if (getChanges(results[0]) !== 1) {
    return { success: false };
  }

  // These conditions should hold whenever token consumption succeeds.
  // Treat unexpected results as an internal failure.
  if (getChanges(results[1]) !== 1) {
    throw new Error("Password credential update did not complete.");
  }

  return { success: true };
}
