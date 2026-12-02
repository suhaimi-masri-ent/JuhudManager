
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migration002 = readFileSync(
  new URL("../migrations/0002_core_entities.sql", import.meta.url),
  "utf8"
);

const migration009 = readFileSync(
  new URL("../migrations/0009_user_authentication.sql", import.meta.url),
  "utf8"
);

const migration010 = readFileSync(
  new URL("../migrations/0010_password_reset_recovery.sql", import.meta.url),
  "utf8"
);

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(migration002);
  db.exec(migration009);
  db.exec(migration010);
  return db;
}

function addAccount(db, userId, status = "ACTIVE", version = 1) {
  db.prepare(`
    INSERT INTO user_accounts
      (user_id, account_status, created_by, updated_by)
    VALUES (?, ?, 'test', 'test')
  `).run(userId, status);

  if (status !== "DISABLED") {
    db.prepare(`
      INSERT INTO user_credentials (
        credential_id, user_id, password_hash,
        hash_algorithm, hash_parameters_json,
        credential_version, created_by, updated_by
      )
      VALUES (?, ?, ?, 'ARGON2ID', ?, ?, 'test', 'test')
    `).run(
      `credential-${userId}`,
      userId,
      "x".repeat(60),
      JSON.stringify({ memory: 65536, iterations: 3 }),
      version
    );
  }
}

function addResetToken(db, userId, tokenId, version = 1, options = {}) {
  const issuedAt = options.issuedAt ?? new Date().toISOString();
  const expiresAt = options.expiresAt
    ?? new Date(Date.now() + 10 * 60 * 1000).toISOString();

  db.prepare(`
    INSERT INTO password_reset_tokens (
      reset_token_id,
      user_id,
      token_digest,
      credential_version,
      issued_at,
      expires_at,
      created_by
    )
    VALUES (?, ?, ?, ?, ?, ?, 'test')
  `).run(
    tokenId,
    userId,
    tokenId.padEnd(64, "x"),
    version,
    issuedAt,
    expiresAt
  );
}

test("Migration 0010 creates recovery tables", () => {
  const db = createDatabase();

  try {
    const rows = db.prepare(`
      SELECT name FROM sqlite_master
      WHERE type = 'table'
        AND name IN (
          'password_reset_tokens',
          'password_recovery_events'
        )
    `).all();

    assert.equal(rows.length, 2);
  } finally {
    db.close();
  }
});

test("ACTIVE account can receive a reset token", () => {
  const db = createDatabase();

  try {
    addAccount(db, "active-user");
    assert.doesNotThrow(() => {
      addResetToken(db, "active-user", "reset-active");
    });
  } finally {
    db.close();
  }
});

test("LIMITED account can receive a reset token", () => {
  const db = createDatabase();

  try {
    addAccount(db, "limited-user", "LIMITED");
    assert.doesNotThrow(() => {
      addResetToken(db, "limited-user", "reset-limited");
    });
  } finally {
    db.close();
  }
});

test("PENDING_ACTIVATION account cannot receive a reset token", () => {
  const db = createDatabase();

  try {
    addAccount(db, "pending-user", "PENDING_ACTIVATION");

    assert.throws(() => {
      addResetToken(db, "pending-user", "reset-pending");
    }, /not eligible for password recovery/);
  } finally {
    db.close();
  }
});

test("DISABLED account cannot receive a reset token", () => {
  const db = createDatabase();

  try {
    addAccount(db, "disabled-user", "DISABLED");

    assert.throws(() => {
      addResetToken(db, "disabled-user", "reset-disabled");
    }, /not eligible for password recovery/);
  } finally {
    db.close();
  }
});

test("Only one outstanding reset token is allowed per user", () => {
  const db = createDatabase();

  try {
    addAccount(db, "unique-user");
    addResetToken(db, "unique-user", "reset-one");

    assert.throws(() => {
      addResetToken(db, "unique-user", "reset-two");
    }, /UNIQUE constraint failed/);
  } finally {
    db.close();
  }
});

test("Expired reset token cannot be consumed", () => {
  const db = createDatabase();

  try {
    addAccount(db, "expired-user");

    const issuedAt = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const expiresAt = new Date(Date.now() - 15 * 60 * 1000).toISOString();

    addResetToken(db, "expired-user", "reset-expired", 1, {
      issuedAt,
      expiresAt
    });

    assert.throws(() => {
      db.prepare(`
        UPDATE password_reset_tokens
        SET consumed_at = ?
        WHERE reset_token_id = 'reset-expired'
      `).run(new Date().toISOString());
    }, /invalid or expired/);
  } finally {
    db.close();
  }
});

test("Valid reset token can be consumed once", () => {
  const db = createDatabase();

  try {
    addAccount(db, "consume-user");
    addResetToken(db, "consume-user", "reset-consume");

    db.prepare(`
      UPDATE password_reset_tokens
      SET consumed_at = ?
      WHERE reset_token_id = 'reset-consume'
    `).run(new Date().toISOString());

    const result = db.prepare(`
      SELECT consumed_at
      FROM password_reset_tokens
      WHERE reset_token_id = 'reset-consume'
    `).get();

    assert.notEqual(result.consumed_at, null);

    assert.throws(() => {
      db.prepare(`
        UPDATE password_reset_tokens
        SET revoked_at = ?,
            revocation_reason = 'REPLACED'
        WHERE reset_token_id = 'reset-consume'
      `).run(new Date().toISOString());
    }, /terminal/);
  } finally {
    db.close();
  }
});

test("Revoked reset token is terminal", () => {
  const db = createDatabase();

  try {
    addAccount(db, "revoke-user");
    addResetToken(db, "revoke-user", "reset-revoke");

    db.prepare(`
      UPDATE password_reset_tokens
      SET revoked_at = ?,
          revocation_reason = 'SUPERSEDED'
      WHERE reset_token_id = 'reset-revoke'
    `).run(new Date().toISOString());

    assert.throws(() => {
      db.prepare(`
        UPDATE password_reset_tokens
        SET revocation_reason = 'CHANGED'
        WHERE reset_token_id = 'reset-revoke'
      `).run();
    }, /terminal/);
  } finally {
    db.close();
  }
});

test("Reset token cannot be consumed after credential version changes", () => {
  const db = createDatabase();

  try {
    addAccount(db, "version-user");
    addResetToken(db, "version-user", "reset-version");

    db.prepare(`
      UPDATE user_credentials
      SET password_hash = ?,
          credential_version = 2,
          password_changed_at = ?,
          updated_at = ?,
          updated_by = 'test'
      WHERE user_id = 'version-user'
    `).run(
      "y".repeat(60),
      new Date().toISOString(),
      new Date().toISOString()
    );

    assert.throws(() => {
      db.prepare(`
        UPDATE password_reset_tokens
        SET consumed_at = ?
        WHERE reset_token_id = 'reset-version'
      `).run(new Date().toISOString());
    }, /invalid or expired/);
  } finally {
    db.close();
  }
});

test("Recovery events are append-only", () => {
  const db = createDatabase();

  try {
    addAccount(db, "event-user");
    addResetToken(db, "event-user", "reset-event");

    db.prepare(`
      INSERT INTO password_recovery_events (
        recovery_event_id,
        user_id,
        reset_token_id,
        event_type,
        actor_type
      )
      VALUES (
        'event-1',
        'event-user',
        'reset-event',
        'RESET_TOKEN_ISSUED',
        'SYSTEM'
      )
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE password_recovery_events
        SET reason = 'changed'
        WHERE recovery_event_id = 'event-1'
      `).run();
    }, /append-only/);

    assert.throws(() => {
      db.prepare(`
        DELETE FROM password_recovery_events
        WHERE recovery_event_id = 'event-1'
      `).run();
    }, /append-only/);
  } finally {
    db.close();
  }
});

test("Recovery event cannot reference another user's token", () => {
  const db = createDatabase();

  try {
    addAccount(db, "owner-one");
    addAccount(db, "owner-two");
    addResetToken(db, "owner-one", "reset-owner-one");

    assert.throws(() => {
      db.prepare(`
        INSERT INTO password_recovery_events (
          recovery_event_id,
          user_id,
          reset_token_id,
          event_type,
          actor_type
        )
        VALUES (
          'event-wrong-owner',
          'owner-two',
          'reset-owner-one',
          'RESET_TOKEN_ISSUED',
          'SYSTEM'
        )
      `).run();
    }, /FOREIGN KEY constraint failed/);
  } finally {
    db.close();
  }
});

test("Reset token records cannot be deleted", () => {
  const db = createDatabase();

  try {
    addAccount(db, "delete-user");
    addResetToken(db, "delete-user", "reset-delete");

    assert.throws(() => {
      db.prepare(`
        DELETE FROM password_reset_tokens
        WHERE reset_token_id = 'reset-delete'
      `).run();
    }, /cannot be deleted/);
  } finally {
    db.close();
  }
});
