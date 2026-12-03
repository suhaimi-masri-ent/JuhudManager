import test from "node:test";
import assert from "node:assert/strict";
import {
  checkLoginRateLimit,
  loginRateLimitConfiguration
} from "../src/security/login-rate-limiter.js";

const SECRET = "test-login-rate-limit-secret-at-least-32-bytes";

class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
}
class FakeD1 {
  constructor() { this.counts = new Map(); this.batches = []; }
  prepare(sql) { return new Statement(this, sql); }
  async batch(statements) {
    this.batches.push(statements);
    return statements.map(s => {
      if (!s.sql.includes("INSERT INTO login_rate_limits")) return { results: [] };
      const [, scope, hash, window] = s.values;
      const key = `${scope}:${hash}`;
      const previous = this.counts.get(key);
      const count = previous?.window === window ? previous.count + 1 : 1;
      this.counts.set(key, { window, count });
      return { results: [{ request_count: count }] };
    });
  }
}

const options = db => ({
  db, email: " Person@Example.com ", clientIp: "203.0.113.7",
  hmacSecret: SECRET, now: new Date("2026-12-03T10:00:00Z")
});

test("login rate limit uses separate EMAIL and IP counters", async () => {
  const db = new FakeD1();
  const result = await checkLoginRateLimit(options(db));
  assert.equal(result.allowed, true);
  assert.equal(result.emailCount, 1);
  assert.equal(result.ipCount, 1);
  assert.equal(db.counts.size, 2);
});

test("invalid email still consumes IP quota", async () => {
  const db = new FakeD1();
  const result = await checkLoginRateLimit({ ...options(db), email: "invalid" });
  assert.equal(result.emailCount, null);
  assert.equal(result.ipCount, 1);
  assert.equal(db.counts.size, 1);
});

test("email is normalized before its quota hash is calculated", async () => {
  const first = new FakeD1();
  const second = new FakeD1();
  await checkLoginRateLimit(options(first));
  await checkLoginRateLimit({ ...options(second), email: "person@example.com" });
  const a = [...first.counts.keys()].find(k => k.startsWith("EMAIL:"));
  const b = [...second.counts.keys()].find(k => k.startsWith("EMAIL:"));
  assert.equal(a, b);
});

test("missing database binding is rejected", async () => {
  await assert.rejects(
    () => checkLoginRateLimit({ ...options(null), db: null }),
    /D1 database binding/
  );
});

test("short HMAC secret is rejected", async () => {
  await assert.rejects(
    () => checkLoginRateLimit({ ...options(new FakeD1()), hmacSecret: "short" }),
    /at least 32 bytes/
  );
});

test("missing trusted IP is rejected", async () => {
  await assert.rejects(
    () => checkLoginRateLimit({ ...options(new FakeD1()), clientIp: "" }),
    /trusted client IP/
  );
});

test("malformed IP containing forwarded-list syntax is rejected", async () => {
  await assert.rejects(
    () => checkLoginRateLimit({ ...options(new FakeD1()), clientIp: "1.2.3.4, 5.6.7.8" }),
    /trusted client IP/
  );
});

test("rate limit configuration is fixed at the agreed policy", () => {
  assert.deepEqual(loginRateLimitConfiguration, {
    windowMinutes: 15, emailLimit: 5, ipLimit: 20, retentionHours: 24
  });
});

test("rate limit checks fail closed when D1 batch fails", async () => {
  const db = new FakeD1();
  db.batch = async () => { throw new Error("D1 unavailable"); };
  await assert.rejects(
    () => checkLoginRateLimit(options(db)),
    /D1 unavailable/
  );
});

test("rate limit counter statements are parameterized", async () => {
  const db = new FakeD1();
  await checkLoginRateLimit(options(db));
  const inserts = db.batches[0].filter(s => s.sql.includes("INSERT INTO login_rate_limits"));
  assert.equal(inserts.length, 2);
  assert.ok(inserts.every(s => s.values.length === 5));
});
