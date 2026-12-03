
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

import {
  checkPasswordResetConfirmationRateLimit
} from "../src/security/password-reset-confirm-rate-limiter.js";

const HMAC_SECRET =
  "test-only-confirmation-rate-limit-secret-at-least-32-bytes";

const MIGRATION = readFileSync(
  new URL(
    "../migrations/0013_password_reset_confirmation_rate_limits.sql",
    import.meta.url
  ),
  "utf8"
);

const FIXED_TIME = new Date("2026-12-03T00:01:00.000Z");

class SQLiteD1Adapter {
  constructor() {
    this.sqlite = new DatabaseSync(":memory:");
    this.sqlite.exec(MIGRATION);
    this.queue = Promise.resolve();
  }

  prepare(sql) {
    return {
      sql,
      bind(...bindings) {
        return { sql, bindings };
      }
    };
  }

  batch(statements) {
    const operation = this.queue.then(() => {
      this.sqlite.exec("BEGIN IMMEDIATE");

      try {
        const results = statements.map(statement => {
          const prepared = this.sqlite.prepare(statement.sql);

          if (/RETURNING\s+request_count/i.test(statement.sql)) {
            return {
              success: true,
              results: prepared.all(...statement.bindings)
            };
          }

          prepared.run(...statement.bindings);

          return {
            success: true,
            results: []
          };
        });

        this.sqlite.exec("COMMIT");
        return results;
      } catch (error) {
        this.sqlite.exec("ROLLBACK");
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

function options(db, overrides = {}) {
  return {
    db,
    token: "A".repeat(43),
    clientIp: "203.0.113.10",
    hmacSecret: HMAC_SECRET,
    now: FIXED_TIME,
    ...overrides
  };
}

test("SQLite: token limit is enforced by real UPSERT statements", async () => {
  const db = new SQLiteD1Adapter();

  try {
    const results = [];

    for (let index = 0; index < 6; index += 1) {
      results.push(
        await checkPasswordResetConfirmationRateLimit(
          options(db, {
            clientIp: `203.0.113.${index + 1}`
          })
        )
      );
    }

    assert.equal(results[4].allowed, true);
    assert.equal(results[5].allowed, false);
    assert.equal(results[5].tokenCount, 6);

    const row = db.sqlite.prepare(`
      SELECT request_count
      FROM password_reset_confirmation_rate_limits
      WHERE scope_type = 'TOKEN'
    `).get();

    assert.equal(row.request_count, 6);
  } finally {
    db.close();
  }
});

test("SQLite: IP limit is enforced across different tokens", async () => {
  const db = new SQLiteD1Adapter();

  try {
    const results = [];

    for (let index = 0; index < 21; index += 1) {
      results.push(
        await checkPasswordResetConfirmationRateLimit(
          options(db, {
            token: String(index).padStart(43, "A")
          })
        )
      );
    }

    assert.equal(results[19].allowed, true);
    assert.equal(results[20].allowed, false);
    assert.equal(results[20].ipCount, 21);
  } finally {
    db.close();
  }
});

test("SQLite: concurrent batches cannot bypass token limit", async () => {
  const db = new SQLiteD1Adapter();

  try {
    const results = await Promise.all(
      Array.from({ length: 20 }, () =>
        checkPasswordResetConfirmationRateLimit(
          options(db)
        )
      )
    );

    assert.equal(
      results.filter(result => result.allowed).length,
      5
    );

    const rows = db.sqlite.prepare(`
      SELECT scope_type, request_count
      FROM password_reset_confirmation_rate_limits
      ORDER BY scope_type
    `).all();

    const tokenRow = rows.find(
      row => row.scope_type === "TOKEN"
    );

    const ipRow = rows.find(
      row => row.scope_type === "IP"
    );

    assert.equal(tokenRow.request_count, 20);
    assert.equal(ipRow.request_count, 20);
  } finally {
    db.close();
  }
});

test("SQLite: a new 15-minute window resets counters", async () => {
  const db = new SQLiteD1Adapter();

  try {
    const first = await checkPasswordResetConfirmationRateLimit(
      options(db)
    );

    const second = await checkPasswordResetConfirmationRateLimit(
      options(db, {
        now: new Date("2026-12-03T00:16:00.000Z")
      })
    );

    assert.equal(first.tokenCount, 1);
    assert.equal(first.ipCount, 1);
    assert.equal(second.tokenCount, 1);
    assert.equal(second.ipCount, 1);
    assert.equal(second.allowed, true);
  } finally {
    db.close();
  }
});
