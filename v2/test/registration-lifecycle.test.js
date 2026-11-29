
import test from "node:test";
import assert from "node:assert/strict";

import {
  expireRegistrationDraftIfDue,
  cleanupExpiredRegistrationDrafts
} from "../src/auth/registration-lifecycle.js";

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

  async run() {
    const [now, second] = this.args;
    const isScheduled = this.sql.includes("SELECT user_id");

    const candidates = this.db.reviews.filter(review =>
      review.registration_status === "AWAITING_EMAIL_VERIFICATION" &&
      review.draft_expired_at == null &&
      review.draft_expires_at != null &&
      review.draft_expires_at <= now &&
      (isScheduled || review.user_id === second)
    );

    const candidateIds = new Set(
      candidates.map(review => review.user_id)
    );

    if (this.sql.includes("UPDATE auth_otp_requests")) {
      let changes = 0;

      for (const request of this.db.requests) {
        if (
          candidateIds.has(request.user_id) &&
          request.otp_purpose === "REGISTER" &&
          request.consumed_at == null &&
          request.invalidated_at == null
        ) {
          request.invalidated_at = now;
          changes++;
        }
      }

      return { meta: { changes } };
    }

    if (this.sql.includes("UPDATE user_auth_identities")) {
      let changes = 0;

      for (const identity of this.db.identities) {
        if (
          candidateIds.has(identity.user_id) &&
          identity.identity_type === "EMAIL" &&
          identity.identity_scope === "GLOBAL" &&
          identity.verification_status === "PENDING"
        ) {
          identity.verification_status = "EXPIRED";
          identity.updated_at = now;
          changes++;
        }
      }

      return { meta: { changes } };
    }

    if (this.sql.includes("UPDATE user_registration_reviews")) {
      let changes = 0;

      for (const review of candidates) {
        review.draft_expired_at = now;
        review.updated_at = now;
        changes++;
      }

      return { meta: { changes } };
    }

    throw new Error("Unexpected SQL: " + this.sql);
  }
}

class MockD1 {
  constructor() {
    this.reviews = [
      {
        user_id: "due-user",
        registration_status: "AWAITING_EMAIL_VERIFICATION",
        draft_expires_at: "2026-01-01T00:00:00.000Z",
        draft_expired_at: null
      },
      {
        user_id: "active-user",
        registration_status: "AWAITING_EMAIL_VERIFICATION",
        draft_expires_at: "2027-01-01T00:00:00.000Z",
        draft_expired_at: null
      },
      {
        user_id: "legacy-user",
        registration_status: "AWAITING_EMAIL_VERIFICATION",
        draft_expires_at: null,
        draft_expired_at: null
      }
    ];

    this.identities = [
      {
        user_id: "due-user",
        identity_type: "EMAIL",
        identity_scope: "GLOBAL",
        verification_status: "PENDING"
      },
      {
        user_id: "active-user",
        identity_type: "EMAIL",
        identity_scope: "GLOBAL",
        verification_status: "PENDING"
      },
      {
        user_id: "legacy-user",
        identity_type: "EMAIL",
        identity_scope: "GLOBAL",
        verification_status: "PENDING"
      }
    ];

    this.requests = [
      {
        user_id: "due-user",
        otp_purpose: "REGISTER",
        consumed_at: null,
        invalidated_at: null
      },
      {
        user_id: "active-user",
        otp_purpose: "REGISTER",
        consumed_at: null,
        invalidated_at: null
      },
      {
        user_id: "legacy-user",
        otp_purpose: "REGISTER",
        consumed_at: null,
        invalidated_at: null
      }
    ];
  }

  prepare(sql) {
    return new Statement(this, sql);
  }

  async batch(statements) {
    const snapshot = structuredClone({
      reviews: this.reviews,
      identities: this.identities,
      requests: this.requests
    });

    try {
      const results = [];

      for (const statement of statements) {
        results.push(await statement.run());
      }

      return results;
    } catch (error) {
      this.reviews = snapshot.reviews;
      this.identities = snapshot.identities;
      this.requests = snapshot.requests;
      throw error;
    }
  }
}

test("inline expiry invalidates OTP, expires email and marks the draft", async () => {
  const db = new MockD1();

  const result = await expireRegistrationDraftIfDue({
    db,
    userId: "due-user",
    now: "2026-02-01T00:00:00.000Z"
  });

  assert.equal(result.expired, true);

  assert.ok(db.reviews[0].draft_expired_at);
  assert.equal(db.identities[0].verification_status, "EXPIRED");
  assert.ok(db.requests[0].invalidated_at);
});

test("inline expiry leaves active and legacy drafts unchanged", async () => {
  const db = new MockD1();

  await expireRegistrationDraftIfDue({
    db,
    userId: "active-user",
    now: "2026-02-01T00:00:00.000Z"
  });

  await expireRegistrationDraftIfDue({
    db,
    userId: "legacy-user",
    now: "2026-02-01T00:00:00.000Z"
  });

  assert.equal(db.reviews[1].draft_expired_at, null);
  assert.equal(db.reviews[2].draft_expired_at, null);

  assert.equal(db.identities[1].verification_status, "PENDING");
  assert.equal(db.identities[2].verification_status, "PENDING");

  assert.equal(db.requests[1].invalidated_at, null);
  assert.equal(db.requests[2].invalidated_at, null);
});

test("scheduled cleanup expires due drafts but preserves legacy drafts", async () => {
  const db = new MockD1();

  const result = await cleanupExpiredRegistrationDrafts({
    db,
    batchSize: 500,
    now: "2026-02-01T00:00:00.000Z"
  });

  assert.equal(result.expiredDrafts, 1);
  assert.equal(result.expiredEmailReservations, 1);
  assert.equal(result.invalidatedOtps, 1);

  assert.ok(db.reviews[0].draft_expired_at);
  assert.equal(db.reviews[1].draft_expired_at, null);
  assert.equal(db.reviews[2].draft_expired_at, null);

  assert.equal(db.identities[0].verification_status, "EXPIRED");
  assert.equal(db.identities[1].verification_status, "PENDING");
  assert.equal(db.identities[2].verification_status, "PENDING");

  assert.ok(db.requests[0].invalidated_at);
  assert.equal(db.requests[1].invalidated_at, null);
  assert.equal(db.requests[2].invalidated_at, null);
});
