
import test from "node:test";
import assert from "node:assert/strict";

import { verifyRegistrationOtp } from "../src/auth/otp.js";
import { hashOtp, hashValue } from "../src/auth/crypto.js";

const env = {
  HMAC_SECRET: "test-only-hmac-secret-with-sufficient-entropy",
  OTP_HASH_SECRET: "test-only-otp-secret-with-sufficient-entropy"
};

const userId = "user-1";
const identityId = "identity-1";
const destination = "user@example.com";
const otp = "123456";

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

    if (sql.includes("RETURNING attempt_count")) {
      const [now, requestId] = this.args;
      const row = db.request;

      if (
        !row ||
        row.otp_request_id !== requestId ||
        row.consumed_at !== null ||
        row.invalidated_at !== null ||
        row.expires_at <= now ||
        row.attempt_count >= row.max_attempts
      ) {
        return null;
      }

      row.attempt_count++;

      if (row.attempt_count >= row.max_attempts) {
        row.invalidated_at = now;
      }

      return {
        attempt_count: row.attempt_count,
        max_attempts: row.max_attempts
      };
    }

    if (sql.includes("FROM auth_otp_requests")) {
      const [requestedUser, requestedIdentity, hash] = this.args;
      const row = db.request;

      if (
        row &&
        row.user_id === requestedUser &&
        row.identity_id === requestedIdentity &&
        row.destination_type === "EMAIL" &&
        row.destination_hash === hash &&
        row.otp_purpose === "REGISTER" &&
        row.consumed_at === null &&
        row.invalidated_at === null
      ) {
        return { ...row };
      }

      return null;
    }

    if (sql.includes("FROM user_auth_identities i")) {
      const [requestedIdentity, requestedUser, hash, now] = this.args;
      const i = db.identity;
      const u = db.user;
      const r = db.registrationReview;

      return i?.identity_id === requestedIdentity &&
        i.user_id === requestedUser &&
        i.identity_hash === hash &&
        i.identity_type === "EMAIL" &&
        i.identity_scope === "GLOBAL" &&
        i.verification_status === "PENDING" &&
        i.expires_at > now &&
        u?.user_id === requestedUser &&
        u.account_status === "DISABLED" &&
        u.email === null &&
        r?.registration_status === "AWAITING_EMAIL_VERIFICATION" &&
        r.draft_expired_at == null &&
        (!r.draft_expires_at || r.draft_expires_at > now)
        ? { identity_id: requestedIdentity }
        : null;
    }

    if (sql.includes("FROM registration_draft_email_claims")) {
      const [requestedUser, requestedIdentity] = this.args;

      return db.claim &&
        db.claim.user_id === requestedUser &&
        db.claim.identity_id === requestedIdentity
        ? { ...db.claim }
        : null;
    }

    if (
      sql.includes("FROM users") &&
      sql.includes("lower(trim(email))")
    ) {
      const [email, excludedUser] = this.args;
      const owner = db.existingEmailOwner;

      return owner &&
        owner.user_id !== excludedUser &&
        owner.email.trim().toLowerCase() === email.toLowerCase()
        ? { user_id: owner.user_id }
        : null;
    }

    throw new Error("Unexpected SELECT: " + sql);
  }

  async run() {
    const db = this.db;
    const sql = this.sql;
    const a = this.args;

    if (
      sql.includes("UPDATE auth_otp_requests") &&
      sql.includes("SET invalidated_at")
    ) {
      const [now, requestId] = a;
      const r = db.request;

      if (
        r?.otp_request_id === requestId &&
        r.consumed_at === null &&
        r.invalidated_at === null
      ) {
        r.invalidated_at = now;
        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    }

    if (sql.includes("UPDATE user_auth_identities")) {
      const [
        now,
        requestedIdentity,
        requestedUser,
        hash,
        requestId,
        destinationHash
      ] = a;

      const i = db.identity;
      const r = db.request;

      if (
        i?.identity_id === requestedIdentity &&
        i.user_id === requestedUser &&
        i.identity_hash === hash &&
        i.verification_status === "PENDING" &&
        i.expires_at > now &&
        r?.otp_request_id === requestId &&
        r.consumed_at === null &&
        r.invalidated_at === null &&
        r.destination_hash === destinationHash &&
        r.expires_at > now &&
        r.attempt_count < r.max_attempts
      ) {
        i.verification_status = "VERIFIED";
        i.verified_at = now;
        i.expires_at = null;
        i.updated_at = now;

        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    }

    if (sql.includes("UPDATE users")) {
      const [
        email,
        now,
        requestedUser,
        requestedIdentity,
        hash,
        requestId,
        destinationHash
      ] = a;

      const u = db.user;
      const i = db.identity;
      const r = db.request;

      if (
        u?.user_id === requestedUser &&
        u.account_status === "DISABLED" &&
        u.email === null &&
        i?.identity_id === requestedIdentity &&
        i.verification_status === "VERIFIED" &&
        i.identity_hash === hash &&
        r?.otp_request_id === requestId &&
        r.destination_hash === destinationHash &&
        r.consumed_at === null &&
        r.invalidated_at === null
      ) {
        u.email = email;
        u.updated_at = now;

        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    }

    if (sql.includes("UPDATE user_registration_reviews")) {
      const [
        now,
        requestedUser,
        email,
        requestedIdentity,
        hash,
        requestId,
        destinationHash
      ] = a;

      const r = db.registrationReview;
      const u = db.user;
      const i = db.identity;
      const request = db.request;

      if (
        r?.user_id === requestedUser &&
        r.registration_status === "AWAITING_EMAIL_VERIFICATION" &&
        r.draft_expired_at == null &&
        (!r.draft_expires_at || r.draft_expires_at > now) &&
        u?.email === email &&
        u.account_status === "DISABLED" &&
        i?.identity_id === requestedIdentity &&
        i.identity_hash === hash &&
        i.verification_status === "VERIFIED" &&
        request?.otp_request_id === requestId &&
        request.destination_hash === destinationHash &&
        request.consumed_at === null &&
        request.invalidated_at === null
      ) {
        r.registration_status = "PENDING_REVIEW";
        r.updated_at = now;

        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    }

    if (sql.includes("UPDATE registration_draft_email_claims")) {
      const [
        now,
        requestedUser,
        requestedIdentity,
        hash,
        email
      ] = a;

      const c = db.claim;
      const i = db.identity;
      const u = db.user;
      const r = db.registrationReview;

      if (
        c &&
        c.user_id === requestedUser &&
        c.identity_id === requestedIdentity &&
        c.email_hash === hash &&
        c.claim_status === "ACTIVE" &&
        c.expires_at > now &&
        i?.verification_status === "VERIFIED" &&
        u?.email === email &&
        r?.registration_status === "PENDING_REVIEW"
      ) {
        c.claim_status = "CONVERTED";
        c.updated_at = now;

        return { meta: { changes: 1 } };
      }

      return { meta: { changes: 0 } };
    }

    if (
      sql.includes("UPDATE auth_otp_requests") &&
      sql.includes("SET consumed_at")
    ) {
      const [
        now,
        requestId,
        requestedUser,
        requestedIdentity,
        destinationHash
      ] = a;

      const r = db.request;
      const c = db.claim;

      const claimValid = !c || (
        c.claim_status === "CONVERTED" &&
        c.released_at == null &&
        c.email_hash === a[7]
      );

      if (
        r?.otp_request_id === requestId &&
        r.user_id === requestedUser &&
        r.identity_id === requestedIdentity &&
        r.destination_hash === destinationHash &&
        r.consumed_at === null &&
        r.invalidated_at === null &&
        r.expires_at > now &&
        r.attempt_count < r.max_attempts &&
        claimValid &&
        db.identity.verification_status === "VERIFIED" &&
        db.user.email !== null &&
        db.registrationReview.registration_status === "PENDING_REVIEW"
      ) {
        r.consumed_at = now;
        return { meta: { changes: 1 } };
      }

      throw new Error(
        "Registration OTP completion state is incomplete."
      );
    }

    throw new Error("Unexpected SQL: " + sql);
  }
}

class MockD1 {
  constructor() {
    this.request = null;
    this.identity = null;
    this.user = null;
    this.registrationReview = null;
    this.claim = null;
    this.existingEmailOwner = null;
  }

  prepare(sql) {
    return new Statement(this, sql);
  }

  async batch(statements) {
    // Inline draft-expiry processing contains eight statements.
    // Its side effects are tested separately in registration-lifecycle.test.js.
    if (statements.length === 8) {
      return statements.map(() => ({
        meta: { changes: 0 }
      }));
    }

    const snapshot = structuredClone({
      request: this.request,
      identity: this.identity,
      user: this.user,
      registrationReview: this.registrationReview,
      claim: this.claim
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

async function createDb({ withClaim = false } = {}) {
  const db = new MockD1();
  const normalized = destination.trim().toLowerCase();

  const destinationHash = await hashValue(
    env.HMAC_SECRET,
    `EMAIL:${normalized}`
  );

  const identityHash = await hashValue(
    env.HMAC_SECRET,
    `EMAIL:GLOBAL:${normalized}`
  );

  const now = Date.now();

  db.user = {
    user_id: userId,
    account_status: "DISABLED",
    email: null
  };

  db.registrationReview = {
    user_id: userId,
    registration_status: "AWAITING_EMAIL_VERIFICATION",
    draft_expires_at: new Date(
      now + 30 * 86400000
    ).toISOString(),
    draft_expired_at: null
  };

  db.identity = {
    identity_id: identityId,
    user_id: userId,
    identity_type: "EMAIL",
    identity_scope: "GLOBAL",
    identity_hash: identityHash,
    verification_status: "PENDING",
    expires_at: new Date(
      now + 15 * 60000
    ).toISOString()
  };

  db.request = {
    otp_request_id: "otp-request-1",
    user_id: userId,
    identity_id: identityId,
    otp_purpose: "REGISTER",
    destination_type: "EMAIL",
    destination_hash: destinationHash,
    otp_hash: await hashOtp(
      env.OTP_HASH_SECRET,
      "REGISTER",
      destinationHash,
      otp
    ),
    expires_at: new Date(
      now + 5 * 60000
    ).toISOString(),
    attempt_count: 0,
    max_attempts: 5,
    consumed_at: null,
    invalidated_at: null
  };

  if (withClaim) {
    db.claim = {
      claim_id: "claim-1",
      user_id: userId,
      identity_id: identityId,
      email_hash: identityHash,
      claim_status: "ACTIVE",
      expires_at: db.registrationReview.draft_expires_at,
      released_at: null
    };
  }

  return db;
}

function verify(db, overrides = {}) {
  return verifyRegistrationOtp({
    db,
    env,
    userId,
    identityId,
    destinationType: "EMAIL",
    destination,
    otp,
    ...overrides
  });
}

test("legacy draft without email claim can verify email", async () => {
  const db = await createDb();

  const result = await verify(db);

  assert.equal(result.verified, true);
  assert.equal(result.emailClaimStatus, null);
  assert.equal(result.registrationStatus, "PENDING_REVIEW");
  assert.equal(db.request.consumed_at !== null, true);
  assert.equal(db.identity.verification_status, "VERIFIED");
  assert.equal(db.user.email, destination);
});

test("new draft converts active email claim before consuming OTP", async () => {
  const db = await createDb({ withClaim: true });

  const result = await verify(db);

  assert.equal(result.verified, true);
  assert.equal(result.emailClaimStatus, "CONVERTED");
  assert.equal(db.claim.claim_status, "CONVERTED");
  assert.ok(db.request.consumed_at);
  assert.equal(
    db.registrationReview.registration_status,
    "PENDING_REVIEW"
  );
});

test("inactive or expired email claim blocks verification", async () => {
  const db = await createDb({ withClaim: true });
  db.claim.claim_status = "EXPIRED";

  await assert.rejects(
    verify(db),
    error => error.status === 409
  );

  assert.equal(db.request.consumed_at, null);
  assert.equal(db.identity.verification_status, "PENDING");
  assert.equal(db.user.email, null);
});

test("email already owned by another account is rejected", async () => {
  const db = await createDb();

  db.existingEmailOwner = {
    user_id: "another-user",
    email: destination
  };

  await assert.rejects(
    verify(db),
    error => error.status === 409 &&
      /already registered/i.test(error.message)
  );

  assert.equal(db.request.consumed_at, null);
  assert.equal(db.identity.verification_status, "PENDING");
  assert.equal(db.user.email, null);
});

test("registration trigger failure rolls back the batch", async () => {
  const db = await createDb();
  const originalBatch = db.batch.bind(db);

  db.batch = async statements => {
    const altered = [...statements];

    altered[4] = {
      run: async () => {
        throw new Error(
          "Registration OTP completion state is incomplete."
        );
      }
    };

    return originalBatch(altered);
  };

  await assert.rejects(
    verify(db),
    error => error.status === 409
  );

  assert.equal(db.request.consumed_at, null);
  assert.equal(db.identity.verification_status, "PENDING");
  assert.equal(db.user.email, null);
  assert.equal(
    db.registrationReview.registration_status,
    "AWAITING_EMAIL_VERIFICATION"
  );
});

test("WhatsApp OTP verification is not enabled", async () => {
  const db = await createDb();

  await assert.rejects(
    verify(db, {
      destinationType: "WHATSAPP",
      destination: "+60123456789"
    }),
    error => error.status === 400 &&
      /only email otp verification/i.test(error.message)
  );
});

test("wrong OTP increments the attempt counter", async () => {
  const db = await createDb();

  await assert.rejects(
    verify(db, { otp: "999999" }),
    error => error.status === 400
  );

  assert.equal(db.request.attempt_count, 1);
  assert.equal(db.request.consumed_at, null);
  assert.equal(db.identity.verification_status, "PENDING");
});

test("fifth incorrect OTP invalidates the request", async () => {
  const db = await createDb();

  for (let attempt = 1; attempt <= 5; attempt++) {
    await assert.rejects(
      verify(db, { otp: "999999" }),
      error => error.status === (attempt === 5 ? 429 : 400)
    );
  }

  assert.equal(db.request.attempt_count, 5);
  assert.ok(db.request.invalidated_at);
});

test("expired OTP is invalidated and rejected", async () => {
  const db = await createDb();
  db.request.expires_at = "2000-01-01T00:00:00.000Z";

  await assert.rejects(
    verify(db),
    error => error.status === 400 &&
      /invalid or expired/i.test(error.message)
  );

  assert.ok(db.request.invalidated_at);
  assert.equal(db.request.consumed_at, null);
});

test("OTP with fewer than six digits is rejected", async () => {
  const db = await createDb();

  await assert.rejects(
    verify(db, { otp: "12345" }),
    error => error.status === 400
  );

  assert.equal(db.request.attempt_count, 0);
});

test("consumed OTP cannot be reused", async () => {
  const db = await createDb();

  await verify(db);

  await assert.rejects(
    verify(db),
    error => error.status === 400
  );
});

test("OTP belonging to another user cannot verify identity", async () => {
  const db = await createDb();

  await assert.rejects(
    verify(db, { userId: "another-user" }),
    error => error.status === 400
  );

  assert.equal(db.request.consumed_at, null);
  assert.equal(db.identity.verification_status, "PENDING");
});

test("expired email reservation blocks verification", async () => {
  const db = await createDb();
  db.identity.expires_at = "2000-01-01T00:00:00.000Z";

  await assert.rejects(
    verify(db),
    error => error.status === 409
  );

  assert.equal(db.request.consumed_at, null);
  assert.equal(db.identity.verification_status, "PENDING");
});

test("user with an existing email cannot verify registration OTP", async () => {
  const db = await createDb();
  db.user.email = "existing@example.com";

  await assert.rejects(
    verify(db),
    error => error.status === 409
  );

  assert.equal(db.request.consumed_at, null);
  assert.equal(db.identity.verification_status, "PENDING");
});

test("user not in DISABLED state cannot verify registration OTP", async () => {
  const db = await createDb();
  db.user.account_status = "ACTIVE";

  await assert.rejects(
    verify(db),
    error => error.status === 409
  );

  assert.equal(db.request.consumed_at, null);
  assert.equal(db.identity.verification_status, "PENDING");
});
