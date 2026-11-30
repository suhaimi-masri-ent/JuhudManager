
import test from "node:test";
import assert from "node:assert/strict";

import {
  expireRegistrationDraftIfDue,
  cleanupExpiredRegistrationDrafts
} from "../src/auth/registration-lifecycle.js";

const NOW = "2026-02-01T00:00:00.000Z";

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

  dueCandidates(now, second) {
    const scheduled = this.sql.includes("SELECT user_id");

    return this.db.reviews.filter(review =>
      review.registration_status === "AWAITING_EMAIL_VERIFICATION" &&
      review.draft_expired_at == null &&
      review.draft_expires_at != null &&
      review.draft_expires_at <= now &&
      (scheduled || review.user_id === second)
    );
  }

  async run() {
    const [now, second] = this.args;
    const candidates = this.dueCandidates(now, second);
    const candidateIds = new Set(
      candidates.map(review => review.user_id)
    );

    if (this.sql.includes("INSERT INTO auth_events")) {
      let changes = 0;

      for (const session of this.db.sessions) {
        if (
          candidateIds.has(session.user_id) &&
          session.revoked_at == null
        ) {
          const review = this.db.reviews.find(
            row => row.user_id === session.user_id
          );

          this.db.events.push({
            event_id: `event-${this.db.events.length + 1}`,
            user_id: session.user_id,
            session_id: session.session_id,
            event_type: "SESSION_REVOKED",
            event_status: "SUCCESS",
            event_details: JSON.stringify({
              reason: "REGISTRATION_DRAFT_EXPIRED",
              registrationMethod: review.registration_method ?? "LEGACY",
              registrationStatus: review.registration_status,
              revocationReason: "SECURITY_ACTION"
            }),
            created_at: now
          });

          changes++;
        }
      }

      return { meta: { changes } };
    }

    if (this.sql.includes("UPDATE user_sessions")) {
      let changes = 0;

      for (const session of this.db.sessions) {
        if (
          candidateIds.has(session.user_id) &&
          session.revoked_at == null
        ) {
          session.revoked_at = now;
          session.revocation_reason = "SECURITY_ACTION";
          changes++;
        }
      }

      return { meta: { changes } };
    }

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

    if (this.sql.includes("UPDATE registration_recovery_otp_requests")) {
      let changes = 0;

      for (const request of this.db.recoveryOtps) {
        if (
          candidateIds.has(request.user_id) &&
          request.consumed_at == null &&
          request.invalidated_at == null
        ) {
          request.invalidated_at = now;
          changes++;
        }
      }

      return { meta: { changes } };
    }

    if (this.sql.includes("UPDATE registration_recovery_grants")) {
      let changes = 0;

      for (const grant of this.db.recoveryGrants) {
        if (
          candidateIds.has(grant.user_id) &&
          grant.consumed_at == null &&
          grant.invalidated_at == null
        ) {
          grant.invalidated_at = now;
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

    if (this.sql.includes("UPDATE registration_draft_email_claims")) {
      let changes = 0;

      for (const claim of this.db.claims) {
        if (
          candidateIds.has(claim.user_id) &&
          claim.claim_status === "ACTIVE" &&
          claim.expires_at <= now
        ) {
          claim.claim_status = "EXPIRED";
          claim.released_at = now;
          claim.release_reason = null;
          claim.updated_at = now;
          changes++;
        }
      }

      return { meta: { changes } };
    }

    if (this.sql.includes("UPDATE user_registration_reviews")) {
      let changes = 0;

      for (const review of candidates) {
        if (
          review.registration_status === "AWAITING_EMAIL_VERIFICATION" &&
          review.draft_expired_at == null
        ) {
          review.draft_expired_at = now;
          review.updated_at = now;
          changes++;
        }
      }

      return { meta: { changes } };
    }

    if (this.sql.includes("DELETE FROM registration_start_idempotency")) {
      const before = this.db.idempotency.length;

      this.db.idempotency = this.db.idempotency.filter(
        record => record.expires_at > now
      );

      return {
        meta: { changes: before - this.db.idempotency.length }
      };
    }

    if (this.sql.includes("UPDATE user_credentials")) {
      return { meta: { changes: 0 } };
    }

    throw new Error("Unexpected SQL: " + this.sql);
  }
}

class MockD1 {
  constructor() {
    this.reviews = [
      {
        user_id: "due-user",
        registration_method: "METHOD_A",
        registration_status: "AWAITING_EMAIL_VERIFICATION",
        draft_expires_at: "2026-01-01T00:00:00.000Z",
        draft_expired_at: null
      },
      {
        user_id: "active-user",
        registration_method: "METHOD_A",
        registration_status: "AWAITING_EMAIL_VERIFICATION",
        draft_expires_at: "2027-01-01T00:00:00.000Z",
        draft_expired_at: null
      },
      {
        user_id: "legacy-user",
        registration_method: "LEGACY",
        registration_status: "AWAITING_EMAIL_VERIFICATION",
        draft_expires_at: null,
        draft_expired_at: null
      }
    ];

    this.sessions = [
      {
        session_id: "due-session-1",
        user_id: "due-user",
        revoked_at: null,
        revocation_reason: null
      },
      {
        session_id: "due-session-2",
        user_id: "due-user",
        revoked_at: null,
        revocation_reason: null
      },
      {
        session_id: "active-session",
        user_id: "active-user",
        revoked_at: null,
        revocation_reason: null
      },
      {
        session_id: "other-user-session",
        user_id: "other-user",
        revoked_at: null,
        revocation_reason: null
      }
    ];

    this.events = [];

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

    this.recoveryOtps = [
      {
        user_id: "due-user",
        consumed_at: null,
        invalidated_at: null
      },
      {
        user_id: "active-user",
        consumed_at: null,
        invalidated_at: null
      }
    ];

    this.recoveryGrants = [
      {
        user_id: "due-user",
        consumed_at: null,
        invalidated_at: null
      },
      {
        user_id: "active-user",
        consumed_at: null,
        invalidated_at: null
      }
    ];

    this.claims = [
      {
        user_id: "due-user",
        claim_status: "ACTIVE",
        expires_at: "2026-01-01T00:00:00.000Z",
        released_at: null,
        release_reason: null
      },
      {
        user_id: "active-user",
        claim_status: "ACTIVE",
        expires_at: "2027-01-01T00:00:00.000Z",
        released_at: null,
        release_reason: null
      },
      {
        user_id: "legacy-user",
        claim_status: "ACTIVE",
        expires_at: "2027-01-01T00:00:00.000Z",
        released_at: null,
        release_reason: null
      }
    ];

    this.idempotency = [
      {
        user_id: "old-record",
        expires_at: "2026-01-01T00:00:00.000Z"
      },
      {
        user_id: "active-record",
        expires_at: "2027-01-01T00:00:00.000Z"
      }
    ];
  }

  prepare(sql) {
    return new Statement(this, sql);
  }

  async batch(statements) {
    const snapshot = structuredClone({
      reviews: this.reviews,
      sessions: this.sessions,
      events: this.events,
      identities: this.identities,
      requests: this.requests,
      recoveryOtps: this.recoveryOtps,
      recoveryGrants: this.recoveryGrants,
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
      Object.assign(this, snapshot);
      throw error;
    }
  }
}

function assertRevocationAudit(db, expectedCount) {
  assert.equal(db.events.length, expectedCount);

  for (const event of db.events) {
    assert.equal(event.event_type, "SESSION_REVOKED");
    assert.equal(event.event_status, "SUCCESS");

    const details = JSON.parse(event.event_details);

    assert.equal(details.reason, "REGISTRATION_DRAFT_EXPIRED");
    assert.equal(details.revocationReason, "SECURITY_ACTION");
    assert.equal(
      details.registrationStatus,
      "AWAITING_EMAIL_VERIFICATION"
    );
  }

  for (const event of db.events) {
    const session = db.sessions.find(
      row => row.session_id === event.session_id
    );

    assert.ok(session);
    assert.equal(session.revoked_at, NOW);
    assert.equal(session.revocation_reason, "SECURITY_ACTION");
  }
}

test("inline expiry invalidates temporary records and revokes active sessions", async () => {
  const db = new MockD1();

  const result = await expireRegistrationDraftIfDue({
    db,
    userId: "due-user",
    now: NOW
  });

  assert.equal(result.expired, true);
  assert.equal(result.userId, "due-user");
  assert.equal(result.expiredAt, NOW);

  assert.equal(result.invalidatedRegistrationOtps, 1);
  assert.equal(result.invalidatedRecoveryOtps, 1);
  assert.equal(result.invalidatedRecoveryGrants, 1);
  assert.equal(result.expiredEmailIdentities, 1);
  assert.equal(result.expiredEmailClaims, 1);
  assert.equal(result.recordedSessionRevocationEvents, 2);
  assert.equal(result.revokedSessions, 2);
  assert.equal(result.expiredDrafts, 1);

  assert.equal(db.reviews[0].draft_expired_at, NOW);
  assert.equal(db.identities[0].verification_status, "EXPIRED");
  assert.equal(db.requests[0].invalidated_at, NOW);
  assert.equal(db.recoveryOtps[0].invalidated_at, NOW);
  assert.equal(db.recoveryGrants[0].invalidated_at, NOW);

  assert.equal(db.claims[0].claim_status, "EXPIRED");
  assert.equal(db.claims[0].released_at, NOW);

  assertRevocationAudit(db, 2);
});

test("inline expiry leaves active and legacy drafts unchanged", async () => {
  const db = new MockD1();

  await expireRegistrationDraftIfDue({
    db,
    userId: "active-user",
    now: NOW
  });

  await expireRegistrationDraftIfDue({
    db,
    userId: "legacy-user",
    now: NOW
  });

  assert.equal(db.reviews[1].draft_expired_at, null);
  assert.equal(db.reviews[2].draft_expired_at, null);

  assert.equal(db.identities[1].verification_status, "PENDING");
  assert.equal(db.identities[2].verification_status, "PENDING");

  assert.equal(db.requests[1].invalidated_at, null);
  assert.equal(db.requests[2].invalidated_at, null);

  assert.equal(db.recoveryOtps[1].invalidated_at, null);
  assert.equal(db.recoveryGrants[1].invalidated_at, null);

  assert.equal(db.claims[1].claim_status, "ACTIVE");
  assert.equal(db.claims[2].claim_status, "ACTIVE");

  assert.equal(db.sessions[2].revoked_at, null);
  assert.equal(db.sessions[3].revoked_at, null);
  assert.equal(db.events.length, 0);
});

test("scheduled cleanup expires due drafts and revokes only their sessions", async () => {
  const db = new MockD1();

  const result = await cleanupExpiredRegistrationDrafts({
    db,
    batchSize: 500,
    now: NOW
  });

  assert.equal(result.expiredDrafts, 1);
  assert.equal(result.invalidatedRegistrationOtps, 1);
  assert.equal(result.invalidatedRecoveryOtps, 1);
  assert.equal(result.invalidatedRecoveryGrants, 1);
  assert.equal(result.expiredEmailIdentities, 1);
  assert.equal(result.expiredEmailClaims, 1);
  assert.equal(result.recordedSessionRevocationEvents, 2);
  assert.equal(result.revokedSessions, 2);
  assert.equal(result.deletedIdempotencyRecords, 1);

  assert.equal(db.reviews[0].draft_expired_at, NOW);
  assert.equal(db.reviews[1].draft_expired_at, null);
  assert.equal(db.reviews[2].draft_expired_at, null);

  assert.equal(db.identities[0].verification_status, "EXPIRED");
  assert.equal(db.identities[1].verification_status, "PENDING");
  assert.equal(db.identities[2].verification_status, "PENDING");

  assert.equal(db.requests[0].invalidated_at, NOW);
  assert.equal(db.requests[1].invalidated_at, null);
  assert.equal(db.requests[2].invalidated_at, null);

  assert.equal(db.recoveryOtps[0].invalidated_at, NOW);
  assert.equal(db.recoveryOtps[1].invalidated_at, null);

  assert.equal(db.recoveryGrants[0].invalidated_at, NOW);
  assert.equal(db.recoveryGrants[1].invalidated_at, null);

  assert.equal(db.claims[0].claim_status, "EXPIRED");
  assert.equal(db.claims[1].claim_status, "ACTIVE");
  assert.equal(db.claims[2].claim_status, "ACTIVE");

  assert.equal(db.sessions[2].revoked_at, null);
  assert.equal(db.sessions[3].revoked_at, null);
  assertRevocationAudit(db, 2);

  assert.equal(db.idempotency.length, 1);
  assert.equal(db.idempotency[0].user_id, "active-record");
});

test("inline expiry is idempotent after the draft has expired", async () => {
  const db = new MockD1();

  const first = await expireRegistrationDraftIfDue({
    db,
    userId: "due-user",
    now: NOW
  });

  const second = await expireRegistrationDraftIfDue({
    db,
    userId: "due-user",
    now: NOW
  });

  assert.equal(first.expired, true);
  assert.equal(second.expired, false);
  assert.equal(second.invalidatedRegistrationOtps, 0);
  assert.equal(second.invalidatedRecoveryOtps, 0);
  assert.equal(second.invalidatedRecoveryGrants, 0);
  assert.equal(second.expiredEmailIdentities, 0);
  assert.equal(second.expiredEmailClaims, 0);
  assert.equal(second.recordedSessionRevocationEvents, 0);
  assert.equal(second.revokedSessions, 0);
  assert.equal(second.expiredDrafts, 0);

  assert.equal(db.events.length, 2);
  assert.equal(
    db.sessions.filter(row => row.revoked_at === NOW).length,
    2
  );
});
