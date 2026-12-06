
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  createLoginEmailFingerprints
} from "../src/security/identity-fingerprint.js";
import {
  requestPasswordReset
} from "../src/security/password-reset-service.js";

import {
  confirmPasswordReset
} from "../src/security/password-reset-confirm-service.js";

import {
  verifyPassword
} from "../src/security/password-hasher.js";

import {
  generateResetToken,
  digestResetToken
} from "../src/security/reset-token.js";

const NOW = new Date().toISOString();

const IDENTITY_SECRET =
  "password-reset-identity-secret-at-least-32-bytes";

const RESET_SECRET =
  "password-reset-token-secret-at-least-32-bytes";

const RATE_SECRET =
  "password-reset-rate-limit-secret-at-least-32-bytes";

const KEY_RING = {
  V1: IDENTITY_SECRET
};

const migrations = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0004_identity_registry.sql",
  "0007_account_linking.sql",
  "0008_audit_and_idempotency.sql",
  "0009_user_authentication.sql",
  "0010_password_reset_recovery.sql",
  "0011_password_reset_api_recovery.sql",
  "0012_password_reset_rate_limits.sql",
  "0013_password_reset_confirmation_rate_limits.sql",
  "0016_admin_role_assignments.sql"  
].map(name =>
  readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8")
);

class D1Statement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.values = [];
  }

  bind(...values) {
    this.values = values;
    return this;
  }

  async first() {
    return this.db.prepare(this.sql).get(...this.values) ?? null;
  }

  async all() {
    return {
      results: this.db.prepare(this.sql).all(...this.values)
    };
  }

  async run() {
    const result = this.db.prepare(this.sql).run(...this.values);

    return {
      meta: {
        changes: Number(result.changes)
      }
    };
  }
}

class SQLiteD1 {
  constructor(sqlite) {
    this.sqlite = sqlite;
  }

  prepare(sql) {
    return new D1Statement(this.sqlite, sql);
  }

  async batch(statements) {
    this.sqlite.exec("BEGIN IMMEDIATE");

    try {
      const results = statements.map(statement => {
        const prepared = this.sqlite.prepare(statement.sql);

        if (/\bRETURNING\b/i.test(statement.sql)) {
          return {
            results: prepared.all(...statement.values)
          };
        }

        const result = prepared.run(...statement.values);

        return {
          meta: {
            changes: Number(result.changes)
          }
        };
      });

      this.sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }
}

async function createFixture() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");

  for (const migration of migrations) {
    sqlite.exec(migration);
  }

  return {
    sqlite,
    db: new SQLiteD1(sqlite)
  };
}

async function addAccount(
  fixture,
  {
    userId,
    individualId,
    email,
    accountStatus = "ACTIVE"
  }
) {
  const { sqlite } = fixture;

  sqlite.prepare(`
    INSERT INTO individuals (
      individual_id,
      created_by,
      updated_by
    )
    VALUES (?, 'integration-test', 'integration-test')
  `).run(individualId);

  sqlite.prepare(`
    INSERT INTO user_accounts (
      user_id,
      account_status,
      created_by,
      updated_by
    )
    VALUES (?, ?, 'integration-test', 'integration-test')
  `).run(userId, accountStatus);

  sqlite.prepare(`
    INSERT INTO user_credentials (
      credential_id,
      user_id,
      password_hash,
      hash_algorithm,
      hash_parameters_json,
      credential_version,
      created_by,
      updated_by
    )
    VALUES (?, ?, ?, 'ARGON2ID', '{}', 1, 'integration-test', 'integration-test')
  `).run(
    `credential-${userId}`,
    userId,
    "x".repeat(32)
  );

  sqlite.prepare(`
    INSERT INTO individual_account_links (
      link_id,
      individual_id,
      user_id,
      link_status,
      created_by,
      updated_by
    )
    VALUES (?, ?, ?, 'ACTIVE', 'integration-test', 'integration-test')
  `).run(
    `link-${userId}`,
    individualId,
    userId
  );

  const fingerprints = await createLoginEmailFingerprints(
    email,
    KEY_RING,
    { issuerScope: "GLOBAL" }
  );

  for (const item of fingerprints) {
    const claimId = `claim-${userId}-${item.keyVersion}`;
    const fingerprintId = `fingerprint-${userId}-${item.keyVersion}`;

    sqlite.prepare(`
      INSERT INTO identity_claims (
        claim_id,
        individual_id,
        identity_type,
        issuer_scope,
        claim_status,
        verified_at,
        created_by,
        updated_by
      )
      VALUES (?, ?, 'LOGIN_EMAIL', 'GLOBAL', 'VERIFIED', ?, 'integration-test', 'integration-test')
    `).run(claimId, individualId, NOW);

    sqlite.prepare(`
      INSERT INTO identity_fingerprints (
        fingerprint_id,
        claim_id,
        key_version,
        fingerprint,
        normalization_version
      )
      VALUES (?, ?, ?, ?, ?)
    `).run(
      fingerprintId,
      claimId,
      item.keyVersion,
      item.fingerprint,
      item.normalizationVersion
    );

    sqlite.prepare(`
      INSERT INTO identity_claim_slots (
        slot_id,
        claim_id,
        fingerprint_id,
        key_version,
        fingerprint,
        identity_type,
        issuer_scope
      )
      VALUES (?, ?, ?, ?, ?, 'LOGIN_EMAIL', 'GLOBAL')
    `).run(
      `slot-${userId}-${item.keyVersion}`,
      claimId,
      fingerprintId,
      item.keyVersion,
      item.fingerprint
    );
  }
}

function addActiveSession(fixture, userId) {
  const createdAt = new Date(NOW);
  const idleExpiresAt = new Date(
    createdAt.getTime() + 30 * 60 * 1000
  );
  const absoluteExpiresAt = new Date(
    createdAt.getTime() + 12 * 60 * 60 * 1000
  );

  fixture.sqlite.prepare(`
    INSERT INTO user_sessions (
      session_id,
      user_id,
      token_hash,
      credential_version,
      created_at,
      last_seen_at,
      idle_expires_at,
      absolute_expires_at,
      created_by
    )
    VALUES (?, ?, ?, 1, ?, ?, ?, ?, 'integration-test')
  `).run(
    `session-${userId}`,
    userId,
    (userId + "-session-token-hash").padEnd(64, "x"),
    createdAt.toISOString(),
    createdAt.toISOString(),
    idleExpiresAt.toISOString(),
    absoluteExpiresAt.toISOString()
  );
}

async function runPasswordResetScenario({
  fixture,
  userId,
  email,
  expectedRole = null
}) {
  let deliveredEmail = null;

  addActiveSession(fixture, userId);

  const requestResult = await requestPasswordReset({
    db: fixture.db,
    email,
    clientIp: "203.0.113.10",
    keyRing: KEY_RING,
    tokenHmacSecret: RESET_SECRET,
    rateLimitHmacSecret: RATE_SECRET,
    baseUrl: "https://core.test/reset-password",
    requestId: `request-${userId}`,
    now: new Date(),
    sendEmail: async message => {
      deliveredEmail = message;
    }
  });

  assert.ok(requestResult.message);
  assert.ok(deliveredEmail);
  assert.equal(deliveredEmail.to, email);

  const resetUrl = new URL(deliveredEmail.resetUrl);
  const rawToken = resetUrl.searchParams.get("token");

  assert.ok(rawToken);
  assert.ok(rawToken.length >= 32);

  const tokenRecord = fixture.sqlite.prepare(`
    SELECT
      user_id,
      token_digest,
      delivery_status,
      consumed_at,
      revoked_at
    FROM password_reset_tokens
    WHERE user_id = ?
  `).get(userId);

  assert.ok(tokenRecord);
  assert.equal(tokenRecord.delivery_status, "SENT");
  assert.notEqual(tokenRecord.token_digest, rawToken);
  assert.equal(tokenRecord.consumed_at, null);
  assert.equal(tokenRecord.revoked_at, null);

  const newPassword = "NewStrongPassword-2026!";

  const confirmation = await confirmPasswordReset({
    db: fixture.db,
    token: rawToken,
    newPassword,
    tokenHmacSecret: RESET_SECRET,
    requestId: `confirm-${userId}`
  });

  assert.equal(confirmation.success, true);

  const credential = fixture.sqlite.prepare(`
    SELECT
      password_hash,
      hash_algorithm,
      credential_version
    FROM user_credentials
    WHERE user_id = ?
  `).get(userId);

  assert.equal(credential.hash_algorithm, "ARGON2ID");
  assert.equal(credential.credential_version, 2);

  assert.equal(
    await verifyPassword(newPassword, credential.password_hash),
    true
  );

  const session = fixture.sqlite.prepare(`
    SELECT revoked_at, revocation_reason
    FROM user_sessions
    WHERE user_id = ?
  `).get(userId);

  assert.ok(session.revoked_at);
  assert.equal(session.revocation_reason, "PASSWORD_RESET");

  const consumedToken = fixture.sqlite.prepare(`
    SELECT consumed_at
    FROM password_reset_tokens
    WHERE user_id = ?
  `).get(userId);

  assert.ok(consumedToken.consumed_at);

  const completedEvent = fixture.sqlite.prepare(`
    SELECT COUNT(*) AS total
    FROM password_recovery_events
    WHERE user_id = ?
      AND event_type = 'PASSWORD_RESET_COMPLETED'
  `).get(userId);

  assert.equal(completedEvent.total, 1);

  const passwordEvent = fixture.sqlite.prepare(`
    SELECT COUNT(*) AS total
    FROM user_auth_events
    WHERE user_id = ?
      AND event_type = 'PASSWORD_CHANGED'
  `).get(userId);

  assert.equal(passwordEvent.total, 1);

  if (expectedRole === "SUPER_ADMIN") {
    const role = fixture.sqlite.prepare(`
      SELECT role_code, scope_type, assignment_status
      FROM admin_role_assignments
      WHERE user_id = ?
        AND role_code = 'SUPER_ADMIN'
    `).get(userId);

    assert.ok(role);
    assert.equal(role.scope_type, "GLOBAL");
    assert.equal(role.assignment_status, "ACTIVE");

    const bootstrap = fixture.sqlite.prepare(`
      SELECT bootstrap_status, bootstrap_user_id
      FROM super_admin_bootstrap_state
      WHERE singleton_id = 1
    `).get();

    assert.equal(bootstrap.bootstrap_status, "COMPLETED");
    assert.equal(bootstrap.bootstrap_user_id, userId);
  }
  return rawToken;
}

test("Normal user can reset password and old sessions are revoked", async () => {
  const fixture = await createFixture();

  try {
    await addAccount(fixture, {
      userId: "normal-reset-user",
      individualId: "normal-reset-individual",
      email: "normal-reset@example.com"
    });

    await runPasswordResetScenario({
      fixture,
      userId: "normal-reset-user",
      email: "normal-reset@example.com"
    });
  } finally {
    fixture.sqlite.close();
  }
});

test("Activated Super Admin can reset password without losing role", async () => {
  const fixture = await createFixture();

  try {
    await addAccount(fixture, {
      userId: "super-reset-user",
      individualId: "super-reset-individual",
      email: "al.masri.ent@gmail.com"
    });

    fixture.sqlite.prepare(`
      INSERT INTO admin_role_assignments (
        assignment_id,
        user_id,
        role_code,
        scope_type,
        country_code,
        assignment_status,
        granted_by,
        granted_at
      )
      VALUES (
        'super-reset-role',
        'super-reset-user',
        'SUPER_ADMIN',
        'GLOBAL',
        NULL,
        'ACTIVE',
        'bootstrap',
        ?
      )
    `).run(NOW);

    fixture.sqlite.prepare(`
      UPDATE super_admin_bootstrap_state
      SET bootstrap_status = 'COMPLETED',
          bootstrap_user_id = 'super-reset-user',
          attempt_id = 'integration-bootstrap',
          completed_at = ?
      WHERE singleton_id = 1
    `).run(NOW);

    await runPasswordResetScenario({
      fixture,
      userId: "super-reset-user",
      email: "al.masri.ent@gmail.com",
      expectedRole: "SUPER_ADMIN"
    });
  } finally {
    fixture.sqlite.close();
  }
});


test("Password reset rejects an incorrect token", async () => {
  const fixture = await createFixture();

  try {
    await addAccount(fixture, {
      userId: "wrong-token-user",
      individualId: "wrong-token-individual",
      email: "wrong-token@example.com"
    });

    const result = await confirmPasswordReset({
      db: fixture.db,
      token: generateResetToken(),
      newPassword: "AnotherStrongPassword-2026!",
      tokenHmacSecret: RESET_SECRET,
      requestId: "wrong-token-confirm"
    });

    assert.equal(result.success, false);

    const credential = fixture.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = ?
    `).get("wrong-token-user");

    assert.equal(credential.credential_version, 1);
  } finally {
    fixture.sqlite.close();
  }
});

test("Password reset rejects an expired token", async () => {
  const fixture = await createFixture();

  try {
    await addAccount(fixture, {
      userId: "expired-token-user",
      individualId: "expired-token-individual",
      email: "expired-token@example.com"
    });

    const rawToken = generateResetToken();
    const digest = await digestResetToken(
      rawToken,
      RESET_SECRET
    );


    fixture.sqlite.prepare(`
      INSERT INTO password_reset_tokens (
        reset_token_id,
        user_id,
        token_digest,
        credential_version,
        issued_at,
        expires_at,
        created_by,
        delivery_status
      )
      VALUES (?, ?, ?, 1, ?, ?, ?, 'PENDING')
    `).run(
      "expired-reset-token",
      "expired-token-user",
      digest,
      "2020-01-01T00:00:00.000Z",
      "2020-01-01T00:15:00.000Z",
      "integration-test"
    );

    fixture.sqlite.prepare(`
      UPDATE password_reset_tokens
      SET delivery_status = 'SENT'
      WHERE reset_token_id = ?
    `).run("expired-reset-token");


    const result = await confirmPasswordReset({
      db: fixture.db,
      token: rawToken,
      newPassword: "AnotherStrongPassword-2026!",
      tokenHmacSecret: RESET_SECRET,
      requestId: "expired-token-confirm"
    });

    assert.equal(result.success, false);

    const credential = fixture.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = ?
    `).get("expired-token-user");

    assert.equal(credential.credential_version, 1);
  } finally {
    fixture.sqlite.close();
  }
});

test("Password reset token cannot be reused", async () => {
  const fixture = await createFixture();

  try {
    await addAccount(fixture, {
      userId: "reuse-token-user",
      individualId: "reuse-token-individual",
      email: "reuse-token@example.com"
    });

    const rawToken = await runPasswordResetScenario({
      fixture,
      userId: "reuse-token-user",
      email: "reuse-token@example.com"
    });

    const secondAttempt = await confirmPasswordReset({
      db: fixture.db,
      token: rawToken,
      newPassword: "ThirdStrongPassword-2026!",
      tokenHmacSecret: RESET_SECRET,
      requestId: "reuse-token-confirm"
    });

    assert.equal(secondAttempt.success, false);

    const credential = fixture.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = ?
    `).get("reuse-token-user");

    assert.equal(credential.credential_version, 2);
  } finally {
    fixture.sqlite.close();
  }
});


test("Email delivery failure revokes the password reset token", async () => {
  const fixture = await createFixture();

  try {
    await addAccount(fixture, {
      userId: "email-failure-user",
      individualId: "email-failure-individual",
      email: "email-failure@example.com"
    });

    let attemptedEmail = null;

    const result = await requestPasswordReset({
      db: fixture.db,
      email: "email-failure@example.com",
      clientIp: "203.0.113.20",
      keyRing: KEY_RING,
      tokenHmacSecret: RESET_SECRET,
      rateLimitHmacSecret: RATE_SECRET,
      baseUrl: "https://core.test/reset-password",
      requestId: "email-failure-request",
      now: new Date(),
      sendEmail: async message => {
        attemptedEmail = message;
        throw new Error("Simulated email delivery failure");
      }
    });

    assert.ok(result.message);
    assert.ok(attemptedEmail);

    const rawToken = new URL(
      attemptedEmail.resetUrl
    ).searchParams.get("token");

    const tokenRecord = fixture.sqlite.prepare(`
      SELECT
        delivery_status,
        revoked_at,
        revocation_reason
      FROM password_reset_tokens
      WHERE user_id = ?
    `).get("email-failure-user");

    assert.equal(tokenRecord.delivery_status, "FAILED");
    assert.ok(tokenRecord.revoked_at);
    assert.equal(
      tokenRecord.revocation_reason,
      "EMAIL_DELIVERY_FAILED"
    );

    const revokedEvent = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM password_recovery_events
      WHERE user_id = ?
        AND event_type = 'RESET_TOKEN_REVOKED'
        AND reason = 'EMAIL_DELIVERY_FAILED'
    `).get("email-failure-user");

    assert.equal(revokedEvent.total, 1);

    const confirmation = await confirmPasswordReset({
      db: fixture.db,
      token: rawToken,
      newPassword: "AnotherStrongPassword-2026!",
      tokenHmacSecret: RESET_SECRET,
      requestId: "email-failure-confirm"
    });

    assert.equal(confirmation.success, false);
  } finally {
    fixture.sqlite.close();
  }
});

test("Concurrent password reset confirmations allow only one success", async () => {
  const fixture = await createFixture();

  try {
    await addAccount(fixture, {
      userId: "concurrent-reset-user",
      individualId: "concurrent-reset-individual",
      email: "concurrent-reset@example.com"
    });

    let deliveredEmail = null;

    await requestPasswordReset({
      db: fixture.db,
      email: "concurrent-reset@example.com",
      clientIp: "203.0.113.21",
      keyRing: KEY_RING,
      tokenHmacSecret: RESET_SECRET,
      rateLimitHmacSecret: RATE_SECRET,
      baseUrl: "https://core.test/reset-password",
      requestId: "concurrent-reset-request",
      now: new Date(),
      sendEmail: async message => {
        deliveredEmail = message;
      }
    });

    assert.ok(deliveredEmail);

    const rawToken = new URL(
      deliveredEmail.resetUrl
    ).searchParams.get("token");

    const results = await Promise.all([
      confirmPasswordReset({
        db: fixture.db,
        token: rawToken,
        newPassword: "FirstStrongPassword-2026!",
        tokenHmacSecret: RESET_SECRET,
        requestId: "concurrent-confirm-one"
      }),
      confirmPasswordReset({
        db: fixture.db,
        token: rawToken,
        newPassword: "SecondStrongPassword-2026!",
        tokenHmacSecret: RESET_SECRET,
        requestId: "concurrent-confirm-two"
      })
    ]);

    const successes = results.filter(
      result => result.success === true
    );

    assert.equal(successes.length, 1);

    const credential = fixture.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = ?
    `).get("concurrent-reset-user");

    assert.equal(credential.credential_version, 2);

    const completed = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM password_recovery_events
      WHERE user_id = ?
        AND event_type = 'PASSWORD_RESET_COMPLETED'
    `).get("concurrent-reset-user");

    assert.equal(completed.total, 1);
  } finally {
    fixture.sqlite.close();
  }
});


