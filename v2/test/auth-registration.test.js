
import test from "node:test";
import assert from "node:assert/strict";

import {
  createRegistrationDraft
} from "../src/auth/registrations.js";

import {
  hashValue,
  decryptValue
} from "../src/auth/crypto.js";

const env = {
  HMAC_SECRET: "test-only-hmac-secret-with-sufficient-entropy",
  ENCRYPTION_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY"
};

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
    const sql = this.sql;
    const db = this.db;

    if (sql.includes("FROM registration_lifecycle_settings")) {
      const setting = db.retentionDays;
      return setting == null
        ? null
        : { setting_value: String(setting) };
    }

    if (
      sql.includes("FROM registration_start_idempotency")
    ) {
      return null;
    }

    if (
      sql.includes("FROM users u") &&
      sql.includes("user_registration_identity_details n")
    ) {
      return null;
    }

    if (
      sql.includes("FROM users") &&
      sql.includes("LOWER(TRIM(email))")
    ) {
      const [email] = this.args;
      const normalized = String(email).trim().toLowerCase();

      const owner = db.users.find(user =>
        user.email &&
        user.email.trim().toLowerCase() === normalized
      );

      return owner ? { user_id: owner.user_id } : null;
    }

    throw new Error("Unexpected SELECT: " + sql);
  }

  async run() {
    const db = this.db;
    const sql = this.sql;
    const a = this.args;

    if (sql.includes("INSERT INTO users")) {
      const [userId, fullName] = a;

      if (db.users.some(user => user.user_id === userId)) {
        throw new Error("UNIQUE constraint failed: users.user_id");
      }

      db.users.push({
        user_id: userId,
        full_name: fullName,
        email: null,
        account_status: "DISABLED"
      });

      return { meta: { changes: 1 } };
    }

    if (sql.includes("INSERT INTO user_registration_reviews")) {
      const [userId, expiresAt, startedAt] = a;

      db.reviews.push({
        user_id: userId,
        registration_status: "AWAITING_EMAIL_VERIFICATION",
        draft_expires_at: expiresAt,
        retention_started_at: startedAt,
        draft_expired_at: null
      });

      return { meta: { changes: 1 } };
    }

    if (
      sql.includes(
        "INSERT INTO user_registration_identity_details"
      )
    ) {
      const national = sql.includes("'NATIONAL_ID'");

      if (national) {
        const [
          detailId,
          userId,
          countryCode,
          identityScope,
          identityHash,
          encryptedValue
        ] = a;

        const duplicate = db.details.some(item =>
          item.identity_type === "NATIONAL_ID" &&
          item.identity_scope === identityScope &&
          item.identity_hash === identityHash &&
          ["UNVERIFIED", "VERIFIED"].includes(item.identity_status)
        );

        if (duplicate) {
          throw new Error(
            "UNIQUE constraint failed: user_registration_identity_details"
          );
        }

        db.details.push({
          detail_id: detailId,
          user_id: userId,
          identity_type: "NATIONAL_ID",
          country_code: countryCode,
          identity_scope: identityScope,
          identity_hash: identityHash,
          hash_key_version: 1,
          encrypted_value: encryptedValue,
          identity_status: "UNVERIFIED"
        });

        return { meta: { changes: 1 } };
      }

      const [
        detailId,
        userId,
        identityHash,
        encryptedValue
      ] = a;

      const duplicate = db.details.some(item =>
        item.identity_type === "WHATSAPP" &&
        item.identity_scope === "GLOBAL" &&
        item.identity_hash === identityHash &&
        ["UNVERIFIED", "VERIFIED"].includes(item.identity_status)
      );

      if (duplicate) {
        throw new Error(
          "UNIQUE constraint failed: user_registration_identity_details"
        );
      }

      db.details.push({
        detail_id: detailId,
        user_id: userId,
        identity_type: "WHATSAPP",
        country_code: null,
        identity_scope: "GLOBAL",
        identity_hash: identityHash,
        hash_key_version: 1,
        encrypted_value: encryptedValue,
        identity_status: "UNVERIFIED"
      });

      return { meta: { changes: 1 } };
    }

    if (sql.includes("INSERT INTO user_auth_identities")) {
      const [
        identityId,
        userId,
        identityHash,
        encryptedValue,
        expiresAt,
        createdAt
      ] = a;

      const duplicate = db.identities.some(item =>
        item.identity_type === "EMAIL" &&
        item.identity_scope === "GLOBAL" &&
        item.identity_hash === identityHash &&
        ["PENDING", "VERIFIED"].includes(item.verification_status)
      );

      if (duplicate) {
        throw new Error(
          "UNIQUE constraint failed: user_auth_identities"
        );
      }

      db.identities.push({
        identity_id: identityId,
        user_id: userId,
        identity_type: "EMAIL",
        country_code: null,
        identity_scope: "GLOBAL",
        identity_hash: identityHash,
        hash_key_version: 1,
        encrypted_value: encryptedValue,
        verification_status: "PENDING",
        expires_at: expiresAt,
        verified_at: null,
        created_at: createdAt,
        updated_at: createdAt
      });

      return { meta: { changes: 1 } };
    }

    if (
      sql.includes("INSERT INTO registration_draft_email_claims")
    ) {
      const [
        claimId,
        userId,
        identityId,
        emailHash,
        hashKeyVersion,
        claimStatus,
        retentionStartedAt,
        expiresAt
      ] = a;

      const identity = db.identities.find(item =>
        item.identity_id === identityId &&
        item.user_id === userId &&
        item.identity_type === "EMAIL" &&
        item.identity_scope === "GLOBAL" &&
        item.identity_hash === emailHash &&
        item.verified_at === null
      );

      if (!identity) {
        return { meta: { changes: 0 } };
      }

      const duplicate = db.claims.some(item =>
        item.email_hash === emailHash &&
        item.claim_status === "ACTIVE"
      );

      if (duplicate) {
        throw new Error(
          "UNIQUE constraint failed: registration_draft_email_claims"
        );
      }

      db.claims.push({
        claim_id: claimId,
        user_id: userId,
        identity_id: identityId,
        email_hash: emailHash,
        hash_key_version: hashKeyVersion,
        claim_status: claimStatus,
        retention_started_at: retentionStartedAt,
        expires_at: expiresAt,
        released_at: null
      });

      return { meta: { changes: 1 } };
    }

    if (sql.includes("INSERT INTO registration_start_idempotency")) {
      const [
        idempotencyId,
        keyHash,
        fingerprintHash,
        userId,
        createdAt,
        expiresAt
      ] = a;

      db.idempotency.push({
        idempotency_id: idempotencyId,
        idempotency_key_hash: keyHash,
        request_fingerprint_hash: fingerprintHash,
        user_id: userId,
        created_at: createdAt,
        expires_at: expiresAt
      });

      return { meta: { changes: 1 } };
    }

    throw new Error("Unexpected SQL: " + sql);
  }
}

class MockD1 {
  constructor({ retentionDays = null } = {}) {
    this.retentionDays = retentionDays;
    this.users = [];
    this.reviews = [];
    this.details = [];
    this.identities = [];
    this.claims = [];
    this.idempotency = [];
  }

  prepare(sql) {
    return new Statement(this, sql);
  }

  async batch(statements) {
    const snapshot = structuredClone({
      users: this.users,
      reviews: this.reviews,
      details: this.details,
      identities: this.identities,
      claims: this.claims,
      idempotency: this.idempotency
    });

    try {
      const results = [];

      for (const statement of statements) {
        results.push(await statement.run());
      }

      return results;
    } catch (error) {
      this.users = snapshot.users;
      this.reviews = snapshot.reviews;
      this.details = snapshot.details;
      this.identities = snapshot.identities;
      this.claims = snapshot.claims;
      this.idempotency = snapshot.idempotency;
      throw error;
    }
  }
}

function validInput(overrides = {}) {
  return {
    fullName: "  Test User  ",
    countryCode: "my",
    nationalId: "900101-10-1234",
    email: "TEST@EXAMPLE.COM",
    whatsapp: "+60 12-345 6789",
    ...overrides
  };
}

async function create(db, overrides = {}) {
  return createRegistrationDraft({
    db,
    env,
    ...validInput(overrides)
  });
}

test("creates a disabled registration draft", async () => {
  const db = new MockD1();

  const result = await create(db);

  assert.ok(result.userId);
  assert.equal(result.accountStatus, "DISABLED");
  assert.equal(
    result.registrationStatus,
    "AWAITING_EMAIL_VERIFICATION"
  );
  assert.equal(result.reservationMinutes, 15);
  assert.equal(result.nextStep, "REQUEST_EMAIL_OTP");

  assert.equal(db.users.length, 1);
  assert.equal(db.reviews.length, 1);
  assert.equal(db.details.length, 2);
  assert.equal(db.identities.length, 1);
  assert.equal(db.claims.length, 1);

  assert.equal(
    db.reviews[0].registration_status,
    "AWAITING_EMAIL_VERIFICATION"
  );

  assert.equal(
    db.identities[0].verification_status,
    "PENDING"
  );

  assert.equal(db.claims[0].claim_status, "ACTIVE");
});

test("email identity reservation lasts 15 minutes", async () => {
  const db = new MockD1();

  await create(db);

  const identity = db.identities[0];
  const created = new Date(identity.created_at).getTime();
  const expires = new Date(identity.expires_at).getTime();

  assert.equal(expires - created, 15 * 60 * 1000);
});

test("registration draft retention defaults to 30 days", async () => {
  const db = new MockD1();

  await create(db);

  const review = db.reviews[0];
  const started = new Date(review.retention_started_at).getTime();
  const expires = new Date(review.draft_expires_at).getTime();

  assert.equal(expires - started, 30 * 24 * 60 * 60 * 1000);

  assert.equal(
    db.claims[0].expires_at,
    review.draft_expires_at
  );

  assert.notEqual(
    db.identities[0].expires_at,
    review.draft_expires_at
  );
});

test("configured draft retention is applied", async () => {
  const db = new MockD1({ retentionDays: 45 });

  await create(db);

  const review = db.reviews[0];
  const started = new Date(review.retention_started_at).getTime();
  const expires = new Date(review.draft_expires_at).getTime();

  assert.equal(expires - started, 45 * 24 * 60 * 60 * 1000);
  assert.equal(db.claims[0].expires_at, review.draft_expires_at);
});

test("normalizes full name, country code and email", async () => {
  const db = new MockD1();

  await create(db);

  assert.equal(db.users[0].full_name, "TEST USER");
  assert.equal(db.details.find(
    item => item.identity_type === "NATIONAL_ID"
  ).country_code, "MY");

  const expectedEmailHash = await hashValue(
    env.HMAC_SECRET,
    "EMAIL:GLOBAL:test@example.com"
  );

  assert.equal(db.identities[0].identity_hash, expectedEmailHash);
  assert.equal(db.claims[0].email_hash, expectedEmailHash);
});

test("durable identity values are encrypted and hashed", async () => {
  const db = new MockD1();

  await create(db);

  const national = db.details.find(
    item => item.identity_type === "NATIONAL_ID"
  );

  const whatsapp = db.details.find(
    item => item.identity_type === "WHATSAPP"
  );

  assert.ok(national.identity_hash);
  assert.ok(whatsapp.identity_hash);

  assert.notEqual(national.encrypted_value, "900101-10-1234");
  assert.notEqual(whatsapp.encrypted_value, "+60123456789");

  assert.equal(
    await decryptValue(env.ENCRYPTION_KEY, national.encrypted_value),
    "900101-10-1234"
  );

  assert.equal(
    await decryptValue(env.ENCRYPTION_KEY, whatsapp.encrypted_value),
    "+60123456789"
  );
});

test("email already associated with another account is rejected", async () => {
  const db = new MockD1();

  db.users.push({
    user_id: "existing-account",
    full_name: "EXISTING ACCOUNT",
    email: "claimed@example.com",
    account_status: "ACTIVE"
  });

  await assert.rejects(
    create(db, { email: "CLAIMED@example.com" }),
    error => error.status === 409
  );

  assert.equal(db.users.length, 1);
  assert.equal(db.reviews.length, 0);
  assert.equal(db.details.length, 0);
  assert.equal(db.identities.length, 0);
  assert.equal(db.claims.length, 0);
});

test("invalid retention setting is rejected", async () => {
  const db = new MockD1({ retentionDays: 500 });

  await assert.rejects(
    create(db),
    /retention setting is invalid/i
  );

  assert.equal(db.users.length, 0);
  assert.equal(db.reviews.length, 0);
  assert.equal(db.identities.length, 0);
});

test("invalid registration input is rejected before database writes", async () => {
  const db = new MockD1();

  await assert.rejects(
    create(db, { countryCode: "MYS" }),
    error => error.status === 400
  );

  assert.equal(db.users.length, 0);
  assert.equal(db.reviews.length, 0);
  assert.equal(db.details.length, 0);
  assert.equal(db.identities.length, 0);
  assert.equal(db.claims.length, 0);
});

test("new registration records are created in one atomic batch", async () => {
  const db = new MockD1();

  const originalBatch = db.batch.bind(db);

  db.batch = async statements => {
    assert.equal(statements.length, 6);
    return originalBatch(statements);
  };

  await create(db);

  assert.equal(db.users.length, 1);
  assert.equal(db.reviews.length, 1);
  assert.equal(db.details.length, 2);
  assert.equal(db.identities.length, 1);
  assert.equal(db.claims.length, 1);
});

test("failed registration batch rolls back all inserted records", async () => {
  const db = new MockD1();

  db.batch = async statements => {
    const snapshot = structuredClone({
      users: db.users,
      reviews: db.reviews,
      details: db.details,
      identities: db.identities,
      claims: db.claims
    });

    try {
      await statements[0].run();
      await statements[1].run();
      throw new Error("Simulated database failure.");
    } catch (error) {
      db.users = snapshot.users;
      db.reviews = snapshot.reviews;
      db.details = snapshot.details;
      db.identities = snapshot.identities;
      db.claims = snapshot.claims;
      throw error;
    }
  };

  await assert.rejects(
    create(db),
    /simulated database failure/i
  );

  assert.equal(db.users.length, 0);
  assert.equal(db.reviews.length, 0);
  assert.equal(db.details.length, 0);
  assert.equal(db.identities.length, 0);
  assert.equal(db.claims.length, 0);
});
