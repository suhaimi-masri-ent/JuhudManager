
import test from "node:test";
import assert from "node:assert/strict";

import {
  checkPasswordResetRateLimit,
  passwordResetRateLimitConfiguration
} from "../src/security/password-reset-rate-limiter.js";

const HMAC_SECRET =
  "test-only-rate-limit-secret-with-at-least-32-bytes";

const FIXED_TIME = new Date("2026-12-03T00:01:00.000Z");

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
        if (statement.sql.includes("DELETE FROM")) {
          const cutoff = statement.bindings[0];

          for (const [key, record] of this.records) {
            if (record.windowStartedAt < cutoff) {
              this.records.delete(key);
            }
          }

          return { success: true, results: [] };
        }

        if (
          statement.sql.includes(
            "INSERT INTO password_reset_rate_limits"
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
            results: [{ request_count: requestCount }]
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
    email: "user@example.com",
    clientIp: "203.0.113.10",
    hmacSecret: HMAC_SECRET,
    now: FIXED_TIME,
    ...overrides
  };
}

test("Rate limit configuration uses approved limits", () => {
  assert.deepEqual(
    passwordResetRateLimitConfiguration,
    {
      windowMinutes: 15,
      emailLimit: 3,
      ipLimit: 10,
      retentionHours: 24
    }
  );
});

test("Email is limited after three requests in 15 minutes", async () => {
  const db = new FakeD1();

  const results = [];

  for (let index = 0; index < 4; index += 1) {
    results.push(
      await checkPasswordResetRateLimit(
        createOptions({
          db,
          clientIp: `203.0.113.${index + 1}`
        })
      )
    );
  }

  assert.equal(results[0].allowed, true);
  assert.equal(results[1].allowed, true);
  assert.equal(results[2].allowed, true);
  assert.equal(results[3].allowed, false);

  assert.equal(results[3].emailCount, 4);
});

test("IP is limited after ten requests in 15 minutes", async () => {
  const db = new FakeD1();

  const results = [];

  for (let index = 0; index < 11; index += 1) {
    results.push(
      await checkPasswordResetRateLimit(
        createOptions({
          db,
          email: `user${index}@example.com`
        })
      )
    );
  }

  assert.equal(results[9].allowed, true);
  assert.equal(results[10].allowed, false);
  assert.equal(results[10].ipCount, 11);
});

test("Concurrent requests cannot bypass the email limit", async () => {
  const db = new FakeD1();

  const results = await Promise.all(
    Array.from({ length: 20 }, () =>
      checkPasswordResetRateLimit(
        createOptions({ db })
      )
    )
  );

  const allowedCount = results.filter(
    result => result.allowed
  ).length;

  assert.equal(allowedCount, 3);

  const emailRecord = [...db.records.values()].find(
    record => record.scopeType === "EMAIL"
  );

  const ipRecord = [...db.records.values()].find(
    record => record.scopeType === "IP"
  );

  assert.equal(emailRecord.requestCount, 20);
  assert.equal(ipRecord.requestCount, 20);
});

test("Invalid email still consumes the IP quota", async () => {
  const db = new FakeD1();

  const result = await checkPasswordResetRateLimit(
    createOptions({
      db,
      email: "not-an-email"
    })
  );

  assert.equal(result.allowed, true);
  assert.equal(result.emailCount, null);
  assert.equal(result.ipCount, 1);

  assert.equal(
    [...db.records.values()].filter(
      record => record.scopeType === "EMAIL"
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

test("A new 15-minute window resets the counter", async () => {
  const db = new FakeD1();

  const first = await checkPasswordResetRateLimit(
    createOptions({ db })
  );

  const nextWindow = await checkPasswordResetRateLimit(
    createOptions({
      db,
      now: new Date("2026-12-03T00:16:00.000Z")
    })
  );

  assert.equal(first.emailCount, 1);
  assert.equal(nextWindow.emailCount, 1);
  assert.equal(nextWindow.ipCount, 1);
  assert.equal(nextWindow.allowed, true);
});

test("Missing or short HMAC secret is rejected", async () => {
  await assert.rejects(
    () => checkPasswordResetRateLimit(
      createOptions({ hmacSecret: undefined })
    ),
    /at least 32 bytes/
  );

  await assert.rejects(
    () => checkPasswordResetRateLimit(
      createOptions({ hmacSecret: "short" })
    ),
    /at least 32 bytes/
  );
});

test("Missing or invalid trusted IP is rejected", async () => {
  await assert.rejects(
    () => checkPasswordResetRateLimit(
      createOptions({ clientIp: undefined })
    ),
    /valid trusted client IP/
  );

  await assert.rejects(
    () => checkPasswordResetRateLimit(
      createOptions({ clientIp: "203.0.113.10, 198.51.100.1" })
    ),
    /valid trusted client IP/
  );
});

test("Database stores hashes rather than raw email or IP", async () => {
  const db = new FakeD1();

  await checkPasswordResetRateLimit(
    createOptions({ db })
  );

  const records = [...db.records.values()];

  assert.equal(records.length, 2);

  for (const record of records) {
    assert.equal(record.subjectHash.length, 64);
    assert.equal(
      record.subjectHash.includes("user@example.com"),
      false
    );
    assert.equal(
      record.subjectHash.includes("203.0.113.10"),
      false
    );
  }
});
