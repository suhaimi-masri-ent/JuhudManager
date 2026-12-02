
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

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(migration002);
  db.exec(migration009);
  return db;
}

function addAccount(db, userId, status) {
  db.prepare(`
    INSERT INTO user_accounts
      (user_id, account_status, created_by, updated_by)
    VALUES (?, ?, 'test', 'test')
  `).run(userId, status);
}

function addCredential(db, userId, version = 1) {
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

function addSession(db, userId, sessionId, version = 1) {
  db.prepare(`
    INSERT INTO user_sessions (
      session_id, user_id, token_hash, credential_version,
      idle_expires_at, absolute_expires_at, created_by
    )
    VALUES (?, ?, ?, ?, ?, ?, 'test')
  `).run(
    sessionId,
    userId,
    sessionId.padEnd(64, "x"),
    version,
    "2099-01-01T00:30:00.000Z",
    "2099-01-01T12:00:00.000Z"
  );
}

test("Migration 0009 creates all authentication tables", () => {
  const db = createDatabase();

  try {
    const rows = db.prepare(`
      SELECT name FROM sqlite_master
      WHERE type = 'table'
        AND name IN (
          'user_credentials',
          'user_sessions',
          'user_auth_events'
        )
    `).all();

    assert.equal(rows.length, 3);
  } finally {
    db.close();
  }
});

test("PENDING_ACTIVATION account may establish credentials", () => {
  const db = createDatabase();

  try {
    addAccount(db, "pending-user", "PENDING_ACTIVATION");

    assert.doesNotThrow(() => {
      addCredential(db, "pending-user");
    });
  } finally {
    db.close();
  }
});

test("PENDING_ACTIVATION account cannot create a session", () => {
  const db = createDatabase();

  try {
    addAccount(db, "pending-user", "PENDING_ACTIVATION");
    addCredential(db, "pending-user");

    assert.throws(() => {
      addSession(db, "pending-user", "pending-session");
    }, /not eligible for session/);
  } finally {
    db.close();
  }
});

test("ACTIVE account can create a session with current credential version", () => {
  const db = createDatabase();

  try {
    addAccount(db, "active-user", "ACTIVE");
    addCredential(db, "active-user");

    assert.doesNotThrow(() => {
      addSession(db, "active-user", "active-session");
    });
  } finally {
    db.close();
  }
});

test("DISABLED account cannot establish credentials", () => {
  const db = createDatabase();

  try {
    addAccount(db, "disabled-user", "DISABLED");

    assert.throws(() => {
      addCredential(db, "disabled-user");
    }, /not eligible for credentials/);
  } finally {
    db.close();
  }
});

test("Session cannot use an outdated credential version", () => {
  const db = createDatabase();

  try {
    addAccount(db, "version-user", "ACTIVE");
    addCredential(db, "version-user", 2);

    assert.throws(() => {
      addSession(db, "version-user", "old-version-session", 1);
    }, /not eligible for session/);
  } finally {
    db.close();
  }
});

test("Revoked session cannot be modified again", () => {
  const db = createDatabase();

  try {
    addAccount(db, "revoke-user", "ACTIVE");
    addCredential(db, "revoke-user");
    addSession(db, "revoke-user", "revoke-session");

    db.prepare(`
      UPDATE user_sessions
      SET revoked_at = '2026-12-03T00:00:00.000Z',
          revocation_reason = 'USER_LOGOUT'
      WHERE session_id = 'revoke-session'
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE user_sessions
        SET last_seen_at = '2026-12-03T00:01:00.000Z'
        WHERE session_id = 'revoke-session'
      `).run();
    }, /Revoked sessions are terminal/);
  } finally {
    db.close();
  }
});

test("Account cannot be disabled while an active session exists", () => {
  const db = createDatabase();

  try {
    addAccount(db, "disable-user", "ACTIVE");
    addCredential(db, "disable-user");
    addSession(db, "disable-user", "disable-session");

    assert.throws(() => {
      db.prepare(`
        UPDATE user_accounts
        SET account_status = 'DISABLED'
        WHERE user_id = 'disable-user'
      `).run();
    }, /Revoke active sessions/);
  } finally {
    db.close();
  }
});

test("Account can be disabled after its session is revoked", () => {
  const db = createDatabase();

  try {
    addAccount(db, "disable-user", "ACTIVE");
    addCredential(db, "disable-user");
    addSession(db, "disable-user", "disable-session");

    db.prepare(`
      UPDATE user_sessions
      SET revoked_at = '2026-12-03T00:00:00.000Z',
          revocation_reason = 'ACCOUNT_DISABLED'
      WHERE session_id = 'disable-session'
    `).run();

    db.prepare(`
      UPDATE user_accounts
      SET account_status = 'DISABLED'
      WHERE user_id = 'disable-user'
    `).run();

    const result = db.prepare(`
      SELECT account_status
      FROM user_accounts
      WHERE user_id = 'disable-user'
    `).get();

    assert.equal(result.account_status, "DISABLED");
  } finally {
    db.close();
  }
});

test("Authentication events are append-only", () => {
  const db = createDatabase();

  try {
    addAccount(db, "event-user", "ACTIVE");

    db.prepare(`
      INSERT INTO user_auth_events (
        auth_event_id, user_id, event_type, actor_type
      )
      VALUES ('event-1', 'event-user', 'AUTHENTICATION_FAILED', 'SYSTEM')
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE user_auth_events
        SET reason = 'changed'
        WHERE auth_event_id = 'event-1'
      `).run();
    }, /append-only/);

    assert.throws(() => {
      db.prepare(`
        DELETE FROM user_auth_events
        WHERE auth_event_id = 'event-1'
      `).run();
    }, /append-only/);
  } finally {
    db.close();
  }
});
