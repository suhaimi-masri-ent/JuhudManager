
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

import {
  createSession,
  authenticateSession,
  revokeSession
} from "../src/auth/sessions.js";

import {
  handleSessionRequest
} from "../src/routes/session.js";

const TEST_ENV = {
  HMAC_SECRET: "test-only-session-hmac-secret"
};

const TEST_USER_ID = "test-session-user";

function createDatabase() {
  const sqlite = new DatabaseSync(":memory:");

  sqlite.exec(`
    CREATE TABLE users (
      user_id TEXT PRIMARY KEY,
      account_status TEXT NOT NULL
    );

    CREATE TABLE user_registration_reviews (
      user_id TEXT PRIMARY KEY,
      registration_status TEXT NOT NULL,
      admin_assisted_recovery_at TEXT,
      admin_assisted_recovery_by TEXT,
      admin_assisted_recovery_method TEXT
    );

    CREATE TABLE super_admin_bootstrap_state (
      user_id TEXT PRIMARY KEY,
      bootstrap_status TEXT
    );

    CREATE TABLE user_roles (
      user_id TEXT NOT NULL,
      role_id TEXT NOT NULL
    );

    CREATE TABLE user_auth_identities (
      user_id TEXT NOT NULL,
      identity_type TEXT NOT NULL,
      identity_scope TEXT NOT NULL,
      verification_status TEXT NOT NULL,
      verified_at TEXT
    );

    CREATE TABLE user_credentials (
      user_id TEXT NOT NULL,
      credential_type TEXT NOT NULL,
      revoked_at TEXT
    );

    CREATE TABLE user_registration_identity_details (
      user_id TEXT NOT NULL,
      identity_type TEXT NOT NULL,
      identity_status TEXT NOT NULL
    );

    CREATE TABLE user_sessions (
      session_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL,
      device_name TEXT,
      device_type TEXT NOT NULL,
      ip_address TEXT,
      user_agent TEXT,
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
      created_at TEXT NOT NULL
    );

    CREATE TABLE roles (
      role_id TEXT PRIMARY KEY,
      role_code TEXT,
      role_name TEXT
    );

    CREATE TABLE user_country_assignments (
      assignment_id TEXT PRIMARY KEY,
      user_id TEXT,
      country_id TEXT,
      assignment_role_code TEXT,
      assignment_status TEXT,
      assigned_at TEXT
    );

    CREATE TABLE countries (
      country_id TEXT PRIMARY KEY,
      country_code TEXT,
      country_name TEXT,
      country_status TEXT
    );
  `);

  sqlite.prepare(`
    INSERT INTO users (user_id, account_status)
    VALUES (?, 'ACTIVE')
  `).run(TEST_USER_ID);

  sqlite.prepare(`
    INSERT INTO user_registration_reviews (
      user_id,
      registration_status
    )
    VALUES (?, 'APPROVED')
  `).run(TEST_USER_ID);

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

async function makeSession(db) {
  return createSession({
    db,
    env: TEST_ENV,
    userId: TEST_USER_ID,
    deviceName: "Automated Test Device",
    deviceType: "OTHER"
  });
}

function getSession(sqlite, sessionId) {
  return sqlite.prepare(`
    SELECT *
    FROM user_sessions
    WHERE session_id = ?
  `).get(sessionId);
}

test(
  "session creation stores only token hash and records creation audit",
  async () => {
    const database = createDatabase();

    try {
      const session = await makeSession(database.db);

      assert.match(
        session.token,
        /^[A-Za-z0-9_-]{43}$/
      );

      const stored = getSession(
        database.sqlite,
        session.sessionId
      );

      assert.ok(stored);
      assert.notEqual(stored.token_hash, session.token);
      assert.equal(stored.user_id, TEST_USER_ID);
      assert.equal(stored.revoked_at, null);
      assert.equal(stored.device_type, "OTHER");

      assert.equal(
        new Date(stored.expires_at).getTime() -
          new Date(stored.created_at).getTime(),
        30 * 60 * 1000
      );

      assert.equal(
        new Date(stored.max_expires_at).getTime() -
          new Date(stored.created_at).getTime(),
        12 * 60 * 60 * 1000
      );

      const event = database.sqlite.prepare(`
        SELECT event_type, event_status
        FROM auth_events
        WHERE session_id = ?
      `).get(session.sessionId);

      assert.equal(event.event_type, "SESSION_CREATED");
      assert.equal(event.event_status, "SUCCESS");
    } finally {
      database.close();
    }
  }
);

test(
  "authenticated activity refreshes inactivity expiry",
  async () => {
    const database = createDatabase();

    try {
      const session = await makeSession(database.db);

      const previousExpiry = new Date(
        Date.now() + 60 * 1000
      ).toISOString();

      database.sqlite.prepare(`
        UPDATE user_sessions
        SET
          expires_at = ?,
          last_activity_at = ?
        WHERE session_id = ?
      `).run(
        previousExpiry,
        "2026-01-01T00:00:00.000Z",
        session.sessionId
      );

      const authenticated = await authenticateSession({
        db: database.db,
        env: TEST_ENV,
        token: session.token
      });

      assert.ok(authenticated);
      assert.equal(authenticated.authenticated, true);
      assert.equal(authenticated.sessionId, session.sessionId);

      const updated = getSession(
        database.sqlite,
        session.sessionId
      );

      assert.ok(
        new Date(updated.expires_at).getTime() >
          new Date(previousExpiry).getTime()
      );

      assert.ok(
        new Date(updated.last_activity_at).getTime() >
          new Date("2026-01-01T00:00:00.000Z").getTime()
      );
    } finally {
      database.close();
    }
  }
);

test(
  "session cannot authenticate after inactivity expiry",
  async () => {
    const database = createDatabase();

    try {
      const session = await makeSession(database.db);

      database.sqlite.prepare(`
        UPDATE user_sessions
        SET expires_at = ?
        WHERE session_id = ?
      `).run(
        "2000-01-01T00:00:00.000Z",
        session.sessionId
      );

      const authenticated = await authenticateSession({
        db: database.db,
        env: TEST_ENV,
        token: session.token
      });

      assert.equal(authenticated, null);
    } finally {
      database.close();
    }
  }
);

test(
  "session cannot authenticate after the 12-hour maximum lifetime",
  async () => {
    const database = createDatabase();

    try {
      const session = await makeSession(database.db);

      database.sqlite.prepare(`
        UPDATE user_sessions
        SET
          expires_at = ?,
          max_expires_at = ?
        WHERE session_id = ?
      `).run(
        "2000-01-01T00:00:00.000Z",
        "2000-01-01T00:00:00.000Z",
        session.sessionId
      );

      const authenticated = await authenticateSession({
        db: database.db,
        env: TEST_ENV,
        token: session.token
      });

      assert.equal(authenticated, null);
    } finally {
      database.close();
    }
  }
);

test(
  "revoking a session prevents authentication and records audit",
  async () => {
    const database = createDatabase();

    try {
      const session = await makeSession(database.db);

      const result = await revokeSession({
        db: database.db,
        sessionId: session.sessionId,
        userId: TEST_USER_ID,
        reason: "USER_REVOKED"
      });

      assert.equal(result.revoked, true);
      assert.equal(result.reason, "USER_REVOKED");

      const stored = getSession(
        database.sqlite,
        session.sessionId
      );

      assert.ok(stored.revoked_at);
      assert.equal(
        stored.revocation_reason,
        "USER_REVOKED"
      );

      const authenticated = await authenticateSession({
        db: database.db,
        env: TEST_ENV,
        token: session.token
      });

      assert.equal(authenticated, null);

      const event = database.sqlite.prepare(`
        SELECT event_type, event_status, event_details
        FROM auth_events
        WHERE session_id = ?
          AND event_type = 'SESSION_REVOKED'
      `).get(session.sessionId);

      assert.ok(event);
      assert.equal(event.event_status, "SUCCESS");
      assert.equal(
        JSON.parse(event.event_details).reason,
        "USER_REVOKED"
      );
    } finally {
      database.close();
    }
  }
);

test(
  "logout-all revokes every active session and records one audit event",
  async () => {
    const database = createDatabase();

    try {
      const firstSession = await makeSession(database.db);
      const secondSession = await makeSession(database.db);

      const request = new Request(
        "https://example.test/auth/logout-all",
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${firstSession.token}`,
            "User-Agent": "JuhudManager Automated Test"
          }
        }
      );

      const response = await handleSessionRequest(
        request,
        {
          DB: database.db,
          ...TEST_ENV
        },
        new URL(request.url)
      );

      assert.ok(response);
      assert.equal(response.status, 200);

      const body = await response.json();

      assert.equal(body.ok, true);
      assert.equal(body.revokedCount, 2);

      const sessions = database.sqlite.prepare(`
        SELECT revoked_at, revocation_reason
        FROM user_sessions
        WHERE user_id = ?
      `).all(TEST_USER_ID);

      assert.equal(sessions.length, 2);

      for (const item of sessions) {
        assert.ok(item.revoked_at);
        assert.equal(item.revocation_reason, "LOGOUT_ALL");
      }

      const audit = database.sqlite.prepare(`
        SELECT event_type, event_status, event_details
        FROM auth_events
        WHERE event_type = 'SESSION_REVOKED_ALL'
          AND user_id = ?
      `).all(TEST_USER_ID);

      assert.equal(audit.length, 1);
      assert.equal(audit[0].event_status, "SUCCESS");
      assert.equal(
        JSON.parse(audit[0].event_details).reason,
        "LOGOUT_ALL"
      );

      const firstAuth = await authenticateSession({
        db: database.db,
        env: TEST_ENV,
        token: firstSession.token
      });

      const secondAuth = await authenticateSession({
        db: database.db,
        env: TEST_ENV,
        token: secondSession.token
      });

      assert.equal(firstAuth, null);
      assert.equal(secondAuth, null);
    } finally {
      database.close();
    }
  }
);


test(
  "session cannot authenticate after registration is rejected",
  async () => {
    const database = createDatabase();

    try {
      const session = await makeSession(database.db);

      database.sqlite.prepare(`
        UPDATE user_registration_reviews
        SET registration_status = 'REJECTED'
        WHERE user_id = ?
      `).run(TEST_USER_ID);

      database.sqlite.prepare(`
        UPDATE users
        SET account_status = 'DISABLED'
        WHERE user_id = ?
      `).run(TEST_USER_ID);

      const authenticated = await authenticateSession({
        db: database.db,
        env: TEST_ENV,
        token: session.token
      });

      assert.equal(authenticated, null);

      const stored = getSession(
        database.sqlite,
        session.sessionId
      );

      assert.ok(stored);
    } finally {
      database.close();
    }
  }
);
