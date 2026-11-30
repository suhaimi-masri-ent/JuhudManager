
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

const migration = await readFile(
  new URL(
    "../migrations/0031_revoke_sessions_on_registration_rejection.sql",
    import.meta.url
  ),
  "utf8"
);

function createDatabase() {
  const db = new DatabaseSync(":memory:");

  db.exec(`
    CREATE TABLE user_registration_reviews (
      user_id TEXT PRIMARY KEY,
      registration_status TEXT NOT NULL,
      reviewed_at TEXT
    );

    CREATE TABLE user_sessions (
      session_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      revoked_at TEXT,
      revocation_reason TEXT
    );

    CREATE TABLE auth_events (
      event_id TEXT PRIMARY KEY,
      user_id TEXT,
      session_id TEXT,
      event_type TEXT NOT NULL,
      event_status TEXT NOT NULL,
      event_details TEXT,
      created_at TEXT NOT NULL
    );
  `);

  db.exec(migration);

  return db;
}

test(
  "registration rejection revokes all active sessions and records events",
  () => {
    const db = createDatabase();

    try {
      db.prepare(`
        INSERT INTO user_registration_reviews (
          user_id,
          registration_status
        )
        VALUES ('user-1', 'PENDING_REVIEW')
      `).run();

      db.prepare(`
        INSERT INTO user_sessions (
          session_id,
          user_id
        )
        VALUES
          ('session-1', 'user-1'),
          ('session-2', 'user-1'),
          ('session-other-user', 'user-2')
      `).run();

      db.prepare(`
        INSERT INTO user_sessions (
          session_id,
          user_id,
          revoked_at,
          revocation_reason
        )
        VALUES (
          'session-already-revoked',
          'user-1',
          '2026-01-01T00:00:00.000Z',
          'LOGOUT'
        )
      `).run();

      db.prepare(`
        UPDATE user_registration_reviews
        SET
          registration_status = 'REJECTED',
          reviewed_at = '2026-11-30T10:00:00.000Z'
        WHERE user_id = 'user-1'
      `).run();

      const sessions = db.prepare(`
        SELECT
          session_id,
          revoked_at,
          revocation_reason
        FROM user_sessions
        WHERE user_id = 'user-1'
        ORDER BY session_id
      `).all();

      const activeSessions = sessions.filter(
        session => session.revoked_at === null
      );

      assert.equal(activeSessions.length, 0);

      const revokedSessions = sessions.filter(
        session =>
          session.revocation_reason === "SECURITY_ACTION"
      );

      assert.equal(revokedSessions.length, 2);

      const events = db.prepare(`
        SELECT
          session_id,
          event_type,
          event_status,
          event_details
        FROM auth_events
        ORDER BY session_id
      `).all();

      assert.equal(events.length, 2);

      for (const event of events) {
        assert.equal(event.event_type, "SESSION_REVOKED");
        assert.equal(event.event_status, "SUCCESS");

        const details = JSON.parse(event.event_details);

        assert.equal(
          details.reason,
          "REGISTRATION_REJECTED"
        );

        assert.equal(
          details.revocationReason,
          "SECURITY_ACTION"
        );
      }

      assert.equal(
        events.some(
          event => event.session_id === "session-other-user"
        ),
        false
      );

      const previouslyRevoked = sessions.find(
        session => session.session_id === "session-already-revoked"
      );

      assert.equal(
        previouslyRevoked.revocation_reason,
        "LOGOUT"
      );
    } finally {
      db.close();
    }
  }
);

test(
  "registration approval does not revoke existing sessions",
  () => {
    const db = createDatabase();

    try {
      db.prepare(`
        INSERT INTO user_registration_reviews (
          user_id,
          registration_status
        )
        VALUES ('user-2', 'PENDING_REVIEW')
      `).run();

      db.prepare(`
        INSERT INTO user_sessions (
          session_id,
          user_id
        )
        VALUES ('session-approval', 'user-2')
      `).run();

      db.prepare(`
        UPDATE user_registration_reviews
        SET
          registration_status = 'APPROVED',
          reviewed_at = '2026-11-30T11:00:00.000Z'
        WHERE user_id = 'user-2'
      `).run();

      const session = db.prepare(`
        SELECT revoked_at, revocation_reason
        FROM user_sessions
        WHERE session_id = 'session-approval'
      `).get();

      assert.equal(session.revoked_at, null);
      assert.equal(session.revocation_reason, null);

      const eventCount = db.prepare(`
        SELECT COUNT(*) AS total
        FROM auth_events
      `).get();

      assert.equal(eventCount.total, 0);
    } finally {
      db.close();
    }
  }
);
