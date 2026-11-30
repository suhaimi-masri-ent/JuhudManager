
import test from "node:test";
import assert from "node:assert/strict";

import {
  expireRegistrationDraftIfDue,
  cleanupExpiredRegistrationDrafts
} from "../src/auth/registration-lifecycle.js";

const NOW = "2026-02-01T00:00:00.000Z";

class MockStatement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.args = [];
  }

  bind(...args) {
    this.args = args;
    return this;
  }

  candidates() {
    const [now, second] = this.args;
    const isMethodB = this.sql.includes("registration_method = 'METHOD_B'");
    const isInline = typeof second === "string";

    return this.db.reviews.filter(review =>
      isMethodB &&
      review.registration_method === "METHOD_B" &&
      review.registration_status === "AWAITING_ADMIN_VERIFICATION" &&
      review.draft_expired_at == null &&
      review.draft_expires_at != null &&
      review.draft_expires_at <= now &&
      (!isInline || review.user_id === second)
    );
  }

  async run() {
    const [now] = this.args;
    const candidates = this.candidates();
    const ids = new Set(candidates.map(row => row.user_id));

    if (this.sql.includes("INSERT INTO auth_events")) {
      let changes = 0;

      for (const session of this.db.sessions) {
        if (
          ids.has(session.user_id) &&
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
              registrationMethod: "METHOD_B",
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
          ids.has(session.user_id) &&
          session.revoked_at == null
        ) {
          session.revoked_at = now;
          session.revocation_reason = "SECURITY_ACTION";
          changes++;
        }
      }

      return { meta: { changes } };
    }

    if (this.sql.includes("UPDATE user_auth_identities")) {
      let changes = 0;

      for (const identity of this.db.identities) {
        if (
          ids.has(identity.user_id) &&
          identity.identity_type === "NATIONAL_ID" &&
          identity.verification_status === "PENDING" &&
          identity.verified_at == null
        ) {
          identity.verification_status = "EXPIRED";
          identity.updated_at = now;
          changes++;
        }
      }

      return { meta: { changes } };
    }

    if (this.sql.includes("UPDATE user_credentials")) {
      let changes = 0;

      for (const credential of this.db.credentials) {
        if (
          ids.has(credential.user_id) &&
          credential.credential_type === "PASSWORD" &&
          credential.revoked_at == null
        ) {
          credential.revoked_at = now;
          credential.updated_at = now;
          changes++;
        }
      }

      return { meta: { changes } };
    }

    if (this.sql.includes("UPDATE user_registration_reviews")) {
      let changes = 0;

      for (const review of candidates) {
        if (review.draft_expired_at == null) {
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
        row => row.expires_at > now
      );

      return {
        meta: { changes: before - this.db.idempotency.length }
      };
    }

    if (
      this.sql.includes("UPDATE auth_otp_requests") ||
      this.sql.includes("UPDATE registration_recovery_otp_requests") ||
      this.sql.includes("UPDATE registration_recovery_grants") ||
      this.sql.includes("UPDATE registration_draft_email_claims")
    ) {
      return { meta: { changes: 0 } };
    }

    throw new Error("Unexpected SQL in Method B lifecycle test: " + this.sql);
  }
}

class MockD1 {
  constructor() {
    this.reviews = [
      {
        user_id: "method-b-due",
        registration_method: "METHOD_B",
        registration_status: "AWAITING_ADMIN_VERIFICATION",
        draft_expires_at: "2026-01-01T00:00:00.000Z",
        draft_expired_at: null,
        updated_at: null
      },
      {
        user_id: "method-b-active",
        registration_method: "METHOD_B",
        registration_status: "AWAITING_ADMIN_VERIFICATION",
        draft_expires_at: "2027-01-01T00:00:00.000Z",
        draft_expired_at: null,
        updated_at: null
      },
      {
        user_id: "method-b-reviewed",
        registration_method: "METHOD_B",
        registration_status: "PENDING_REVIEW",
        draft_expires_at: "2026-01-01T00:00:00.000Z",
        draft_expired_at: null,
        updated_at: null
      }
    ];

    this.sessions = [
      {
        session_id: "method-b-due-session-1",
        user_id: "method-b-due",
        revoked_at: null,
        revocation_reason: null
      },
      {
        session_id: "method-b-due-session-2",
        user_id: "method-b-due",
        revoked_at: null,
        revocation_reason: null
      },
      {
        session_id: "method-b-active-session",
        user_id: "method-b-active",
        revoked_at: null,
        revocation_reason: null
      },
      {
        session_id: "method-b-reviewed-session",
        user_id: "method-b-reviewed",
        revoked_at: null,
        revocation_reason: null
      },
      {
        session_id: "method-b-other-user-session",
        user_id: "other-user",
        revoked_at: null,
        revocation_reason: null
      }
    ];

    this.events = [];

    this.identities = [
      {
        user_id: "method-b-due",
        identity_type: "NATIONAL_ID",
        verification_status: "PENDING",
        verified_at: null,
        updated_at: null
      },
      {
        user_id: "method-b-active",
        identity_type: "NATIONAL_ID",
        verification_status: "PENDING",
        verified_at: null,
        updated_at: null
      },
      {
        user_id: "method-b-reviewed",
        identity_type: "NATIONAL_ID",
        verification_status: "VERIFIED",
        verified_at: "2026-01-10T00:00:00.000Z",
        updated_at: null
      }
    ];

    this.credentials = [
      {
        user_id: "method-b-due",
        credential_type: "PASSWORD",
        revoked_at: null,
        updated_at: null
      },
      {
        user_id: "method-b-active",
        credential_type: "PASSWORD",
        revoked_at: null,
        updated_at: null
      },
      {
        user_id: "method-b-reviewed",
        credential_type: "PASSWORD",
        revoked_at: null,
        updated_at: null
      }
    ];

    this.durableIdentities = [
      {
        user_id: "method-b-due",
        identity_type: "NATIONAL_ID",
        identity_status: "UNVERIFIED"
      }
    ];

    this.idempotency = [
      {
        user_id: "expired-record",
        expires_at: "2026-01-01T00:00:00.000Z"
      },
      {
        user_id: "active-record",
        expires_at: "2027-01-01T00:00:00.000Z"
      }
    ];
  }

  prepare(sql) {
    return new MockStatement(this, sql);
  }

  async batch(statements) {
    const snapshot = structuredClone({
      reviews: this.reviews,
      sessions: this.sessions,
      events: this.events,
      identities: this.identities,
      credentials: this.credentials,
      durableIdentities: this.durableIdentities,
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

function assertMethodBRevocationAudit(db, expectedCount) {
  assert.equal(db.events.length, expectedCount);

  for (const event of db.events) {
    assert.equal(event.event_type, "SESSION_REVOKED");
    assert.equal(event.event_status, "SUCCESS");

    const details = JSON.parse(event.event_details);

    assert.equal(details.reason, "REGISTRATION_DRAFT_EXPIRED");
    assert.equal(details.registrationMethod, "METHOD_B");
    assert.equal(
      details.registrationStatus,
      "AWAITING_ADMIN_VERIFICATION"
    );
    assert.equal(details.revocationReason, "SECURITY_ACTION");

    const session = db.sessions.find(
      row => row.session_id === event.session_id
    );

    assert.ok(session);
    assert.equal(session.revoked_at, NOW);
    assert.equal(session.revocation_reason, "SECURITY_ACTION");
  }
}

test("inline expiry expires Method B identity, revokes password and active sessions", async () => {
  const db = new MockD1();

  const result = await expireRegistrationDraftIfDue({
    db,
    userId: "method-b-due",
    now: NOW
  });

  assert.equal(result.expired, true);
  assert.equal(result.expiredAt, NOW);
  assert.equal(result.expiredNationalIdIdentities, 1);
  assert.equal(result.revokedPasswordCredentials, 1);
  assert.equal(result.recordedSessionRevocationEvents, 2);
  assert.equal(result.revokedSessions, 2);
  assert.equal(result.expiredDrafts, 1);

  assert.equal(db.identities[0].verification_status, "EXPIRED");
  assert.equal(db.identities[0].updated_at, NOW);

  assert.equal(db.credentials[0].revoked_at, NOW);
  assert.equal(db.credentials[0].updated_at, NOW);

  assert.equal(db.reviews[0].draft_expired_at, NOW);

  assert.equal(
    db.durableIdentities[0].identity_status,
    "UNVERIFIED"
  );

  assertMethodBRevocationAudit(db, 2);
});

test("inline expiry preserves active and already-reviewed Method B registrations", async () => {
  const db = new MockD1();

  const active = await expireRegistrationDraftIfDue({
    db,
    userId: "method-b-active",
    now: NOW
  });

  const reviewed = await expireRegistrationDraftIfDue({
    db,
    userId: "method-b-reviewed",
    now: NOW
  });

  assert.equal(active.expired, false);
  assert.equal(reviewed.expired, false);

  assert.equal(db.reviews[1].draft_expired_at, null);
  assert.equal(db.reviews[2].draft_expired_at, null);

  assert.equal(db.identities[1].verification_status, "PENDING");
  assert.equal(db.identities[2].verification_status, "VERIFIED");

  assert.equal(db.credentials[1].revoked_at, null);
  assert.equal(db.credentials[2].revoked_at, null);

  assert.equal(db.sessions[2].revoked_at, null);
  assert.equal(db.sessions[3].revoked_at, null);
  assert.equal(db.sessions[4].revoked_at, null);
  assert.equal(db.events.length, 0);
});

test("scheduled cleanup expires due Method B drafts and preserves other records", async () => {
  const db = new MockD1();

  const result = await cleanupExpiredRegistrationDrafts({
    db,
    batchSize: 500,
    now: NOW
  });

  assert.equal(result.expiredDrafts, 1);
  assert.equal(result.expiredNationalIdIdentities, 1);
  assert.equal(result.revokedPasswordCredentials, 1);
  assert.equal(result.recordedSessionRevocationEvents, 2);
  assert.equal(result.revokedSessions, 2);
  assert.equal(result.deletedIdempotencyRecords, 1);

  assert.equal(db.reviews[0].draft_expired_at, NOW);
  assert.equal(db.reviews[1].draft_expired_at, null);
  assert.equal(db.reviews[2].draft_expired_at, null);

  assert.equal(db.identities[0].verification_status, "EXPIRED");
  assert.equal(db.identities[1].verification_status, "PENDING");
  assert.equal(db.identities[2].verification_status, "VERIFIED");

  assert.equal(db.credentials[0].revoked_at, NOW);
  assert.equal(db.credentials[1].revoked_at, null);
  assert.equal(db.credentials[2].revoked_at, null);

  assert.equal(
    db.durableIdentities[0].identity_status,
    "UNVERIFIED"
  );

  assert.equal(db.sessions[2].revoked_at, null);
  assert.equal(db.sessions[3].revoked_at, null);
  assert.equal(db.sessions[4].revoked_at, null);

  assertMethodBRevocationAudit(db, 2);

  assert.equal(db.idempotency.length, 1);
  assert.equal(db.idempotency[0].user_id, "active-record");
});

test("Method B expiry is idempotent", async () => {
  const db = new MockD1();

  const first = await expireRegistrationDraftIfDue({
    db,
    userId: "method-b-due",
    now: NOW
  });

  const second = await expireRegistrationDraftIfDue({
    db,
    userId: "method-b-due",
    now: NOW
  });

  assert.equal(first.expired, true);
  assert.equal(second.expired, false);
  assert.equal(second.expiredNationalIdIdentities, 0);
  assert.equal(second.revokedPasswordCredentials, 0);
  assert.equal(second.recordedSessionRevocationEvents, 0);
  assert.equal(second.revokedSessions, 0);
  assert.equal(second.expiredDrafts, 0);

  assert.equal(db.events.length, 2);
  assert.equal(
    db.sessions.filter(row => row.revoked_at === NOW).length,
    2
  );
});
