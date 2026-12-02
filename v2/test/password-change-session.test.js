
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

// Use deterministic password stubs so these tests focus on
// password-change transactions and session lifecycle behavior.
mock.module("../src/auth/password.js", {
  exports: {
    validatePassword(password) {
      if (
        typeof password !== "string" ||
        Array.from(password).length < 12 ||
        new TextEncoder().encode(password).length > 1024
      ) {
        const error = new Error(
          "Password must contain at least 12 characters."
        );
        error.status = 400;
        throw error;
      }
    },

    isAcceptablePasswordHash(encoded) {
      return (
        typeof encoded === "string" &&
        encoded.startsWith("test-hash:")
      );
    },

    async verifyPassword(password, encoded) {
      return encoded === `test-hash:${password}`;
    },

    async hashPassword(password) {
      return `test-hash:${password}`;
    }
  }
});

const { changePassword } = await import(
  "../src/auth/password-change.js"
);

const USER_ID = "password-test-user";
const CURRENT_SESSION_ID = "session-current";
const OLD_PASSWORD = "Old-Strong-Password-123!";
const NEW_PASSWORD = "New-Strong-Password-456!";

function createDatabase() {
  const sqlite = new DatabaseSync(":memory:");

  sqlite.exec(`
    CREATE TABLE users (
      user_id TEXT PRIMARY KEY,
      account_status TEXT NOT NULL
    );

    CREATE TABLE user_credentials (
      credential_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      credential_type TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT,
      updated_at TEXT,
      changed_at TEXT,
      revoked_at TEXT
    );

    CREATE TABLE user_sessions (
      session_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      last_activity_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      max_expires_at TEXT NOT NULL,
      revoked_at TEXT,
      revocation_reason TEXT
    );

    CREATE TABLE auth_events (
      event_id TEXT PRIMARY KEY,
      user_id TEXT,
      session_id TEXT,
      event_type TEXT NOT NULL,
      event_status TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
      event_details TEXT,
      created_at TEXT DEFAULT (
        strftime('%Y-%m-%dT%H:%M:%fZ','now')
      )
    );
  `);

  sqlite.prepare(`
    INSERT INTO users (user_id, account_status)
    VALUES (?, 'ACTIVE')
  `).run(USER_ID);

  sqlite.prepare(`
    INSERT INTO user_credentials (
      credential_id,
      user_id,
      credential_type,
      password_hash,
      created_at,
      updated_at
    )
    VALUES (?, ?, 'PASSWORD', ?, ?, ?)
  `).run(
    "credential-1",
    USER_ID,
    `test-hash:${OLD_PASSWORD}`,
    new Date().toISOString(),
    new Date().toISOString()
  );

  const now = new Date().toISOString();
  const expiry = new Date(
    Date.now() + 30 * 60 * 1000
  ).toISOString();
  const maximumExpiry = new Date(
    Date.now() + 12 * 60 * 60 * 1000
  ).toISOString();

  function insertSession(sessionId, revokedAt = null) {
    sqlite.prepare(`
      INSERT INTO user_sessions (
        session_id,
        user_id,
        token_hash,
        created_at,
        last_activity_at,
        expires_at,
        max_expires_at,
        revoked_at,
        revocation_reason
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      sessionId,
      USER_ID,
      `hash-${sessionId}`,
      now,
      now,
      expiry,
      maximumExpiry,
      revokedAt,
      revokedAt ? "USER_REVOKED" : null
    );
  }

  insertSession(CURRENT_SESSION_ID);
  insertSession("session-other-1");
  insertSession("session-other-2");
  insertSession(
    "session-already-revoked",
    now
  );

  function wrapStatement(sql, values = []) {
    return {
      bind(...boundValues) {
        return wrapStatement(sql, boundValues);
      },

      async first() {
        return sqlite.prepare(sql).get(...values) ?? null;
      },

      async all() {
        return {
          results: sqlite.prepare(sql).all(...values)
        };
      },

      async run() {
        const result = sqlite.prepare(sql).run(...values);

        return {
          success: true,
          meta: {
            changes: Number(result.changes ?? 0)
          }
        };
      }
    };
  }

  const db = {
    prepare(sql) {
      return wrapStatement(sql);
    },

    async batch(statements) {
      const results = [];

      sqlite.exec("BEGIN");

      try {
        for (const statement of statements) {
          results.push(await statement.run());
        }

        sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        sqlite.exec("ROLLBACK");
        throw error;
      }
    }
  };

  return {
    db,
    sqlite,
    close() {
      sqlite.close();
    }
  };
}

function makeRequest() {
  return new Request(
    "https://example.test/auth/password/change",
    {
      method: "POST",
      headers: {
        "CF-Connecting-IP": "203.0.113.10",
        "User-Agent": "JuhudManager Password Test"
      }
    }
  );
}

async function performChange(
  database,
  currentPassword = OLD_PASSWORD,
  newPassword = NEW_PASSWORD
) {
  return changePassword({
    db: database.db,
    userId: USER_ID,
    currentSessionId: CURRENT_SESSION_ID,
    currentPassword,
    newPassword,
    request: makeRequest()
  });
}

function getCredential(sqlite) {
  return sqlite.prepare(`
    SELECT *
    FROM user_credentials
    WHERE user_id = ?
      AND credential_type = 'PASSWORD'
      AND revoked_at IS NULL
  `).get(USER_ID);
}

function getSession(sqlite, sessionId) {
  return sqlite.prepare(`
    SELECT *
    FROM user_sessions
    WHERE session_id = ?
  `).get(sessionId);
}

function getPasswordEvents(sqlite) {
  return sqlite.prepare(`
    SELECT *
    FROM auth_events
    WHERE user_id = ?
      AND event_type = 'PASSWORD_CHANGED'
    ORDER BY created_at
  `).all(USER_ID);
}

test(
  "successful password change preserves current session and revokes other active sessions",
  async () => {
    const database = createDatabase();

    try {
      const result = await performChange(database);

      assert.equal(result.changed, true);
      assert.equal(result.currentSessionPreserved, true);
      assert.equal(result.revokedSessionCount, 2);
      assert.ok(result.changedAt);

      const credential = getCredential(database.sqlite);

      assert.equal(
        credential.password_hash,
        `test-hash:${NEW_PASSWORD}`
      );

      assert.equal(credential.changed_at, result.changedAt);
      assert.equal(credential.updated_at, result.changedAt);

      const currentSession = getSession(
        database.sqlite,
        CURRENT_SESSION_ID
      );

      assert.equal(currentSession.revoked_at, null);
      assert.equal(currentSession.revocation_reason, null);

      for (const sessionId of [
        "session-other-1",
        "session-other-2"
      ]) {
        const session = getSession(
          database.sqlite,
          sessionId
        );

        assert.ok(session.revoked_at);
        assert.equal(
          session.revocation_reason,
          "PASSWORD_CHANGED"
        );
      }

      const alreadyRevoked = getSession(
        database.sqlite,
        "session-already-revoked"
      );

      assert.ok(alreadyRevoked.revoked_at);
      assert.equal(
        alreadyRevoked.revocation_reason,
        "USER_REVOKED"
      );

      const events = getPasswordEvents(database.sqlite);

      assert.equal(events.length, 1);
      assert.equal(events[0].event_status, "SUCCESS");
      assert.equal(
        events[0].session_id,
        CURRENT_SESSION_ID
      );

      assert.equal(
        JSON.parse(events[0].event_details).credentialType,
        "PASSWORD"
      );

      assert.equal(
        JSON.parse(events[0].event_details).otherSessionsRevoked,
        true
      );
    } finally {
      database.close();
    }
  }
);

test(
  "incorrect current password is rejected without changing credentials or sessions",
  async () => {
    const database = createDatabase();

    try {
      await assert.rejects(
        performChange(
          database,
          "Incorrect-Current-Password!"
        ),
        error => {
          assert.equal(error.status, 401);
          assert.match(error.message, /current password is incorrect/i);
          return true;
        }
      );

      const credential = getCredential(database.sqlite);

      assert.equal(
        credential.password_hash,
        `test-hash:${OLD_PASSWORD}`
      );

      for (const sessionId of [
        CURRENT_SESSION_ID,
        "session-other-1",
        "session-other-2"
      ]) {
        const session = getSession(
          database.sqlite,
          sessionId
        );

        assert.equal(session.revoked_at, null);
      }

      const events = getPasswordEvents(database.sqlite);

      assert.equal(events.length, 1);
      assert.equal(events[0].event_status, "FAILED");

      assert.equal(
        JSON.parse(events[0].event_details).reason,
        "CURRENT_PASSWORD_INVALID"
      );
    } finally {
      database.close();
    }
  }
);

test(
  "new password identical to current password is rejected",
  async () => {
    const database = createDatabase();

    try {
      await assert.rejects(
        performChange(
          database,
          OLD_PASSWORD,
          OLD_PASSWORD
        ),
        error => {
          assert.equal(error.status, 400);
          assert.match(error.message, /different from the current password/i);
          return true;
        }
      );

      const credential = getCredential(database.sqlite);

      assert.equal(
        credential.password_hash,
        `test-hash:${OLD_PASSWORD}`
      );

      assert.equal(
        getSession(
          database.sqlite,
          "session-other-1"
        ).revoked_at,
        null
      );

      assert.equal(
        getPasswordEvents(database.sqlite).length,
        0
      );
    } finally {
      database.close();
    }
  }
);

test(
  "invalid new password is rejected before credential lookup or mutation",
  async () => {
    const database = createDatabase();

    try {
      await assert.rejects(
        performChange(
          database,
          OLD_PASSWORD,
          "short"
        ),
        error => {
          assert.equal(error.status, 400);
          return true;
        }
      );

      const credential = getCredential(database.sqlite);

      assert.equal(
        credential.password_hash,
        `test-hash:${OLD_PASSWORD}`
      );

      assert.equal(
        getSession(
          database.sqlite,
          "session-other-1"
        ).revoked_at,
        null
      );

      assert.equal(
        getPasswordEvents(database.sqlite).length,
        0
      );
    } finally {
      database.close();
    }
  }
);

test(
  "missing authenticated session details are rejected",
  async () => {
    const database = createDatabase();

    try {
      await assert.rejects(
        changePassword({
          db: database.db,
          userId: USER_ID,
          currentSessionId: "",
          currentPassword: OLD_PASSWORD,
          newPassword: NEW_PASSWORD,
          request: makeRequest()
        }),
        error => {
          assert.equal(error.status, 401);
          return true;
        }
      );

      assert.equal(
        getCredential(database.sqlite).password_hash,
        `test-hash:${OLD_PASSWORD}`
      );

      assert.equal(
        getPasswordEvents(database.sqlite).length,
        0
      );
    } finally {
      database.close();
    }
  }
);

test(
  "inactive account cannot change password",
  async () => {
    const database = createDatabase();

    try {
      database.sqlite.prepare(`
        UPDATE users
        SET account_status = 'SUSPENDED'
        WHERE user_id = ?
      `).run(USER_ID);

      await assert.rejects(
        performChange(database),
        error => {
          assert.equal(error.status, 401);
          return true;
        }
      );

      assert.equal(
        getCredential(database.sqlite).password_hash,
        `test-hash:${OLD_PASSWORD}`
      );

      for (const sessionId of [
        CURRENT_SESSION_ID,
        "session-other-1",
        "session-other-2"
      ]) {
        assert.equal(
          getSession(
            database.sqlite,
            sessionId
          ).revoked_at,
          null
        );
      }
    } finally {
      database.close();
    }
  }
);

test(
  "expired current session cannot authorize password change",
  async () => {
    const database = createDatabase();

    try {
      database.sqlite.prepare(`
        UPDATE user_sessions
        SET expires_at = ?
        WHERE session_id = ?
      `).run(
        "2000-01-01T00:00:00.000Z",
        CURRENT_SESSION_ID
      );

      await assert.rejects(
        performChange(database),
        error => {
          assert.equal(error.status, 409);
          return true;
        }
      );

      assert.equal(
        getCredential(database.sqlite).password_hash,
        `test-hash:${OLD_PASSWORD}`
      );

      assert.equal(
        getSession(
          database.sqlite,
          "session-other-1"
        ).revoked_at,
        null
      );

      assert.equal(
        getPasswordEvents(database.sqlite).length,
        0
      );
    } finally {
      database.close();
    }
  }
);
