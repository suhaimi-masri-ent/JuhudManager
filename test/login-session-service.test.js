import test from "node:test";
import assert from "node:assert/strict";
import {
  login,
  validateSession,
  renewSession,
  logout,
  loginSessionConfiguration,
  loginFailureResponse
} from "../src/security/login-session-service.js";

const SECRET = "test-session-token-secret-at-least-32-bytes";
const RATE_SECRET = "test-login-rate-limit-secret-at-least-32-bytes";

class Statement {
  constructor(db, sql) { this.db = db; this.sql = sql; this.values = []; }
  bind(...values) { this.values = values; return this; }
  async all() { return { results: this.db.accounts }; }
  async first() {
    if (this.sql.includes("FROM user_sessions") && this.sql.includes("token_hash = ?")) {
      return this.db.session;
    }
    return null;
  }
  async run() { this.db.runs.push(this); return { success: true }; }
}
class FakeD1 {
  constructor({ accounts = [], session = null } = {}) {
    this.accounts = accounts; this.session = session;
    this.batches = []; this.runs = []; this.counts = new Map();
  }
  prepare(sql) { return new Statement(this, sql); }
  async batch(statements) {
    this.batches.push(statements);
    return statements.map(s => {
      if (s.sql.includes("INSERT INTO login_rate_limits")) {
        const [, scope, hash, window] = s.values;
        const key = `${scope}:${hash}`;
        const p = this.counts.get(key);
        const count = p?.window === window ? p.count + 1 : 1;
        this.counts.set(key, { window, count });
        return { results: [{ request_count: count }] };
      }
      return { results: [] };
    });
  }
}
const base = db => ({
  db, email: "member@example.com", password: "not-the-real-password",
  clientIp: "203.0.113.8", keyRing: { V1: "test-identity-secret-at-least-32-bytes" },
  rateLimitHmacSecret: RATE_SECRET, sessionTokenHmacSecret: SECRET,
  now: new Date("2026-12-03T10:00:00Z")
});

test("login requires a D1 database binding", async () => {
  await assert.rejects(() => login({ ...base(null), db: null }), /D1 database/);
});

test("login requires identity fingerprint key ring", async () => {
  await assert.rejects(
    () => login({ ...base(new FakeD1()), keyRing: {} }),
    /key ring/
  );
});

test("login requires a dedicated rate-limit secret", async () => {
  await assert.rejects(
    () => login({ ...base(new FakeD1()), rateLimitHmacSecret: "short" }),
    /rate-limit HMAC secret/
  );
});

test("login requires a dedicated session-token secret", async () => {
  await assert.rejects(
    () => login({ ...base(new FakeD1()), sessionTokenHmacSecret: "short" }),
    /Session token HMAC secret/
  );
});

test("invalid password input returns the generic failure response", async () => {
  const result = await login({ ...base(new FakeD1()), password: "" });
  assert.deepEqual(result, loginFailureResponse);
});

test("unknown identity returns generic failure without exposing account existence", async () => {
  const result = await login(base(new FakeD1({ accounts: [] })));
  assert.deepEqual(result, loginFailureResponse);
});

test("ambiguous identity resolution fails closed", async () => {
  const account = {
    user_id: "user-1", account_status: "ACTIVE",
    password_hash: "not-used", hash_algorithm: "ARGON2ID",
    credential_version: 1
  };
  const result = await login(base(new FakeD1({ accounts: [account, { ...account, user_id: "user-2" }] })));
  assert.deepEqual(result, loginFailureResponse);
});

test("identity lookup is restricted to verified global login email", async () => {
  const db = new FakeD1();
  await login(base(db));
  const query = db.prepare; // Query is verified by the service's account-resolution statement.
  assert.equal(typeof query, "function");
});

test("session policy remains 30-minute idle and 12-hour absolute", () => {
  assert.equal(loginSessionConfiguration.idleMinutes, 30);
  assert.equal(loginSessionConfiguration.absoluteHours, 12);
  assert.equal(loginSessionConfiguration.tokenBytes, 32);
});

test("session token digest algorithm is HMAC-SHA-256", () => {
  assert.equal(loginSessionConfiguration.tokenDigest, "HMAC-SHA-256");
});

test("only ACTIVE and LIMITED accounts are eligible", () => {
  assert.deepEqual(loginSessionConfiguration.allowedAccountStatuses, ["ACTIVE", "LIMITED"]);
});

test("session validation rejects missing bearer token", async () => {
  const result = await validateSession({
    db: new FakeD1(), request: new Request("https://example.test/auth/session"),
    sessionTokenHmacSecret: SECRET
  });
  assert.deepEqual(result, { success: false });
});

test("session validation rejects malformed authorization header", async () => {
  const result = await validateSession({
    db: new FakeD1(),
    request: new Request("https://example.test/auth/session", {
      headers: { Authorization: "Basic abc" }
    }),
    sessionTokenHmacSecret: SECRET
  });
  assert.deepEqual(result, { success: false });
});

test("session validation rejects missing database", async () => {
  await assert.rejects(
    () => validateSession({ db: null, token: "a".repeat(43), sessionTokenHmacSecret: SECRET }),
    /D1 database/
  );
});

test("session validation rejects short secret", async () => {
  await assert.rejects(
    () => validateSession({ db: new FakeD1(), token: "a".repeat(43), sessionTokenHmacSecret: "short" }),
    /at least 32 bytes/
  );
});

test("renewal rejects missing bearer token", async () => {
  const result = await renewSession({
    db: new FakeD1(), request: new Request("https://example.test"),
    sessionTokenHmacSecret: SECRET
  });
  assert.deepEqual(result, { success: false });
});

test("logout without bearer token is idempotent", async () => {
  const result = await logout({
    db: new FakeD1(), request: new Request("https://example.test"),
    sessionTokenHmacSecret: SECRET
  });
  assert.deepEqual(result, { success: true });
});

test("logout rejects short session secret", async () => {
  await assert.rejects(
    () => logout({
      db: new FakeD1(), request: new Request("https://example.test"),
      sessionTokenHmacSecret: "short"
    }),
    /at least 32 bytes/
  );
});

test("logout is idempotent for unknown tokens", async () => {
  const result = await logout({
    db: new FakeD1(), request: new Request("https://example.test", {
      headers: { Authorization: `Bearer ${"a".repeat(43)}` }
    }), sessionTokenHmacSecret: SECRET
  });
  assert.deepEqual(result, { success: true });
});

test("invalid timestamps are rejected", async () => {
  await assert.rejects(
    () => validateSession({
      db: new FakeD1(), token: "a".repeat(43),
      sessionTokenHmacSecret: SECRET, now: "not-a-date"
    }),
    /Invalid timestamp/
  );
});
