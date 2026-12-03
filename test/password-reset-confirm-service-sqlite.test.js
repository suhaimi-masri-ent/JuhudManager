
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

import {
  confirmPasswordReset
} from "../src/security/password-reset-confirm-service.js";

import {
  digestResetToken
} from "../src/security/reset-token.js";

const SECRET =
  "test-only-password-reset-secret-at-least-32-bytes";

const TOKEN = "B".repeat(43);
const PASSWORD = "NewSecurePassword2026!";

const MIGRATIONS = [
  "0002_core_entities.sql",
  "0009_user_authentication.sql",
  "0010_password_reset_recovery.sql",
  "0011_password_reset_api_recovery.sql"
].map(name =>
  readFileSync(
    new URL(`../migrations/${name}`, import.meta.url),
    "utf8"
  )
);

class SQLiteD1Adapter {
  constructor() {
    this.sqlite = new DatabaseSync(":memory:");
    this.sqlite.exec("PRAGMA foreign_keys = ON");

    for (const migration of MIGRATIONS) {
      this.sqlite.exec(migration);
    }

    this.queue = Promise.resolve();
  }

  prepare(sql) {
    // Capture the database reference. The statement object's
    // methods must not depend on their own `this.sqlite`.
    const sqlite = this.sqlite;

    return {
      sql,
      bindings: [],

      bind(...bindings) {
        this.bindings = bindings;
        return this;
      },

      async first() {
        return sqlite.prepare(sql).get(...this.bindings);
      }
    };
  }

  batch(statements) {
    const sqlite = this.sqlite;

    const operation = this.queue.then(() => {
      sqlite.exec("BEGIN IMMEDIATE");

      try {
        const results = statements.map(statement => {
          const result = sqlite
            .prepare(statement.sql)
            .run(...statement.bindings);

          return {
            success: true,
            meta: { changes: Number(result.changes) }
          };
        });

        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    });

    this.queue = operation.then(
      () => undefined,
      () => undefined
    );

    return operation;
  }

  close() {
    this.sqlite.close();
  }
}

function addAccount(db, status = "ACTIVE") {
  db.sqlite.prepare(`
    INSERT INTO user_accounts (
      user_id,
      account_status,
      created_by,
      updated_by
    )
    VALUES ('user-test-001', ?, 'test', 'test')
  `).run(status);

  db.sqlite.prepare(`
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
    VALUES (
      'credential-test-001',
      'user-test-001',
      ?,
      'ARGON2ID',
      ?,
      1,
      'test',
      'test'
    )
  `).run(
    "old-password-hash".padEnd(60, "x"),
    JSON.stringify({
      memory_kib: 19456,
      iterations: 2,
      parallelism: 1
    })
  );
}

async function addSentToken(db, options = {}) {
  const now = Date.now();

  const issuedAt = new Date(
    options.issuedAt ?? now - 60_000
  ).toISOString();

  const expiresAt = new Date(
    options.expiresAt ?? now + 15 * 60_000
  ).toISOString();

  const digest = await digestResetToken(TOKEN, SECRET);

  db.sqlite.prepare(`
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
    VALUES (
      'reset-test-001',
      'user-test-001',
      ?,
      1,
      ?,
      ?,
      'test',
      'PENDING'
    )
  `).run(digest, issuedAt, expiresAt);

  db.sqlite.prepare(`
    UPDATE password_reset_tokens
    SET delivery_status = 'SENT'
    WHERE reset_token_id = 'reset-test-001'
  `).run();
}

function addActiveSession(db) {
  const now = new Date().toISOString();

  db.sqlite.prepare(`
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
    VALUES (
      'session-test-001',
      'user-test-001',
      ?,
      1,
      ?,
      ?,
      ?,
      ?,
      'test'
    )
  `).run(
    "session-token-hash".padEnd(64, "x"),
    now,
    now,
    new Date(Date.now() + 30 * 60_000).toISOString(),
    new Date(Date.now() + 12 * 60 * 60_000).toISOString()
  );
}

function createOptions(db) {
  return {
    db,
    token: TOKEN,
    newPassword: PASSWORD,
    tokenHmacSecret: SECRET,
    requestId: "sqlite-integration-test"
  };
}

test("SQLite: successful reset consumes token, changes password, increments version and revokes sessions", async () => {
  const db = new SQLiteD1Adapter();

  try {
    addAccount(db);
    await addSentToken(db);
    addActiveSession(db);

    const result = await confirmPasswordReset(
      createOptions(db)
    );

    assert.deepEqual(result, { success: true });

    const token = db.sqlite.prepare(`
      SELECT consumed_at
      FROM password_reset_tokens
      WHERE reset_token_id = 'reset-test-001'
    `).get();

    const credential = db.sqlite.prepare(`
      SELECT password_hash, credential_version
      FROM user_credentials
      WHERE user_id = 'user-test-001'
    `).get();

    const session = db.sqlite.prepare(`
      SELECT revoked_at, revocation_reason
      FROM user_sessions
      WHERE session_id = 'session-test-001'
    `).get();

    assert.ok(token.consumed_at);
    assert.notEqual(
      credential.password_hash,
      "old-password-hash".padEnd(60, "x")
    );
    assert.equal(credential.credential_version, 2);
    assert.ok(session.revoked_at);
    assert.equal(session.revocation_reason, "PASSWORD_RESET");

    const events = db.sqlite.prepare(`
      SELECT event_type
      FROM password_recovery_events
      WHERE user_id = 'user-test-001'
    `).all();

    assert.ok(events.some(
      event => event.event_type === "RESET_TOKEN_CONSUMED"
    ));

    assert.ok(events.some(
      event => event.event_type === "PASSWORD_RESET_COMPLETED"
    ));

    const authEvents = db.sqlite.prepare(`
      SELECT event_type
      FROM user_auth_events
      WHERE user_id = 'user-test-001'
    `).all();

    assert.ok(authEvents.some(
      event => event.event_type === "PASSWORD_CHANGED"
    ));

    assert.ok(authEvents.some(
      event => event.event_type === "SESSION_REVOKED"
    ));
  } finally {
    db.close();
  }
});

test("SQLite: consumed token cannot be replayed", async () => {
  const db = new SQLiteD1Adapter();

  try {
    addAccount(db);
    await addSentToken(db);

    const first = await confirmPasswordReset(
      createOptions(db)
    );

    const second = await confirmPasswordReset(
      createOptions(db)
    );

    assert.deepEqual(first, { success: true });
    assert.deepEqual(second, { success: false });

    const credential = db.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = 'user-test-001'
    `).get();

    assert.equal(credential.credential_version, 2);
  } finally {
    db.close();
  }
});


test("SQLite: revoked token cannot reset password", async () => {
  const db = new SQLiteD1Adapter();

  try {
    addAccount(db);
    await addSentToken(db);
    addActiveSession(db);

    db.sqlite.prepare(`
      UPDATE password_reset_tokens
      SET
        revoked_at = ?,
        revocation_reason = 'SUPERSEDED'
      WHERE reset_token_id = 'reset-test-001'
    `).run(new Date().toISOString());

    const result = await confirmPasswordReset(
      createOptions(db)
    );

    assert.deepEqual(result, { success: false });

    const credential = db.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = 'user-test-001'
    `).get();

    const token = db.sqlite.prepare(`
      SELECT consumed_at, revoked_at, revocation_reason
      FROM password_reset_tokens
      WHERE reset_token_id = 'reset-test-001'
    `).get();

    const session = db.sqlite.prepare(`
      SELECT revoked_at
      FROM user_sessions
      WHERE session_id = 'session-test-001'
    `).get();

    assert.equal(credential.credential_version, 1);
    assert.equal(token.consumed_at, null);
    assert.ok(token.revoked_at);
    assert.equal(token.revocation_reason, 'SUPERSEDED');
    assert.equal(session.revoked_at, null);
  } finally {
    db.close();
  }
});


test("SQLite: expired token is rejected", async () => {
  const db = new SQLiteD1Adapter();

  try {
    addAccount(db);

    await addSentToken(db, {
      issuedAt: Date.now() - 20 * 60_000,
      expiresAt: Date.now() - 5 * 60_000
    });

    const result = await confirmPasswordReset(
      createOptions(db)
    );

    assert.deepEqual(result, { success: false });

    const credential = db.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = 'user-test-001'
    `).get();

    assert.equal(credential.credential_version, 1);
  } finally {
    db.close();
  }
});

test("SQLite: future-issued token is rejected", async () => {
  const db = new SQLiteD1Adapter();

  try {
    addAccount(db);
    await addSentToken(db, {
      issuedAt: Date.now() + 5 * 60_000,
      expiresAt: Date.now() + 20 * 60_000
    });
    addActiveSession(db);

    const result = await confirmPasswordReset(
      createOptions(db)
    );

    assert.deepEqual(result, { success: false });

    const credential = db.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = 'user-test-001'
    `).get();

    const token = db.sqlite.prepare(`
      SELECT consumed_at, revoked_at
      FROM password_reset_tokens
      WHERE reset_token_id = 'reset-test-001'
    `).get();

    const session = db.sqlite.prepare(`
      SELECT revoked_at
      FROM user_sessions
      WHERE session_id = 'session-test-001'
    `).get();

    assert.equal(credential.credential_version, 1);
    assert.equal(token.consumed_at, null);
    assert.equal(token.revoked_at, null);
    assert.equal(session.revoked_at, null);
  } finally {
    db.close();
  }
});

test("SQLite: DISABLED account cannot reset password", async () => {
  const db = new SQLiteD1Adapter();

  try {
    addAccount(db);
    await addSentToken(db);

    db.sqlite.prepare(`
      UPDATE user_accounts
      SET account_status = 'DISABLED'
      WHERE user_id = 'user-test-001'
    `).run();

    const result = await confirmPasswordReset(
      createOptions(db)
    );

    assert.deepEqual(result, { success: false });

    const credential = db.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = 'user-test-001'
    `).get();

    assert.equal(credential.credential_version, 1);
  } finally {
    db.close();
  }
});

test("SQLite: PENDING_ACTIVATION account cannot reset password", async () => {
  const db = new SQLiteD1Adapter();

  try {
    addAccount(db);
    await addSentToken(db);
    addActiveSession(db);

    db.sqlite.prepare(`
      UPDATE user_accounts
      SET account_status = 'PENDING_ACTIVATION'
      WHERE user_id = 'user-test-001'
    `).run();

    const result = await confirmPasswordReset(
      createOptions(db)
    );

    assert.deepEqual(result, { success: false });

    const credential = db.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = 'user-test-001'
    `).get();

    const token = db.sqlite.prepare(`
      SELECT consumed_at, revoked_at
      FROM password_reset_tokens
      WHERE reset_token_id = 'reset-test-001'
    `).get();

    const session = db.sqlite.prepare(`
      SELECT revoked_at
      FROM user_sessions
      WHERE session_id = 'session-test-001'
    `).get();

    assert.equal(credential.credential_version, 1);
    assert.equal(token.consumed_at, null);
    assert.equal(token.revoked_at, null);
    assert.equal(session.revoked_at, null);
  } finally {
    db.close();
  }
});

test("SQLite: credential update failure rolls back the entire reset transaction", async () => {
  const db = new SQLiteD1Adapter();

  try {
    addAccount(db);
    await addSentToken(db);
    addActiveSession(db);

    db.sqlite.exec(`
      CREATE TRIGGER test_block_credential_update
      BEFORE UPDATE ON user_credentials
      BEGIN
        SELECT RAISE(ABORT, 'TEST_CREDENTIAL_UPDATE_BLOCKED');
      END;
    `);

    await assert.rejects(
      () => confirmPasswordReset(createOptions(db)),
      /TEST_CREDENTIAL_UPDATE_BLOCKED/
    );

    const token = db.sqlite.prepare(`
      SELECT consumed_at
      FROM password_reset_tokens
      WHERE reset_token_id = 'reset-test-001'
    `).get();

    const credential = db.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = 'user-test-001'
    `).get();

    const session = db.sqlite.prepare(`
      SELECT revoked_at
      FROM user_sessions
      WHERE session_id = 'session-test-001'
    `).get();

    assert.equal(token.consumed_at, null);
    assert.equal(credential.credential_version, 1);
    assert.equal(session.revoked_at, null);

    const events = db.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM password_recovery_events
      WHERE user_id = 'user-test-001'
    `).get();

    assert.equal(events.total, 0);
  } finally {
    db.close();
  }
});


test("SQLite: LIMITED account can reset password", async () => {
  const db = new SQLiteD1Adapter();

  try {
    addAccount(db, "LIMITED");
    await addSentToken(db);

    const result = await confirmPasswordReset(
      createOptions(db)
    );

    assert.deepEqual(result, { success: true });

    const credential = db.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = 'user-test-001'
    `).get();

    assert.equal(credential.credential_version, 2);

    const token = db.sqlite.prepare(`
      SELECT consumed_at
      FROM password_reset_tokens
      WHERE reset_token_id = 'reset-test-001'
    `).get();

    assert.ok(token.consumed_at);
  } finally {
    db.close();
  }
});


test("SQLite: stale token is rejected after credential version changes", async () => {
  const db = new SQLiteD1Adapter();

  try {
    addAccount(db);
    await addSentToken(db);

    // Simulate a password change made after this token was issued.
    db.sqlite.prepare(`
      UPDATE user_credentials
      SET credential_version = 2
      WHERE user_id = 'user-test-001'
    `).run();

    const result = await confirmPasswordReset(
      createOptions(db)
    );

    assert.deepEqual(result, { success: false });

    const credential = db.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = 'user-test-001'
    `).get();

    const token = db.sqlite.prepare(`
      SELECT consumed_at
      FROM password_reset_tokens
      WHERE reset_token_id = 'reset-test-001'
    `).get();

    assert.equal(credential.credential_version, 2);
    assert.equal(token.consumed_at, null);
  } finally {
    db.close();
  }
});


test("SQLite: concurrent reset requests allow only one success", async () => {
  const db = new SQLiteD1Adapter();

  try {
    addAccount(db);
    await addSentToken(db);

    const results = await Promise.all([
      confirmPasswordReset(createOptions(db)),
      confirmPasswordReset(createOptions(db))
    ]);

    assert.equal(
      results.filter(result => result.success).length,
      1
    );

    assert.equal(
      results.filter(result => !result.success).length,
      1
    );

    const credential = db.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = 'user-test-001'
    `).get();

    assert.equal(credential.credential_version, 2);

    const token = db.sqlite.prepare(`
      SELECT consumed_at
      FROM password_reset_tokens
      WHERE reset_token_id = 'reset-test-001'
    `).get();

    assert.ok(token.consumed_at);
  } finally {
    db.close();
  }
});

test("SQLite: reset is rejected if account is disabled before transaction", async () => {
  const db = new SQLiteD1Adapter();

  try {
    addAccount(db);
    await addSentToken(db);

    const guardedDb = {
      prepare: (...args) => db.prepare(...args),

      async batch(statements) {
        db.sqlite.prepare(`
          UPDATE user_accounts
          SET account_status = 'DISABLED'
          WHERE user_id = 'user-test-001'
        `).run();

        return db.batch(statements);
      }
    };

    const result = await confirmPasswordReset({
      ...createOptions(db),
      db: guardedDb
    });

    assert.deepEqual(result, { success: false });

    const credential = db.sqlite.prepare(`
      SELECT credential_version
      FROM user_credentials
      WHERE user_id = 'user-test-001'
    `).get();

    assert.equal(credential.credential_version, 1);

    const token = db.sqlite.prepare(`
      SELECT consumed_at
      FROM password_reset_tokens
      WHERE reset_token_id = 'reset-test-001'
    `).get();

    assert.equal(token.consumed_at, null);
  } finally {
    db.close();
  }
});



