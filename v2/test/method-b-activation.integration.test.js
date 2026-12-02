
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

import { hashValue } from "../src/auth/crypto.js";

// Mock hanya lapisan Argon2 supaya ujian ini fokus pada
// transaksi D1, pengesahan kod dan keselamatan lifecycle.
mock.module("../src/auth/password.js", {
  exports: {
    validatePassword(password) {
      if (
        typeof password !== "string" ||
        Array.from(password).length < 12 ||
        new TextEncoder().encode(password).length > 1024
      ) {
        const error = new Error("Invalid test password.");
        error.status = 400;
        throw error;
      }
    },

    async hashPassword(password) {
      return `test-argon2id-hash-${password.length}`;
    }
  }
});

const {
  completeMethodBActivation
} = await import("../src/auth/method-b-activation.js");

const SECRET = "integration-test-hmac-secret";
const CODE = "123456789012";
const WRONG_CODE = "999999999999";
const PASSWORD = "SecureTestPassword123!";

const USER_ID = "method-b-user";
const ADMIN_ID = "method-b-admin";
const CODE_ID = "11111111-1111-4111-8111-111111111111";

const NOW = new Date().toISOString();
const FUTURE = new Date(
  Date.now() + 24 * 60 * 60 * 1000
).toISOString();

class D1Statement {
  constructor(database, sql) {
    this.database = database;
    this.sql = sql;
    this.args = [];
  }

  bind(...args) {
    this.args = args;
    return this;
  }

  first() {
    return this.database.sqlite
      .prepare(this.sql)
      .get(...this.args) ?? null;
  }

  run() {
    const result = this.database.sqlite
      .prepare(this.sql)
      .run(...this.args);

    return {
      meta: {
        changes: Number(result.changes)
      }
    };
  }
}

// SQLite adapter yang meniru operasi D1 yang digunakan
// oleh service, termasuk atomic batch dengan rollback.
class TestD1 {
  constructor(sqlite) {
    this.sqlite = sqlite;
  }

  prepare(sql) {
    return new D1Statement(this, sql);
  }

  async batch(statements) {
    this.sqlite.exec("BEGIN IMMEDIATE");

    try {
      const results = statements.map(statement =>
        statement.run()
      );

      this.sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      try {
        this.sqlite.exec("ROLLBACK");
      } catch {
        // Kekalkan ralat asal.
      }

      throw error;
    }
  }
}

function createDatabase() {
  const sqlite = new DatabaseSync(":memory:");

  sqlite.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE users (
      user_id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT,
      account_status TEXT NOT NULL
        CHECK (account_status IN ('ACTIVE','SUSPENDED','DISABLED')),
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE user_registration_reviews (
      user_id TEXT PRIMARY KEY REFERENCES users(user_id),
      registration_method TEXT NOT NULL,
      registration_status TEXT NOT NULL,
      reviewed_by TEXT REFERENCES users(user_id),
      reviewed_at TEXT
    );

    CREATE TABLE user_auth_identities (
      user_id TEXT NOT NULL REFERENCES users(user_id),
      identity_type TEXT NOT NULL,
      verification_status TEXT NOT NULL,
      verification_method TEXT,
      verified_by TEXT REFERENCES users(user_id),
      verified_at TEXT,
      expires_at TEXT
    );

    CREATE TABLE user_credentials (
      credential_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(user_id),
      credential_type TEXT NOT NULL
        CHECK (credential_type = 'PASSWORD'),
      password_hash TEXT NOT NULL
        CHECK (length(trim(password_hash)) > 0),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      revoked_at TEXT
    );

    CREATE UNIQUE INDEX uq_user_active_password
    ON user_credentials(user_id, credential_type)
    WHERE revoked_at IS NULL;

    CREATE TABLE method_b_activation_codes (
      activation_code_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(user_id),
      code_hash TEXT NOT NULL UNIQUE,
      hash_key_version INTEGER NOT NULL,
      issued_by TEXT NOT NULL REFERENCES users(user_id),
      issue_reason TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      attempt_count INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      consumed_at TEXT,
      invalidated_at TEXT,
      created_at TEXT NOT NULL,
      CHECK (attempt_count >= 0),
      CHECK (attempt_count <= max_attempts),
      CHECK (consumed_at IS NULL OR invalidated_at IS NULL)
    );

    CREATE UNIQUE INDEX uq_method_b_activation_active
    ON method_b_activation_codes(user_id)
    WHERE consumed_at IS NULL AND invalidated_at IS NULL;    

    CREATE TRIGGER trg_activation_attempt_guard
    BEFORE UPDATE OF attempt_count ON method_b_activation_codes
    WHEN NEW.attempt_count <> OLD.attempt_count
     AND (
       NEW.attempt_count <> OLD.attempt_count + 1
       OR OLD.attempt_count >= OLD.max_attempts
     )
    BEGIN
      SELECT RAISE(ABORT, 'Invalid attempt increment.');
    END;

    CREATE TRIGGER trg_activation_consume_guard
    BEFORE UPDATE OF consumed_at ON method_b_activation_codes
    WHEN OLD.consumed_at IS NULL
     AND NEW.consumed_at IS NOT NULL
    BEGIN
      SELECT CASE
        WHEN NEW.invalidated_at IS NOT NULL
          OR NEW.expires_at <= NEW.consumed_at
          OR NEW.attempt_count >= NEW.max_attempts
          OR NOT EXISTS (
            SELECT 1
            FROM user_registration_reviews r
            JOIN users u ON u.user_id = r.user_id
            JOIN user_auth_identities i ON i.user_id = r.user_id
            WHERE r.user_id = NEW.user_id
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
              AND NOT EXISTS (
                SELECT 1
                FROM user_credentials c
                WHERE c.user_id = u.user_id
                  AND c.credential_type = 'PASSWORD'
                  AND c.revoked_at IS NULL
              )
          )
        THEN RAISE(ABORT, 'Activation is not eligible.')
      END;
    END;

    CREATE TABLE auth_events (
      event_id TEXT PRIMARY KEY,
      user_id TEXT REFERENCES users(user_id),
      session_id TEXT,
      event_type TEXT NOT NULL,
      event_status TEXT NOT NULL,
      event_details TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE audit_logs (
      audit_id TEXT PRIMARY KEY,
      actor_user_id TEXT REFERENCES users(user_id),
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      before_json TEXT,
      after_json TEXT,
      reason TEXT,
      created_at TEXT NOT NULL
    );

    INSERT INTO users (
      user_id, full_name, email, account_status
    ) VALUES
      ('${ADMIN_ID}', 'Test Admin', NULL, 'ACTIVE'),
      ('${USER_ID}', 'Test Method B User', NULL, 'DISABLED');

    INSERT INTO user_registration_reviews (
      user_id,
      registration_method,
      registration_status,
      reviewed_by,
      reviewed_at
    ) VALUES (
      '${USER_ID}',
      'METHOD_B',
      'APPROVED',
      '${ADMIN_ID}',
      '${NOW}'
    );

    INSERT INTO user_auth_identities (
      user_id,
      identity_type,
      verification_status,
      verification_method,
      verified_by,
      verified_at,
      expires_at
    ) VALUES (
      '${USER_ID}',
      'NATIONAL_ID',
      'VERIFIED',
      'ADMIN_MANUAL',
      '${ADMIN_ID}',
      '${NOW}',
      NULL
    );
  `);

  return {
    sqlite,
    db: new TestD1(sqlite)
  };
}

async function seedActivation(db, options = {}) {
  const code = options.code ?? CODE;
  const codeId = options.codeId ?? CODE_ID;
  const expiresAt = options.expiresAt ?? FUTURE;

  const codeHash = await hashValue(
    SECRET,
    `method-b-activation:v1:${code}`
  );

  db.prepare(`
    INSERT INTO method_b_activation_codes (
      activation_code_id,
      user_id,
      code_hash,
      hash_key_version,
      issued_by,
      issue_reason,
      expires_at,
      attempt_count,
      max_attempts,
      consumed_at,
      invalidated_at,
      created_at
    )
    VALUES (?, ?, ?, 1, ?, 'Integration test', ?, 0, 5, NULL, NULL, ?)
  `).bind(
    codeId,
    USER_ID,
    codeHash,
    ADMIN_ID,
    expiresAt,
    NOW
  ).run();

  return { codeId, code };
}

function activationInput(db, activation, overrides = {}) {
  return {
    db,
    env: { HMAC_SECRET: SECRET },
    activationCodeId: activation.codeId,
    activationCode: activation.code,
    password: PASSWORD,
    ...overrides
  };
}

function closeDatabase(fixture) {
  fixture.sqlite.close();
}

test("successful activation consumes code, sets password and activates LIMITED account", async () => {
  const fixture = createDatabase();

  try {
    const activation = await seedActivation(fixture.db);

    const result = await completeMethodBActivation(
      activationInput(fixture.db, activation)
    );

    assert.equal(result.passwordSet, true);
    assert.equal(result.userId, USER_ID);
    assert.equal(result.accountStatus, "ACTIVE");
    assert.equal(result.registrationStatus, "APPROVED");
    assert.equal(result.accessLevel, "LIMITED");
    assert.equal(result.nextStep, "LOGIN_LIMITED_ACCESS");

    const user = fixture.sqlite.prepare(`
      SELECT account_status
      FROM users
      WHERE user_id = ?
    `).get(USER_ID);

    assert.equal(user.account_status, "ACTIVE");

    const code = fixture.sqlite.prepare(`
      SELECT consumed_at, attempt_count
      FROM method_b_activation_codes
      WHERE activation_code_id = ?
    `).get(activation.codeId);

    assert.ok(code.consumed_at);
    assert.equal(code.attempt_count, 0);

    const credential = fixture.sqlite.prepare(`
      SELECT credential_type, password_hash
      FROM user_credentials
      WHERE user_id = ?
        AND revoked_at IS NULL
    `).get(USER_ID);

    assert.equal(credential.credential_type, "PASSWORD");
    assert.match(credential.password_hash, /^test-argon2id-hash-/);

    const event = fixture.sqlite.prepare(`
      SELECT event_type, event_status
      FROM auth_events
      WHERE user_id = ?
    `).get(USER_ID);

    assert.equal(event.event_type, "PASSWORD_SETUP");
    assert.equal(event.event_status, "SUCCESS");

    const audit = fixture.sqlite.prepare(`
      SELECT action, before_json, after_json, reason
      FROM audit_logs
      WHERE entity_id = ?
    `).get(USER_ID);

    assert.equal(audit.action, "METHOD_B_ACCOUNT_ACTIVATED");
    assert.match(audit.before_json, /DISABLED/);
    assert.match(audit.after_json, /ACTIVE/);
    assert.match(audit.after_json, /LIMITED/);

    const auditText = JSON.stringify(audit);

    assert.equal(auditText.includes(CODE), false);
    assert.equal(auditText.includes(PASSWORD), false);
  } finally {
    closeDatabase(fixture);
  }
});

test("five incorrect codes exhaust the allowance and block further attempts", async () => {
  const fixture = createDatabase();

  try {
    const activation = await seedActivation(fixture.db);

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      await assert.rejects(
        completeMethodBActivation(
          activationInput(fixture.db, activation, {
            activationCode: WRONG_CODE
          })
        ),
        error => error.status === 400
      );
    }

    const row = fixture.sqlite.prepare(`
      SELECT attempt_count, consumed_at
      FROM method_b_activation_codes
      WHERE activation_code_id = ?
    `).get(activation.codeId);

    assert.equal(row.attempt_count, 5);
    assert.equal(row.consumed_at, null);

    await assert.rejects(
      completeMethodBActivation(
        activationInput(fixture.db, activation)
      ),
      error => error.status === 409
    );

    const user = fixture.sqlite.prepare(`
      SELECT account_status FROM users WHERE user_id = ?
    `).get(USER_ID);

    assert.equal(user.account_status, "DISABLED");

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM user_credentials
        WHERE user_id = ?
      `).get(USER_ID).total,
      0
    );
  } finally {
    closeDatabase(fixture);
  }
});

test("expired activation code cannot be consumed", async () => {
  const fixture = createDatabase();

  try {
    const expiredAt = new Date(
      Date.now() - 60 * 1000
    ).toISOString();

    const activation = await seedActivation(fixture.db, {
      expiresAt: expiredAt
    });

    await assert.rejects(
      completeMethodBActivation(
        activationInput(fixture.db, activation)
      ),
      error => error.status === 409
    );

    const row = fixture.sqlite.prepare(`
      SELECT consumed_at, attempt_count
      FROM method_b_activation_codes
      WHERE activation_code_id = ?
    `).get(activation.codeId);

    assert.equal(row.consumed_at, null);
    assert.equal(row.attempt_count, 0);
  } finally {
    closeDatabase(fixture);
  }
});

test("consumed activation code cannot be reused", async () => {
  const fixture = createDatabase();

  try {
    const activation = await seedActivation(fixture.db);

    await completeMethodBActivation(
      activationInput(fixture.db, activation)
    );

    await assert.rejects(
      completeMethodBActivation(
        activationInput(fixture.db, activation)
      ),
      error => error.status === 409
    );

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM user_credentials
        WHERE user_id = ?
          AND revoked_at IS NULL
      `).get(USER_ID).total,
      1
    );

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM audit_logs
        WHERE action = 'METHOD_B_ACCOUNT_ACTIVATED'
          AND entity_id = ?
      `).get(USER_ID).total,
      1
    );
  } finally {
    closeDatabase(fixture);
  }
});

test("audit failure rolls back code consumption, password and account activation", async () => {
  const fixture = createDatabase();

  try {
    const activation = await seedActivation(fixture.db);

    fixture.sqlite.exec(`
      CREATE TRIGGER trg_test_reject_activation_audit
      BEFORE INSERT ON audit_logs
      BEGIN
        SELECT RAISE(ABORT, 'Simulated audit failure.');
      END;
    `);

    await assert.rejects(
      completeMethodBActivation(
        activationInput(fixture.db, activation)
      ),
      /Simulated audit failure/
    );

    const code = fixture.sqlite.prepare(`
      SELECT consumed_at
      FROM method_b_activation_codes
      WHERE activation_code_id = ?
    `).get(activation.codeId);

    assert.equal(code.consumed_at, null);

    const user = fixture.sqlite.prepare(`
      SELECT account_status
      FROM users
      WHERE user_id = ?
    `).get(USER_ID);

    assert.equal(user.account_status, "DISABLED");

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM user_credentials
        WHERE user_id = ?
      `).get(USER_ID).total,
      0
    );

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM auth_events
        WHERE user_id = ?
      `).get(USER_ID).total,
      0
    );

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM audit_logs
        WHERE entity_id = ?
      `).get(USER_ID).total,
      0
    );
  } finally {
    closeDatabase(fixture);
  }
});


test("invalidated activation code is rejected after a replacement code is issued", async () => {
  const fixture = createDatabase();

  try {
    const oldActivation = await seedActivation(fixture.db);

    fixture.db.prepare(`
      UPDATE method_b_activation_codes
      SET invalidated_at = ?
      WHERE activation_code_id = ?
        AND invalidated_at IS NULL
        AND consumed_at IS NULL
    `).bind(NOW, oldActivation.codeId).run();

    const newActivation = await seedActivation(fixture.db, {
      code: "987654321098",
      codeId: "22222222-2222-4222-8222-222222222222"
    });

    await assert.rejects(
      completeMethodBActivation(
        activationInput(fixture.db, oldActivation)
      ),
      error => error.status === 409
    );

    const result = await completeMethodBActivation(
      activationInput(fixture.db, newActivation)
    );

    assert.equal(result.accountStatus, "ACTIVE");
    assert.equal(result.accessLevel, "LIMITED");

    const codes = fixture.sqlite.prepare(`
      SELECT invalidated_at, consumed_at
      FROM method_b_activation_codes
      WHERE user_id = ?
      ORDER BY created_at, activation_code_id
    `).all(USER_ID);

    assert.equal(codes.length, 2);
    assert.ok(codes[0].invalidated_at);
    assert.equal(codes[0].consumed_at, null);
    assert.ok(codes[1].consumed_at);
    assert.equal(codes[1].invalidated_at, null);
  } finally {
    closeDatabase(fixture);
  }
});

test("simultaneous activation requests cannot create duplicate credentials or audits", async () => {
  const fixture = createDatabase();

  try {
    const activation = await seedActivation(fixture.db);

    const outcomes = await Promise.allSettled([
      completeMethodBActivation(
        activationInput(fixture.db, activation)
      ),
      completeMethodBActivation(
        activationInput(fixture.db, activation)
      )
    ]);

    const successful = outcomes.filter(
      outcome => outcome.status === "fulfilled"
    );

    const rejected = outcomes.filter(
      outcome => outcome.status === "rejected"
    );

    assert.equal(successful.length, 1);
    assert.equal(rejected.length, 1);

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM user_credentials
        WHERE user_id = ?
          AND credential_type = 'PASSWORD'
          AND revoked_at IS NULL
      `).get(USER_ID).total,
      1
    );

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM auth_events
        WHERE user_id = ?
          AND event_type = 'PASSWORD_SETUP'
      `).get(USER_ID).total,
      1
    );

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM audit_logs
        WHERE entity_id = ?
          AND action = 'METHOD_B_ACCOUNT_ACTIVATED'
      `).get(USER_ID).total,
      1
    );

    const code = fixture.sqlite.prepare(`
      SELECT consumed_at
      FROM method_b_activation_codes
      WHERE activation_code_id = ?
    `).get(activation.codeId);

    assert.ok(code.consumed_at);
  } finally {
    closeDatabase(fixture);
  }
});

