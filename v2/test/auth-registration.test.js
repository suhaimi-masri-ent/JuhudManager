
import test from "node:test";
import assert from "node:assert/strict";

import {
  createRegistrationDraft,
  resumeRegistrationDraft
} from "../src/auth/registrations.js";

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
    
    if (
      this.sql.includes("FROM users") &&
      this.sql.includes("lower(trim(email))")
    ) {
      const [email] = this.args;

      const owner = this.db.users.find(x =>
        x.email &&
        x.email.trim().toLowerCase() ===
          String(email).trim().toLowerCase()
      );

      return owner ? { user_id: owner.user_id } : null;
    }

    if (
      this.sql.includes("FROM users u") &&
      this.sql.includes("user_registration_identity_details n")
    ) {
      const [
        name,
        country,
        nationalHash,
        emailHash,
        whatsappHash
      ] = this.args;

      const user = this.db.users.find(x =>
        x.full_name.trim().toLowerCase() ===
          String(name).trim().toLowerCase() &&
        x.account_status === "DISABLED" &&
        x.email === null
      );

      if (!user) return null;

      const review = this.db.reviews.find(
        x => x.user_id === user.user_id
      );

      const national = this.db.details.find(x =>
        x.user_id === user.user_id &&
        x.identity_type === "NATIONAL_ID" &&
        x.identity_scope === country &&
        x.identity_hash === nationalHash &&
        x.identity_status === "UNVERIFIED"
      );

      const whatsapp = this.db.details.find(x =>
        x.user_id === user.user_id &&
        x.identity_type === "WHATSAPP" &&
        x.identity_scope === "GLOBAL" &&
        x.identity_hash === whatsappHash &&
        x.identity_status === "UNVERIFIED"
      );

      const email = this.db.identities.find(x =>
        x.user_id === user.user_id &&
        x.identity_type === "EMAIL" &&
        x.identity_scope === "GLOBAL" &&
        x.identity_hash === emailHash &&
        ["PENDING", "EXPIRED"].includes(x.verification_status)
      );

      if (
        !review ||
        review.registration_status !== "AWAITING_EMAIL_VERIFICATION" ||
        !national ||
        !whatsapp ||
        !email
      ) {
        return null;
      }

      return {
        user_id: user.user_id,
        full_name: user.full_name,
        account_status: user.account_status,
        draft_expires_at: review.draft_expires_at,
        draft_expired_at: review.draft_expired_at,
        identity_id: email.identity_id,
        email_status: email.verification_status,
        email_expires_at: email.expires_at,
        national_id_detail_id: national.detail_id,
        whatsapp_detail_id: whatsapp.detail_id
      };
    }

    if (
      this.sql.includes("FROM user_auth_identities e") &&
      this.sql.includes("RETURNING") === false
    ) {
      const [identityId, userId, emailHash, now] = this.args;

      const identity = this.db.identities.find(x =>
        x.identity_id === identityId &&
        x.user_id === userId &&
        x.identity_type === "EMAIL" &&
        x.identity_scope === "GLOBAL" &&
        x.identity_hash === emailHash &&
        ["PENDING", "EXPIRED"].includes(x.verification_status)
      );

      const user = this.db.users.find(x =>
        x.user_id === userId &&
        x.account_status === "DISABLED" &&
        x.email === null
      );

      const review = this.db.reviews.find(x =>
        x.user_id === userId &&
        x.registration_status === "AWAITING_EMAIL_VERIFICATION" &&
        x.draft_expired_at == null &&
        (
          x.draft_expires_at == null ||
          x.draft_expires_at > now
        )
      );

      return identity && user && review
        ? {
            identity_id: identity.identity_id,
            verification_status: identity.verification_status,
            expires_at: identity.expires_at,
            draft_expires_at: review.draft_expires_at,
            draft_expired_at: review.draft_expired_at
          }
        : null;
    }

    if (
      this.sql.includes("UPDATE user_auth_identities") &&
      this.sql.includes("RETURNING identity_id, expires_at")
    ) {
      const [
        expiresAt,
        now,
        identityId,
        userId,
        identityHash
      ] = this.args;

      const identity = this.db.identities.find(x =>
        x.identity_id === identityId &&
        x.user_id === userId &&
        x.identity_hash === identityHash &&
        x.verification_status === "EXPIRED"
      );

      const review = this.db.reviews.find(x =>
        x.user_id === userId &&
        x.registration_status === "AWAITING_EMAIL_VERIFICATION" &&
        x.draft_expired_at == null &&
        (
          x.draft_expires_at == null ||
          x.draft_expires_at > now
        )
      );

      if (!identity || !review) return null;

      identity.verification_status = "PENDING";
      identity.expires_at = expiresAt;
      identity.updated_at = now;

      return {
        identity_id: identity.identity_id,
        expires_at: identity.expires_at
      };
    }

    if (
      this.sql.includes("SELECT identity_id, expires_at") &&
      this.sql.includes("FROM user_auth_identities")
    ) {
      const [identityId, userId, now] = this.args;

      const identity = this.db.identities.find(x =>
        x.identity_id === identityId &&
        x.user_id === userId &&
        x.verification_status === "PENDING" &&
        x.expires_at > now
      );

      return identity
        ? {
            identity_id: identity.identity_id,
            expires_at: identity.expires_at
          }
        : null;
    }

    throw new Error("Unexpected SELECT: " + this.sql);
  }

  async run() {
    if (this.sql.includes("INSERT INTO users")) {
      const [userId, fullName] = this.args;

      if (this.db.users.some(x => x.user_id === userId)) {
        throw new Error("UNIQUE constraint failed: users.user_id");
      }

      this.db.users.push({
        user_id: userId,
        full_name: fullName,
        email: null,
        account_status: "DISABLED"
      });

      return { meta: { changes: 1 } };
    }

    if (this.sql.includes("INSERT INTO user_registration_reviews")) {
      const [userId, expiresAt, startedAt] = this.args;

      this.db.reviews.push({
        user_id: userId,
        registration_status: "AWAITING_EMAIL_VERIFICATION",
        draft_expires_at: expiresAt,
        retention_started_at: startedAt,
        draft_expired_at: null
      });

      return { meta: { changes: 1 } };
    }

    if (
      this.sql.includes(
        "INSERT INTO user_registration_identity_details"
      )
    ) {
      const national = this.sql.includes("'NATIONAL_ID'");
      const [
        detailId,
        userId,
        countryOrHash,
        scopeOrEncrypted,
        hash,
        encrypted
      ] = this.args;

      const type = national ? "NATIONAL_ID" : "WHATSAPP";
      const scope = national ? scopeOrEncrypted : "GLOBAL";
      const identityHash = national ? hash : countryOrHash;

      const duplicate = this.db.details.some(x =>
        x.identity_type === type &&
        x.identity_scope === scope &&
        x.identity_hash === identityHash &&
        ["UNVERIFIED", "VERIFIED"].includes(x.identity_status)
      );

      if (duplicate) {
        throw new Error(
          "UNIQUE constraint failed: user_registration_identity_details"
        );
      }

      this.db.details.push({
        detail_id: detailId,
        user_id: userId,
        identity_type: type,
        country_code: national ? countryOrHash : null,
        identity_scope: scope,
        identity_hash: identityHash,
        encrypted_value: national ? encrypted : scopeOrEncrypted,
        identity_status: "UNVERIFIED"
      });

      return { meta: { changes: 1 } };
    }

    if (this.sql.includes("INSERT INTO user_auth_identities")) {
      const [
        identityId,
        userId,
        type,
        country,
        scope,
        hash,
        encrypted,
        expiresAt,
        createdAt
      ] = this.args;

      const duplicate = this.db.identities.some(x =>
        x.identity_type === type &&
        x.identity_scope === scope &&
        x.identity_hash === hash &&
        ["PENDING", "VERIFIED"].includes(x.verification_status)
      );

      if (duplicate) {
        throw new Error(
          "UNIQUE constraint failed: user_auth_identities"
        );
      }

      this.db.identities.push({
        identity_id: identityId,
        user_id: userId,
        identity_type: type,
        country_code: country,
        identity_scope: scope,
        identity_hash: hash,
        encrypted_value: encrypted,
        verification_status: "PENDING",
        expires_at: expiresAt,
        verified_at: null,
        created_at: createdAt,
        updated_at: createdAt
      });

      return { meta: { changes: 1 } };
    }

    if (this.sql.includes("UPDATE auth_otp_requests")) {
      return { meta: { changes: 0 } };
    }

    if (this.sql.includes("UPDATE user_auth_identities")) {
      const [now, second, third] = this.args;

      const isSpecificIdentity =
        this.sql.includes("AND identity_id = ?2");

      const userId = isSpecificIdentity ? third : second;
      const identityId = isSpecificIdentity ? second : null;

      let changes = 0;

      for (const identity of this.db.identities) {
        if (
          identity.user_id === userId &&
          (!identityId || identity.identity_id === identityId) &&
          identity.verification_status === "PENDING" &&
          identity.expires_at <= now
        ) {
          identity.verification_status = "EXPIRED";
          identity.updated_at = now;
          changes++;
        }
      }

      return { meta: { changes } };
    }

    if (this.sql.includes("UPDATE user_registration_reviews")) {
      const [now, userId] = this.args;

      const review = this.db.reviews.find(x =>
        x.user_id === userId &&
        x.registration_status === "AWAITING_EMAIL_VERIFICATION" &&
        x.draft_expired_at == null &&
        x.draft_expires_at &&
        x.draft_expires_at <= now
      );

      if (!review) return { meta: { changes: 0 } };

      review.draft_expired_at = now;
      review.updated_at = now;

      return { meta: { changes: 1 } };
    }

    throw new Error("Unexpected SQL: " + this.sql);
  }
}

class MockD1 {
  constructor() {
    this.users = [];
    this.reviews = [];
    this.details = [];
    this.identities = [];
    this.statements = [];
  }

  prepare(sql) {
    this.statements.push(sql);
    return new Statement(this, sql);
  }

  async batch(statements) {
    const snapshot = structuredClone({
      users: this.users,
      reviews: this.reviews,
      details: this.details,
      identities: this.identities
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

test("creates a disabled draft with a 30-day email reservation", async () => {
  const db = new MockD1();

  const result = await createRegistrationDraft({
    db,
    env,
    ...validInput()
  });

  assert.ok(result.userId);
  assert.equal(result.accountStatus, "DISABLED");
  assert.equal(
    result.registrationStatus,
    "AWAITING_EMAIL_VERIFICATION"
  );
  assert.equal(result.reservationMinutes, 43200);
  assert.equal(result.nextStep, "REQUEST_EMAIL_OTP");

  assert.equal(db.users.length, 1);
  assert.equal(db.reviews.length, 1);
  assert.equal(db.details.length, 2);
  assert.equal(db.identities.length, 1);

  const review = db.reviews[0];
  const start = new Date(review.retention_started_at).getTime();
  const expiry = new Date(review.draft_expires_at).getTime();

  assert.equal(
    expiry - start,
    30 * 24 * 60 * 60 * 1000
  );

  assert.equal(
    db.identities[0].expires_at,
    review.draft_expires_at
  );
});

test("normalizes and encrypts durable identities", async () => {
  const db = new MockD1();

  await createRegistrationDraft({
    db,
    env,
    ...validInput()
  });

  const national = db.details.find(
    x => x.identity_type === "NATIONAL_ID"
  );
  const whatsapp = db.details.find(
    x => x.identity_type === "WHATSAPP"
  );

  assert.equal(national.country_code, "MY");
  assert.equal(national.identity_scope, "MY");
  assert.equal(whatsapp.identity_scope, "GLOBAL");

  assert.notEqual(
    db.identities[0].encrypted_value,
    "test@example.com"
  );

  assert.notEqual(
    whatsapp.encrypted_value,
    "+60123456789"
  );
});

test("an exact retry returns the same user and email identity", async () => {
  const db = new MockD1();

  const first = await createRegistrationDraft({
    db,
    env,
    ...validInput()
  });

  const second = await createRegistrationDraft({
    db,
    env,
    ...validInput()
  });

  assert.equal(second.userId, first.userId);
  assert.equal(
    second.identities.email.identityId,
    first.identities.email.identityId
  );

  assert.equal(db.users.length, 1);
  assert.equal(db.reviews.length, 1);
  assert.equal(db.details.length, 2);
  assert.equal(db.identities.length, 1);
});

test("conflicting durable identity does not create or delete records", async () => {
  const db = new MockD1();

  await createRegistrationDraft({
    db,
    env,
    ...validInput()
  });

  const before = {
    users: db.users.length,
    reviews: db.reviews.length,
    details: db.details.length,
    identities: db.identities.length
  };

  await assert.rejects(
    createRegistrationDraft({
      db,
      env,
      ...validInput({
        fullName: "Second User",
        nationalId: "900202-10-5678",
        whatsapp: "+60 12-999 8888"
      })
    }),
    error => error.status === 409
  );

  assert.equal(db.users.length, before.users);
  assert.equal(db.reviews.length, before.reviews);
  assert.equal(db.details.length, before.details);
  assert.equal(db.identities.length, before.identities);

  assert.equal(
    db.statements.some(sql => sql.includes("DELETE FROM")),
    false
  );
});

test("resume renews the original expired email identity", async () => {
  const db = new MockD1();

  const first = await createRegistrationDraft({
    db,
    env,
    ...validInput()
  });

  const originalIdentityId = db.identities[0].identity_id;

  db.identities[0].verification_status = "EXPIRED";
  db.identities[0].expires_at = "2000-01-01T00:00:00.000Z";

  db.reviews[0].draft_expires_at = null;

  const resumed = await resumeRegistrationDraft({
    db,
    env,
    ...validInput()
  });

  assert.equal(resumed.userId, first.userId);
  assert.equal(
    resumed.identities.email.identityId,
    originalIdentityId
  );
  assert.equal(db.identities.length, 1);
  assert.equal(db.identities[0].verification_status, "PENDING");
  assert.ok(
    new Date(db.identities[0].expires_at).getTime() > Date.now()
  );
});

test("expired drafts cannot be resumed", async () => {
  const db = new MockD1();

  await createRegistrationDraft({
    db,
    env,
    ...validInput()
  });

  db.reviews[0].draft_expires_at = "2000-01-01T00:00:00.000Z";
  db.identities[0].expires_at = "2000-01-01T00:00:00.000Z";

  await assert.rejects(
    resumeRegistrationDraft({
      db,
      env,
      ...validInput()
    }),
    error => error.status === 409
  );

  assert.ok(db.reviews[0].draft_expired_at);
  assert.equal(db.identities[0].verification_status, "EXPIRED");
  assert.equal(db.users.length, 1);
  assert.equal(db.details.length, 2);
});


test("an email already stored on another account is rejected", async () => {
  const db = new MockD1();

  db.users.push({
    user_id: "existing-account",
    full_name: "EXISTING ACCOUNT",
    email: "claimed@example.com",
    account_status: "ACTIVE"
  });

  await assert.rejects(
    createRegistrationDraft({
      db,
      env,
      ...validInput({
        email: "CLAIMED@example.com"
      })
    }),
    error => error.status === 409
  );

  assert.equal(db.users.length, 1);
  assert.equal(db.reviews.length, 0);
  assert.equal(db.details.length, 0);
  assert.equal(db.identities.length, 0);
});

