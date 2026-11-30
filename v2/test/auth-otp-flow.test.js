
import test from "node:test";
import assert from "node:assert/strict";

import { requestRegistrationOtp } from "../src/auth/otp.js";
import { hashValue } from "../src/auth/crypto.js";

const env = {
  HMAC_SECRET: "test-only-hmac-secret-with-sufficient-entropy",
  OTP_HASH_SECRET: "test-only-otp-secret-with-sufficient-entropy",
  ENCRYPTION_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY"
};

const userId = "user-1";
const identityId = "identity-1";
const destination = "user@example.com";

class Statement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.args = [];
  }

  bind(...args) {
    this.args = args;
    return this;
  }

  async first() {
    const db = this.db;
    const sql = this.sql;

    if (sql.includes("FROM user_auth_identities i")) {
      const [requestedIdentity, requestedUser, identityHash, now] =
        this.args;

      const i = db.identity;
      const u = db.user;
      const r = db.review;
      const c = db.claim;

      if (
        i?.identity_id === requestedIdentity &&
        i.user_id === requestedUser &&
        i.identity_type === "EMAIL" &&
        i.identity_scope === "GLOBAL" &&
        i.identity_hash === identityHash &&
        i.verification_status === "PENDING" &&
        i.expires_at > now &&
        u?.user_id === requestedUser &&
        u.account_status === "DISABLED" &&
        u.email === null &&
        r?.registration_status === "AWAITING_EMAIL_VERIFICATION" &&
        r.draft_expired_at == null &&
        r.draft_expires_at > now &&
        c?.user_id === requestedUser &&
        c.identity_id === requestedIdentity &&
        c.claim_status === "ACTIVE" &&
        c.expires_at > now
      ) {
        return {
          identity_id: i.identity_id,
          claim_id: c.claim_id
        };
      }

      return null;
    }

    throw new Error("Unexpected SELECT: " + sql);
  }

  async run() {
    const db = this.db;
    const sql = this.sql;
    const a = this.args;

    // Scheduled/inline draft expiry has its own six UPDATE statements.
    // Identify its OTP statement by user_id, not destination_hash.
    if (
      sql.includes("UPDATE auth_otp_requests") &&
      sql.includes("WHERE user_id = ?2") &&
      sql.includes("EXISTS (") &&
      sql.includes("user_registration_reviews")
    ) {
      return { meta: { changes: 0 } };
    }

    if (
      sql.includes("UPDATE registration_recovery_otp_requests") ||
      sql.includes("UPDATE registration_recovery_grants") ||
      sql.includes("UPDATE user_auth_identities") ||
      sql.includes("UPDATE registration_draft_email_claims") ||
      sql.includes("UPDATE user_registration_reviews")
    ) {
      return { meta: { changes: 0 } };
    }

    // Invalidate the previous active OTP when a replacement is eligible.
    if (
      sql.includes("UPDATE auth_otp_requests") &&
      sql.includes("destination_hash")
    ) {
      const [
        time,
        hash,
        windowStart,
        maxRequests,
        cooldownStart,
        requestedIdentity,
        requestedUser,
        identityHash,
        identityCheckTime
      ] = a;

      if (!canCreateRequest(
        db,
        hash,
        windowStart,
        maxRequests,
        cooldownStart,
        requestedIdentity,
        requestedUser,
        identityHash,
        identityCheckTime
      )) {
        return { meta: { changes: 0 } };
      }

      let changes = 0;

      for (const row of db.requests) {
        if (
          row.destination_type === "EMAIL" &&
          row.destination_hash === hash &&
          row.otp_purpose === "REGISTER" &&
          row.consumed_at === null &&
          row.invalidated_at === null
        ) {
          row.invalidated_at = time;
          changes++;
        }
      }

      return { meta: { changes } };
    }

    if (sql.includes("INSERT INTO auth_otp_requests")) {
      const [
        requestId,
        requestedUser,
        requestedIdentity,
        destinationHash,
        encryptedDestination,
        otpHash,
        expiresAt,
        maxAttempts,
        sentAt,
        windowStart,
        maxRequests,
        cooldownStart,
        identityHash,
        identityCheckTime
      ] = a;

      if (!canCreateRequest(
        db,
        destinationHash,
        windowStart,
        maxRequests,
        cooldownStart,
        requestedIdentity,
        requestedUser,
        identityHash,
        identityCheckTime
      )) {
        return { meta: { changes: 0 } };
      }

      db.requests.push({
        otp_request_id: requestId,
        user_id: requestedUser,
        identity_id: requestedIdentity,
        otp_purpose: "REGISTER",
        destination_type: "EMAIL",
        destination_hash: destinationHash,
        destination_encrypted: encryptedDestination,
        otp_hash: otpHash,
        expires_at: expiresAt,
        attempt_count: 0,
        max_attempts: maxAttempts,
        last_sent_at: sentAt,
        created_at: sentAt,
        consumed_at: null,
        invalidated_at: null
      });

      return { meta: { changes: 1 } };
    }

    // Delivery failure invalidates the newly inserted OTP.
    if (
      sql.includes("UPDATE auth_otp_requests") &&
      sql.includes("otp_request_id")
    ) {
      const [time, requestId] = a;

      const row = db.requests.find(
        item => item.otp_request_id === requestId
      );

      if (
        row &&
        row.consumed_at === null &&
        row.invalidated_at === null
      ) {
        row.invalidated_at = time;
        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    }

    // Method B password revocation is covered by lifecycle tests.
    // This OTP fixture contains only Method A registration data.
    if (sql.includes("UPDATE user_credentials")) {
      return { meta: { changes: 0 } };
    }
    
    throw new Error("Unexpected SQL: " + sql);
  }
}

function canCreateRequest(
  db,
  hash,
  windowStart,
  maxRequests,
  cooldownStart,
  requestedIdentity,
  requestedUser,
  identityHash,
  identityCheckTime
) {
  const recentRequests = db.requests.filter(row =>
    row.destination_type === "EMAIL" &&
    row.destination_hash === hash &&
    row.otp_purpose === "REGISTER" &&
    row.created_at >= windowStart
  );

  const inCooldown = db.requests.some(row =>
    row.destination_type === "EMAIL" &&
    row.destination_hash === hash &&
    row.otp_purpose === "REGISTER" &&
    row.last_sent_at > cooldownStart
  );

  const i = db.identity;
  const u = db.user;
  const r = db.review;
  const c = db.claim;

  return recentRequests.length < maxRequests &&
    !inCooldown &&
    i?.identity_id === requestedIdentity &&
    i.user_id === requestedUser &&
    i.identity_type === "EMAIL" &&
    i.identity_scope === "GLOBAL" &&
    i.identity_hash === identityHash &&
    i.verification_status === "PENDING" &&
    i.expires_at > identityCheckTime &&
    u?.user_id === requestedUser &&
    u.account_status === "DISABLED" &&
    u.email === null &&
    r?.registration_status === "AWAITING_EMAIL_VERIFICATION" &&
    r.draft_expired_at == null &&
    r.draft_expires_at > identityCheckTime &&
    c?.user_id === requestedUser &&
    c.identity_id === requestedIdentity &&
    c.claim_status === "ACTIVE" &&
    c.expires_at > identityCheckTime;
}

class MockD1 {
  constructor() {
    this.identity = null;

    this.user = {
      user_id: userId,
      account_status: "DISABLED",
      email: null
    };

    this.review = {
      user_id: userId,
      registration_status: "AWAITING_EMAIL_VERIFICATION",
      draft_expires_at: new Date(
        Date.now() + 30 * 86400000
      ).toISOString(),
      draft_expired_at: null
    };

    this.claim = null;
    this.requests = [];
  }

  prepare(sql) {
    return new Statement(this, sql);
  }

  async batch(statements) {

    if (statements.length === 10) {
      return statements.map(() => ({
        meta: { changes: 0 }
      }));
    }
    
    const snapshot = structuredClone({
      identity: this.identity,
      user: this.user,
      review: this.review,
      claim: this.claim,
      requests: this.requests
    });

    try {
      const results = [];

      for (const statement of statements) {
        results.push(await statement.run());
      }

      return results;
    } catch (error) {
      Object.assign(this, snapshot);
      throw error;
    }
  }
}

async function createDb() {
  const db = new MockD1();

  const identityHash = await hashValue(
    env.HMAC_SECRET,
    "EMAIL:GLOBAL:user@example.com"
  );

  db.identity = {
    identity_id: identityId,
    user_id: userId,
    identity_type: "EMAIL",
    identity_scope: "GLOBAL",
    identity_hash: identityHash,
    verification_status: "PENDING",
    expires_at: new Date(
      Date.now() + 15 * 60000
    ).toISOString()
  };

  db.claim = {
    claim_id: "claim-1",
    user_id: userId,
    identity_id: identityId,
    email_hash: identityHash,
    claim_status: "ACTIVE",
    expires_at: db.review.draft_expires_at,
    released_at: null
  };

  return db;
}

function request(db, overrides = {}, testEnv = env) {
  return requestRegistrationOtp({
    db,
    env: testEnv,
    userId,
    identityId,
    destinationType: "EMAIL",
    destination,
    ...overrides
  });
}

test("OTP request rejects missing security secrets", async () => {
  const db = await createDb();

  await assert.rejects(
    request(db, {}, {
      ...env,
      HMAC_SECRET: ""
    }),
    /secrets are not configured/i
  );

  assert.equal(db.requests.length, 0);
});

test("OTP request rejects missing encryption secret", async () => {
  const db = await createDb();

  await assert.rejects(
    request(db, {}, {
      ...env,
      ENCRYPTION_KEY: ""
    }),
    /encryption secret is not configured/i
  );

  assert.equal(db.requests.length, 0);
});

test("OTP request rejects missing delivery provider", async () => {
  const db = await createDb();

  await assert.rejects(
    request(db),
    error => error.status === 503
  );

  assert.equal(db.requests.length, 0);
});

test("OTP request rejects an identity not owned by the user", async () => {
  const db = await createDb();
  db.identity.user_id = "another-user";

  await assert.rejects(
    request(db, {}, {
      ...env,
      OTP_DELIVERY: { async send() {} }
    }),
    error => error.status === 409
  );

  assert.equal(db.requests.length, 0);
});

test("OTP request rejects expired email reservation", async () => {
  const db = await createDb();
  db.identity.expires_at = "2000-01-01T00:00:00.000Z";

  await assert.rejects(
    request(db, {}, {
      ...env,
      OTP_DELIVERY: { async send() {} }
    }),
    error => error.status === 409
  );

  assert.equal(db.requests.length, 0);
});

test("OTP request rejects an inactive email claim", async () => {
  const db = await createDb();
  db.claim.claim_status = "EXPIRED";

  await assert.rejects(
    request(db, {}, {
      ...env,
      OTP_DELIVERY: { async send() {} }
    }),
    error => error.status === 409
  );

  assert.equal(db.requests.length, 0);
});

test("OTP request rejects an expired email claim", async () => {
  const db = await createDb();
  db.claim.expires_at = "2000-01-01T00:00:00.000Z";

  await assert.rejects(
    request(db, {}, {
      ...env,
      OTP_DELIVERY: { async send() {} }
    }),
    error => error.status === 409
  );

  assert.equal(db.requests.length, 0);
});

test("OTP request rejects an expired registration draft", async () => {
  const db = await createDb();
  db.review.draft_expires_at = "2000-01-01T00:00:00.000Z";

  await assert.rejects(
    request(db, {}, {
      ...env,
      OTP_DELIVERY: { async send() {} }
    }),
    error => error.status === 409
  );

  assert.equal(db.requests.length, 0);
});

test("OTP request stores and sends a six-digit email OTP", async () => {
  const db = await createDb();
  let delivered = null;

  const result = await request(db, {}, {
    ...env,
    OTP_DELIVERY: {
      async send(payload) {
        delivered = payload;
      }
    }
  });

  assert.equal(result.destinationType, "EMAIL");
  assert.equal(result.resendAfterSeconds, 60);
  assert.equal(result.expiresInMinutes, 5);
  assert.equal(result.maxAttempts, 5);

  assert.ok(result.requestId);
  assert.ok(result.expiresAt);
  assert.equal(db.requests.length, 1);

  const stored = db.requests[0];

  assert.equal(stored.user_id, userId);
  assert.equal(stored.identity_id, identityId);
  assert.equal(stored.otp_purpose, "REGISTER");
  assert.equal(stored.destination_type, "EMAIL");
  assert.equal(stored.attempt_count, 0);
  assert.equal(stored.max_attempts, 5);

  assert.equal(delivered.destinationType, "EMAIL");
  assert.equal(delivered.destination, destination);
  assert.equal(delivered.purpose, "REGISTER");
  assert.match(delivered.otp, /^\d{6}$/);
  assert.equal(delivered.expiresInMinutes, 5);

  assert.notEqual(stored.otp_hash, delivered.otp);
  assert.notEqual(stored.destination_encrypted, destination);
});

test("OTP request enforces the 60-second resend cooldown", async () => {
  const db = await createDb();

  const testEnv = {
    ...env,
    OTP_DELIVERY: { async send() {} }
  };

  await request(db, {}, testEnv);

  await assert.rejects(
    request(db, {}, testEnv),
    error => error.status === 429
  );

  assert.equal(db.requests.length, 1);
  assert.equal(db.requests[0].invalidated_at, null);
});

test("resending after cooldown invalidates the previous active OTP", async () => {
  const db = await createDb();

  const testEnv = {
    ...env,
    OTP_DELIVERY: { async send() {} }
  };

  await request(db, {}, testEnv);

  const oldRequest = db.requests[0];
  const oldTime = new Date(Date.now() - 61000).toISOString();

  oldRequest.created_at = oldTime;
  oldRequest.last_sent_at = oldTime;

  const result = await request(db, {}, testEnv);

  assert.equal(db.requests.length, 2);
  assert.ok(oldRequest.invalidated_at);
  assert.equal(db.requests[1].otp_request_id, result.requestId);
  assert.equal(db.requests[1].invalidated_at, null);
});

test("OTP request enforces the five-request rate limit", async () => {
  const db = await createDb();

  const destinationHash = await hashValue(
    env.HMAC_SECRET,
    "EMAIL:user@example.com"
  );

  const now = Date.now();

  for (let index = 0; index < 5; index++) {
    const time = new Date(
      now - (index + 2) * 60000
    ).toISOString();

    db.requests.push({
      otp_request_id: `old-${index}`,
      destination_type: "EMAIL",
      destination_hash: destinationHash,
      otp_purpose: "REGISTER",
      created_at: time,
      last_sent_at: time,
      consumed_at: null,
      invalidated_at: time
    });
  }

  await assert.rejects(
    request(db, {}, {
      ...env,
      OTP_DELIVERY: { async send() {} }
    }),
    error => error.status === 429
  );

  assert.equal(db.requests.length, 5);
});

test("failed delivery invalidates the newly created OTP", async () => {
  const db = await createDb();

  await assert.rejects(
    request(db, {}, {
      ...env,
      OTP_DELIVERY: {
        async send() {
          throw new Error("Provider unavailable");
        }
      }
    }),
    error => error.status === 503 &&
      /could not be delivered/i.test(error.message)
  );

  assert.equal(db.requests.length, 1);
  assert.ok(db.requests[0].invalidated_at);
  assert.equal(db.requests[0].consumed_at, null);
});

test("OTP request does not create a second request after delivery failure", async () => {
  const db = await createDb();

  const testEnv = {
    ...env,
    OTP_DELIVERY: {
      async send() {
        throw new Error("Provider unavailable");
      }
    }
  };

  await assert.rejects(
    request(db, {}, testEnv),
    error => error.status === 503
  );

  assert.equal(db.requests.length, 1);
  assert.ok(db.requests[0].invalidated_at);
});
