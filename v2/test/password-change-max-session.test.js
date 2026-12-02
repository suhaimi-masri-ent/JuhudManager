
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

mock.module("../src/auth/password.js", {
  exports: {
    validatePassword(password) {
      if (
        typeof password !== "string" ||
        Array.from(password).length < 12 ||
        new TextEncoder().encode(password).length > 1024
      ) {
        const error = new Error("Invalid password.");
        error.status = 400;
        throw error;
      }
    },

    isAcceptablePasswordHash(value) {
      return typeof value === "string" &&
        value.startsWith("test-hash:");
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

test(
  "password change rejects a session beyond its 12-hour maximum expiry",
  async () => {
    const sqlite = new DatabaseSync(":memory:");

    try {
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
          changed_at TEXT,
          updated_at TEXT,
          revoked_at TEXT
        );

        CREATE TABLE user_sessions (
          session_id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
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
          created_at TEXT
        );
      `);

      const userId = "max-expiry-test-user";
      const sessionId = "max-expiry-test-session";
      const oldPassword = "Old-Strong-Password-123!";
      const newPassword = "New-Strong-Password-456!";

      const now = new Date();
      const futureExpiry = new Date(
        now.getTime() + 15 * 60 * 1000
      ).toISOString();

      const expiredMaximum = new Date(
        now.getTime() - 1000
      ).toISOString();

      sqlite.prepare(`
        INSERT INTO users (user_id, account_status)
        VALUES (?, 'ACTIVE')
      `).run(userId);

      sqlite.prepare(`
        INSERT INTO user_credentials (
          credential_id,
          user_id,
          credential_type,
          password_hash
        )
        VALUES (?, ?, 'PASSWORD', ?)
      `).run(
        "max-expiry-credential",
        userId,
        `test-hash:${oldPassword}`
      );

      sqlite.prepare(`
        INSERT INTO user_sessions (
          session_id,
          user_id,
          expires_at,
          max_expires_at,
          revoked_at,
          revocation_reason
        )
        VALUES (?, ?, ?, ?, NULL, NULL)
      `).run(
        sessionId,
        userId,
        futureExpiry,
        expiredMaximum
      );

      function wrapStatement(sql, values = []) {
        return {
          bind(...boundValues) {
            return wrapStatement(sql, boundValues);
          },

          async first() {
            return sqlite.prepare(sql).get(...values) ?? null;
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

      await assert.rejects(
        changePassword({
          db,
          userId,
          currentSessionId: sessionId,
          currentPassword: oldPassword,
          newPassword,
          request: new Request(
            "https://example.test/auth/password/change",
            { method: "POST" }
          )
        }),
        error => {
          assert.equal(error.status, 409);
          return true;
        }
      );

      const credential = sqlite.prepare(`
        SELECT password_hash
        FROM user_credentials
        WHERE user_id = ?
      `).get(userId);

      assert.equal(
        credential.password_hash,
        `test-hash:${oldPassword}`
      );

      const session = sqlite.prepare(`
        SELECT revoked_at, revocation_reason
        FROM user_sessions
        WHERE session_id = ?
      `).get(sessionId);

      assert.equal(session.revoked_at, null);
      assert.equal(session.revocation_reason, null);

      const events = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM auth_events
        WHERE user_id = ?
      `).get(userId);

      assert.equal(events.total, 0);
    } finally {
      sqlite.close();
    }
  }
);
