
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import {
  checkPasswordResetConfirmationRateLimit,
  passwordResetConfirmationRateLimitConfiguration
} from "../src/security/password-reset-confirm-rate-limiter.js";

const HMAC_SECRET =
  "test-only-confirmation-rate-limit-secret-at-least-32-bytes";

const FIXED_TIME = new Date("2026-12-03T00:01:00.000Z");

const migration013 = readFileSync(
  new URL(
    "../migrations/0013_password_reset_confirmation_rate_limits.sql",
    import.meta.url
  ),
  "utf8"
);

class FakeStatement {
  constructor(sql) {
    this.sql = sql;
    this.bindings = [];
  }

  bind(...values) {
    this.bindings = values;
    return this;
  }
}

class FakeD1 {
  constructor() {
    this.records = new Map();
    this.queue = Promise.resolve();
  }

  prepare(sql) {
    return new FakeStatement(sql);
  }

  async batch(statements) {
    const operation = this.queue.then(() => {
      return statements.map(statement => {
        if (
          statement.sql.includes(
            "DELETE FROM password_reset_confirmation_rate_limits"
          )
        ) {
          const cutoff = statement.bindings[0];

          for (const [key, record] of this.records) {
            if (record.windowStartedAt < cutoff) {
              this.records.delete(key);
            }
          }

          return {
            success: true,
            results: []
          };
        }

        if (
          statement.sql.includes(
            "INSERT INTO password_reset_confirmation_rate_limits"
          )
        ) {
          const [
            rateLimitId,
            scopeType,
            subjectHash,
            windowStartedAt,
            updatedAt
          ] = statement.bindings;

          const key = `${scopeType}:${subjectHash}`;
          const existing = this.records.get(key);

          const requestCount =
            existing &&
            existing.windowStartedAt === windowStartedAt
              ? existing.requestCount + 1
              : 1;

          this.records.set(key, {
            rateLimitId,
            scopeType,
            subjectHash,
            windowStartedAt,
            requestCount,
            updatedAt
          });

          return {
            success: true,
            results: [
              { request_count: requestCount }
            ]
          };
        }

        throw new Error("Unexpected SQL in FakeD1 batch.");
      });
    });

    this.queue = operation.then(
      () => undefined,
      () => undefined
    );

    return operation;
  }
}

function createOptions(overrides = {}) {
  return {
    db: new FakeD1(),
    token: "A".repeat(43),
    clientIp: "203.0.113.10",
    hmacSecret: HMAC_SECRET,
    now: FIXED_TIME,
    ...overrides
  };
}

test("Confirmation rate limit configuration uses approved limits", () => {
  assert.deepEqual(
    passwordResetConfirmationRateLimitConfiguration,
    {
      windowMinutes: 15,
      tokenLimit: 5,
      ipLimit: 20,
      retentionHours: 24
    }
  );
});

test("A token is limited after five attempts in 15 minutes", async () => {
  const db = new FakeD1();
  const results = [];

  for (let index = 0; index < 6; index += 1) {
    results.push(
      await checkPasswordResetConfirmationRateLimit(
        createOptions({
          db,
          clientIp: `203.0.113.${index + 1}`
        })
      )
    );
  }

  assert.equal(results[4].allowed, true);
  assert.equal(results[5].allowed, false);
  assert.equal(results[5].tokenCount, 6);
});

test("An IP is limited after twenty attempts in 15 minutes", async () => {
  const db = new FakeD1();
  const results = [];

  for (let index = 0; index < 21; index += 1) {
    results.push(
      await checkPasswordResetConfirmationRateLimit(
        createOptions({
          db,
          token: String(index).padStart(43, "A")
        })
      )
    );
  }

  assert.equal(results[19].allowed, true);
  assert.equal(results[20].allowed, false);
  assert.equal(results[20].ipCount, 21);
});

test("Concurrent attempts cannot bypass the token limit", async () => {
  const db = new FakeD1();

  const results = await Promise.all(
    Array.from({ length: 20 }, () =>
      checkPasswordResetConfirmationRateLimit(
        createOptions({ db })
      )
    )
  );

  const allowedCount = results.filter(
    result => result.allowed
  ).length;

  assert.equal(allowedCount, 5);

  const tokenRecord = [...db.records.values()].find(
    record => record.scopeType === "TOKEN"
  );

  const ipRecord = [...db.records.values()].find(
    record => record.scopeType === "IP"
  );

  assert.equal(tokenRecord.requestCount, 20);
  assert.equal(ipRecord.requestCount, 20);
});

test("Invalid token format still consumes the IP quota", async () => {
  const db = new FakeD1();

  const result = await checkPasswordResetConfirmationRateLimit(
    createOptions({
      db,
      token: "invalid-token"
    })
  );

  assert.equal(result.allowed, true);
  assert.equal(result.tokenCount, null);
  assert.equal(result.ipCount, 1);

  assert.equal(
    [...db.records.values()].filter(
      record => record.scopeType === "TOKEN"
    ).length,
    0
  );

  assert.equal(
    [...db.records.values()].filter(
      record => record.scopeType === "IP"
    ).length,
    1
  );
});

test("A new 15-minute window resets both counters", async () => {
  const db = new FakeD1();

  const first = await checkPasswordResetConfirmationRateLimit(
    createOptions({ db })
  );

  const nextWindow =
    await checkPasswordResetConfirmationRateLimit(
      createOptions({
        db,
        now: new Date("2026-12-03T00:16:00.000Z")
      })
    );

  assert.equal(first.tokenCount, 1);
  assert.equal(first.ipCount, 1);
  assert.equal(nextWindow.tokenCount, 1);
  assert.equal(nextWindow.ipCount, 1);
  assert.equal(nextWindow.allowed, true);
});

test("Missing or short HMAC secret is rejected", async () => {
  await assert.rejects(
    () => checkPasswordResetConfirmationRateLimit(
      createOptions({ hmacSecret: undefined })
    ),
    /at least 32 bytes/
  );

  await assert.rejects(
    () => checkPasswordResetConfirmationRateLimit(
      createOptions({ hmacSecret: "short" })
    ),
    /at least 32 bytes/
  );
});

test("Missing or invalid trusted IP is rejected", async () => {
  await assert.rejects(
    () => checkPasswordResetConfirmationRateLimit(
      createOptions({ clientIp: undefined })
    ),
    /valid trusted client IP/
  );

  await assert.rejects(
    () => checkPasswordResetConfirmationRateLimit(
      createOptions({
        clientIp: "203.0.113.10, 198.51.100.1"
      })
    ),
    /valid trusted client IP/
  );
});

test("Database stores HMAC hashes rather than raw token or IP", async () => {
  const db = new FakeD1();
  const token = "B".repeat(43);
  const clientIp = "203.0.113.77";

  await checkPasswordResetConfirmationRateLimit(
    createOptions({
      db,
      token,
      clientIp
    })
  );

  const records = [...db.records.values()];

  assert.equal(records.length, 2);

  for (const record of records) {
    assert.equal(record.subjectHash.length, 64);
    assert.equal(record.subjectHash.includes(token), false);
    assert.equal(record.subjectHash.includes(clientIp), false);
  }
});

test("Migration 0013 creates the confirmation rate limit table", () => {
  const db = new DatabaseSync(":memory:");

  try {
    db.exec(migration013);

    const columns = db.prepare(`
      PRAGMA table_info(
        password_reset_confirmation_rate_limits
      )
    `).all();

    assert.ok(
      columns.some(column => column.name === "scope_type")
    );

    assert.ok(
      columns.some(column => column.name === "subject_hash")
    );

    assert.ok(
      columns.some(column => column.name === "request_count")
    );

    assert.throws(() => {
      db.prepare(`
        INSERT INTO password_reset_confirmation_rate_limits (
          rate_limit_id,
          scope_type,
          subject_hash,
          window_started_at,
          request_count,
          updated_at
        )
        VALUES (?, ?, ?, ?, 1, ?)
      `).run(
        "invalid-scope",
        "EMAIL",
        "a".repeat(64),
        FIXED_TIME.toISOString(),
        FIXED_TIME.toISOString()
      );
    }, /CHECK constraint failed/);
  } finally {
    db.close();
  }
});
