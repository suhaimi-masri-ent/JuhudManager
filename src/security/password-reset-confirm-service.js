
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

async function findEligibleToken(db, tokenDigest, timestamp) {
  return db.prepare(`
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
}

function createTokenConsumptionGuard(
  db,
  {
    userId,
    resetTokenId,
    requestId,
    timestamp
  }
) {
  return db.prepare(`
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
      ?, ?, ?,
      CASE
        WHEN changes() = 1 THEN 'RESET_TOKEN_CONSUMED'
        ELSE 'INVALID'
      END,
      'SERVICE',
      'password-reset-confirm-service',
      'PASSWORD_RESET_CONFIRMED',
      ?, ?, ?
  `).bind(
    createId(),
    userId,
    resetTokenId,
    requestId,
    JSON.stringify({ consumed: true }),
    timestamp
  );
}

function createCredentialUpdateGuard(
  db,
  {
    userId,
    requestId,
    newVersion,
    timestamp
  }
) {
  return db.prepare(`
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
      ?, ?,
      CASE
        WHEN changes() = 1 THEN 'PASSWORD_CHANGED'
        ELSE 'INVALID'
      END,
      'SERVICE',
      'password-reset-confirm-service',
      'PASSWORD_RESET',
      ?, ?, ?
  `).bind(
    createId(),
    userId,
    requestId,
    JSON.stringify({ credentialVersion: newVersion }),
    timestamp
  );
}

export async function confirmPasswordReset({
  db,
  token,
  newPassword,
  tokenHmacSecret,
  requestId = null
}) {
  validateDependencies({ db, tokenHmacSecret });

  if (!isValidResetTokenFormat(token)) {
    return { success: false };
  }

  const timestamp = getTimestamp();

  const tokenDigest = await digestResetToken(
    token,
    tokenHmacSecret
  );

  const resetRecord = await findEligibleToken(
    db,
    tokenDigest,
    timestamp
  );

  if (!resetRecord) {
    return { success: false };
  }

  // Use the established Argon2id implementation and password policy.
  const password = await hashPassword(newPassword);

  const resetTokenId = resetRecord.reset_token_id;
  const userId = resetRecord.user_id;
  const oldVersion = resetRecord.credential_version;
  const newVersion = oldVersion + 1;

  const statements = [];

  // 1. Consume the token conditionally and exactly once.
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

  // 2. Force rollback if token consumption changed zero or multiple rows.
  statements.push(
    createTokenConsumptionGuard(db, {
      userId,
      resetTokenId,
      requestId,
      timestamp
    })
  );

  // 3. Update the password and increment credential_version once.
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

  // 4. Force rollback if the credential update did not affect exactly one row.
  statements.push(
    createCredentialUpdateGuard(db, {
      userId,
      requestId,
      newVersion,
      timestamp
    })
  );

  // 5. Revoke every session that is still active.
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

  // 6. Record session revocation only if at least one session was affected.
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
        'SERVICE',
        'password-reset-confirm-service',
        'PASSWORD_RESET',
        ?, ?, ?
      WHERE changes() > 0
    `).bind(
      createId(),
      userId,
      requestId,
      JSON.stringify({ reason: "PASSWORD_RESET" }),
      timestamp
    )
  );

  // 7. Record completion. An unexpected missing prerequisite aborts the batch.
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
        ?, ?, ?,
        CASE
          WHEN EXISTS (
            SELECT 1
            FROM password_reset_tokens t
            JOIN user_credentials c
              ON c.user_id = t.user_id
            WHERE t.reset_token_id = ?
              AND t.consumed_at = ?
              AND c.credential_version = ?
          )
          THEN 'PASSWORD_RESET_COMPLETED'
          ELSE 'INVALID'
        END,
        'SERVICE',
        'password-reset-confirm-service',
        'PASSWORD_RESET_CONFIRMED',
        ?, ?, ?
    `).bind(
      createId(),
      userId,
      resetTokenId,
      resetTokenId,
      timestamp,
      newVersion,
      requestId,
      JSON.stringify({ credentialVersion: newVersion }),
      timestamp
    )
  );

  try {
    await db.batch(statements);
    return { success: true };
  } catch (error) {
    // A concurrent request may have consumed the token first.
    // Return an ordinary failure only if the token is now ineligible.
    let stillEligible;

    try {
      stillEligible = await findEligibleToken(
        db,
        tokenDigest,
        getTimestamp()
      );
    } catch {
      throw error;
    }

    if (!stillEligible) {
      return { success: false };
    }

    // Preserve genuine database or unexpected integrity errors.
    throw error;
  }
}
