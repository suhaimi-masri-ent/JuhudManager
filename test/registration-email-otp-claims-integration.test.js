
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";

import {
  getOrCreateEmailClaim
} from "../src/security/registration-email-otp-claims.js";

import {
  confirmRegistrationEmailOtp,
  createOtpDigest
} from "../src/security/registration-email-otp.js";

import {
  createLoginEmailFingerprints
} from "../src/security/identity-fingerprint.js";

const EMAIL = "reusable-applicant@example.test";
const IDENTITY_SECRET =
  "registration-claims-integration-secret-at-least-32-bytes";

const KEY_RING = {
  V1: IDENTITY_SECRET
};

const migrations = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0004_identity_registry.sql",
  "0005_case_identity_links.sql",
  "0008_audit_and_idempotency.sql",
  "0015_registration_lifecycle_foundation.sql",
  "0019_registration_email_otp.sql",
  "0021_registration_journey_access.sql"
].map(name =>
  readFileSync(
    new URL(`../migrations/${name}`, import.meta.url),
    "utf8"
  )
);

class D1Statement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.values = [];
  }

  bind(...values) {
    this.values = values;
    return this;
  }

  async first() {
    return this.db.prepare(this.sql).get(...this.values) ?? null;
  }

  async all() {
    return {
      results: this.db.prepare(this.sql).all(...this.values)
    };
  }

  async run() {
    const result = this.db.prepare(this.sql).run(...this.values);

    return {
      meta: {
        changes: Number(result.changes)
      }
    };
  }
}

class SQLiteD1 {
  constructor(sqlite) {
    this.sqlite = sqlite;
  }

  prepare(sql) {
    return new D1Statement(this.sqlite, sql);
  }

  async batch(statements) {
    this.sqlite.exec("BEGIN IMMEDIATE");

    try {
      const results = statements.map(statement => {
        const prepared = this.sqlite.prepare(statement.sql);

        if (/\bRETURNING\b/i.test(statement.sql)) {
          return {
            results: prepared.all(...statement.values)
          };
        }

        const result = prepared.run(...statement.values);

        return {
          meta: {
            changes: Number(result.changes)
          }
        };
      });

      this.sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }
}

async function createFixture() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");

  for (const migration of migrations) {
    sqlite.exec(migration);
  }

  const db = new SQLiteD1(sqlite);

  const individualA = "individual-expired-claim";
  const individualB = "individual-new-registration";

  const caseA = "case-expired-claim";
  const caseB = "case-new-registration";

  const claimId = "claim-expired-email";

  const baseTime = Date.now();
  const reservedAt = new Date(baseTime).toISOString();

  // The claim is valid when its original case link is created.
  const claimExpiresAt = new Date(
    baseTime + 10 * 60 * 1000
  ).toISOString();

  // Simulate a request after the 15-minute reservation window.
  const retryAt = new Date(
    baseTime + 16 * 60 * 1000
  );

  for (const individualId of [individualA, individualB]) {
    sqlite.prepare(`
      INSERT INTO individuals (
        individual_id,
        individual_status,
        created_by,
        updated_by
      )
      VALUES (?, 'ACTIVE', 'test', 'test')
    `).run(individualId);
  }

  for (const [caseId, individualId] of [
    [caseA, individualA],
    [caseB, individualB]
  ]) {
    sqlite.prepare(`
      INSERT INTO registration_cases (
        case_id,
        individual_id,
        registration_status,
        created_by,
        updated_by
      )
      VALUES (?, ?, 'EMAIL_VERIFICATION_PENDING', 'test', 'test')
    `).run(caseId, individualId);

    sqlite.prepare(`
      INSERT INTO registration_case_profiles (
        case_id,
        registration_method,
        issuing_country_code,
        workflow_stage
      )
      VALUES (?, 'METHOD_A', NULL, 'AWAITING_EMAIL_VERIFICATION')
    `).run(caseId);
  }

  sqlite.prepare(`
    INSERT INTO identity_claims (
      claim_id,
      individual_id,
      identity_type,
      issuer_scope,
      claim_status,
      reserved_at,
      expires_at,
      created_by,
      updated_by
    )
    VALUES (
      ?, ?, 'LOGIN_EMAIL', 'GLOBAL', 'RESERVED',
      ?, ?, 'test', 'test'
    )
  `).run(
    claimId,
    individualA,
    reservedAt,
    claimExpiresAt
  );

  const fingerprints = await createLoginEmailFingerprints(
    EMAIL,
    KEY_RING,
    { issuerScope: "GLOBAL" }
  );

  for (const item of fingerprints) {
    const fingerprintId = crypto.randomUUID();

    sqlite.prepare(`
      INSERT INTO identity_fingerprints (
        fingerprint_id,
        claim_id,
        key_version,
        fingerprint,
        normalization_version
      )
      VALUES (?, ?, ?, ?, ?)
    `).run(
      fingerprintId,
      claimId,
      item.keyVersion,
      item.fingerprint,
      item.normalizationVersion
    );

    sqlite.prepare(`
      INSERT INTO identity_claim_slots (
        slot_id,
        claim_id,
        fingerprint_id,
        key_version,
        fingerprint,
        identity_type,
        issuer_scope
      )
      VALUES (?, ?, ?, ?, ?, 'LOGIN_EMAIL', 'GLOBAL')
    `).run(
      crypto.randomUUID(),
      claimId,
      fingerprintId,
      item.keyVersion,
      item.fingerprint
    );
  }

  const oldLinkId = "link-expired-email";

  sqlite.prepare(`
    INSERT INTO case_identity_claims (
      link_id,
      case_id,
      claim_id,
      individual_id,
      link_purpose,
      created_by,
      updated_by
    )
    VALUES (
      ?, ?, ?, ?,
      'PRIMARY_IDENTITY',
      'test',
      'test'
    )
  `).run(
    oldLinkId,
    caseA,
    claimId,
    individualA
  );

  return {
    sqlite,
    db,
    caseA,
    caseB,
    individualB,
    claimId,
    oldLinkId,
    retryAt,
    baseTime,
    fingerprints
  };
}

test(
  "Expired email reservation can be released and reused by a new Individual",
  async () => {
    const fixture = await createFixture();

    try {
      const {
        sqlite,
        db,
        caseB,
        individualB,
        claimId,
        oldLinkId,
        retryAt,
        fingerprints
      } = fixture;

      const newClaimId = await getOrCreateEmailClaim({
        db,
        registration: {
          case_id: caseB,
          individual_id: individualB
        },
        fingerprints,
        now: retryAt,
        requestId: "request-email-reuse-test"
      });

      assert.ok(newClaimId);
      assert.notEqual(newClaimId, claimId);

      const oldClaim = sqlite.prepare(`
        SELECT claim_status
        FROM identity_claims
        WHERE claim_id = ?
      `).get(claimId);

      assert.equal(oldClaim.claim_status, "EXPIRED");

      const oldLink = sqlite.prepare(`
        SELECT
          link_status,
          release_reason,
          released_at
        FROM case_identity_claims
        WHERE link_id = ?
      `).get(oldLinkId);

      assert.equal(oldLink.link_status, "RELEASED");
      assert.equal(
        oldLink.release_reason,
        "RESERVATION_EXPIRED"
      );
      assert.ok(oldLink.released_at);

      const oldSlots = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM identity_claim_slots
        WHERE claim_id = ?
      `).get(claimId);

      assert.equal(oldSlots.total, 0);

      const newClaim = sqlite.prepare(`
        SELECT
          individual_id,
          identity_type,
          issuer_scope,
          claim_status
        FROM identity_claims
        WHERE claim_id = ?
      `).get(newClaimId);

      assert.equal(newClaim.individual_id, individualB);
      assert.equal(newClaim.identity_type, "LOGIN_EMAIL");
      assert.equal(newClaim.issuer_scope, "GLOBAL");
      assert.equal(newClaim.claim_status, "RESERVED");

      const newSlots = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM identity_claim_slots
        WHERE claim_id = ?
      `).get(newClaimId);

      assert.equal(
        newSlots.total,
        fingerprints.length
      );

      const newLink = sqlite.prepare(`
        SELECT link_status, link_purpose
        FROM case_identity_claims
        WHERE case_id = ?
          AND claim_id = ?
      `).get(caseB, newClaimId);

      assert.ok(newLink);
      assert.equal(newLink.link_status, "ACTIVE");
      assert.equal(newLink.link_purpose, "PRIMARY_IDENTITY");

      const expiryEvent = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM identity_claim_events
        WHERE claim_id = ?
          AND event_type = 'RESERVATION_EXPIRED'
      `).get(claimId);

      assert.equal(expiryEvent.total, 1);

      const auditEvent = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM audit_events
        WHERE entity_id = ?
          AND action = 'REGISTRATION_EMAIL_RESERVATION_EXPIRED'
      `).get(claimId);

      assert.equal(auditEvent.total, 1);
    } finally {
      fixture.sqlite.close();
    }
  }
);

test(
  "Expired OTP is rejected while email reservation remains active",
  async () => {
    const fixture = await createFixture();

    try {
      const {
        sqlite,
        db,
        caseA,
        claimId,
        baseTime
      } = fixture;

      const otp = "482731";

      const issuedAt = new Date(
        baseTime + 60 * 1000
      );

      const expiresAt = new Date(
        baseTime + 6 * 60 * 1000
      );

      const verificationNow = new Date(
        baseTime + 7 * 60 * 1000
      );

      const challengeId = "expired-otp-challenge";

      const otpDigest = await createOtpDigest(
        otp,
        IDENTITY_SECRET
      );

      sqlite.prepare(`
        INSERT INTO registration_email_otp_challenges (
          challenge_id,
          case_id,
          claim_id,
          otp_digest,
          issued_at,
          expires_at,
          resend_after,
          attempt_count,
          delivery_status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'SENT')
      `).run(
        challengeId,
        caseA,
        claimId,
        otpDigest,
        issuedAt.toISOString(),
        expiresAt.toISOString(),
        new Date(
          issuedAt.getTime() + 60 * 1000
        ).toISOString()
      );

      await assert.rejects(
        () => confirmRegistrationEmailOtp({
          db,
          caseId: caseA,
          otp,
          clientIp: "203.0.113.10",
          otpHmacSecret: IDENTITY_SECRET,
          rateLimitHmacSecret: IDENTITY_SECRET,
          journeyAccessHmacSecret: IDENTITY_SECRET,
          requestId: "request-expired-otp-test",
          now: verificationNow
        }),
        error =>
          error.code === "REGISTRATION_OTP_NOT_VALID"
      );

      const challenge = sqlite.prepare(`
        SELECT
          attempt_count,
          consumed_at,
          invalidated_at
        FROM registration_email_otp_challenges
        WHERE challenge_id = ?
      `).get(challengeId);

      assert.equal(challenge.attempt_count, 0);
      assert.equal(challenge.consumed_at, null);
      assert.equal(challenge.invalidated_at, null);

      const claim = sqlite.prepare(`
        SELECT claim_status, expires_at
        FROM identity_claims
        WHERE claim_id = ?
      `).get(claimId);

      assert.equal(claim.claim_status, "RESERVED");
      assert.ok(
        new Date(claim.expires_at).getTime() >
        verificationNow.getTime()
      );

      const verificationCount = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM identity_verifications
        WHERE claim_id = ?
      `).get(claimId);

      assert.equal(verificationCount.total, 0);
    } finally {
      fixture.sqlite.close();
    }
  }
);

test(
  "OTP is permanently invalidated after five incorrect attempts",
  async () => {
    const fixture = await createFixture();

    try {
      const {
        sqlite,
        db,
        caseA,
        claimId,
        baseTime
      } = fixture;

      const correctOtp = "482731";
      const wrongOtp = "111111";

      const challengeId = "five-attempts-otp-challenge";

      const issuedAt = new Date(baseTime);
      const expiresAt = new Date(
        baseTime + 5 * 60 * 1000
      );

      const verificationNow = new Date(
        baseTime + 2 * 60 * 1000
      );

      const otpDigest = await createOtpDigest(
        correctOtp,
        IDENTITY_SECRET
      );

      sqlite.prepare(`
        INSERT INTO registration_email_otp_challenges (
          challenge_id,
          case_id,
          claim_id,
          otp_digest,
          issued_at,
          expires_at,
          resend_after,
          attempt_count,
          delivery_status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'SENT')
      `).run(
        challengeId,
        caseA,
        claimId,
        otpDigest,
        issuedAt.toISOString(),
        expiresAt.toISOString(),
        new Date(
          baseTime + 60 * 1000
        ).toISOString()
      );

      // Lima percubaan dengan OTP salah.
      for (let attempt = 1; attempt <= 5; attempt += 1) {
        await assert.rejects(
          () => confirmRegistrationEmailOtp({
            db,
            caseId: caseA,
            otp: wrongOtp,
            clientIp: "203.0.113.11",
            otpHmacSecret: IDENTITY_SECRET,
            rateLimitHmacSecret: IDENTITY_SECRET,
            journeyAccessHmacSecret: IDENTITY_SECRET,
            requestId: `wrong-otp-attempt-${attempt}`,
            now: verificationNow
          }),
          error =>
            error.code === "REGISTRATION_OTP_INCORRECT"
        );
      }

      const invalidatedChallenge = sqlite.prepare(`
        SELECT
          attempt_count,
          consumed_at,
          invalidated_at,
          invalidation_reason
        FROM registration_email_otp_challenges
        WHERE challenge_id = ?
      `).get(challengeId);

      assert.equal(
        invalidatedChallenge.attempt_count,
        5
      );

      assert.equal(
        invalidatedChallenge.consumed_at,
        null
      );

      assert.ok(invalidatedChallenge.invalidated_at);

      assert.equal(
        invalidatedChallenge.invalidation_reason,
        "MAXIMUM_ATTEMPTS_REACHED"
      );

      // Reset test-only rate-limit counters so the next request
      // reaches the challenge invalidation check while OTP is valid.
      sqlite.prepare(`
        DELETE FROM registration_email_otp_rate_limits
      `).run();

      // OTP yang betul juga mesti ditolak selepas lima kegagalan.
      await assert.rejects(
        () => confirmRegistrationEmailOtp({
          db,
          caseId: caseA,
          otp: correctOtp,
          clientIp: "203.0.113.11",
          otpHmacSecret: IDENTITY_SECRET,
          rateLimitHmacSecret: IDENTITY_SECRET,
          journeyAccessHmacSecret: IDENTITY_SECRET,
          requestId: "correct-otp-after-lockout",
          now: verificationNow
        }),
        error =>
          error.code === "REGISTRATION_OTP_NOT_VALID"
      );

      const finalChallenge = sqlite.prepare(`
        SELECT
          attempt_count,
          consumed_at,
          invalidated_at,
          invalidation_reason
        FROM registration_email_otp_challenges
        WHERE challenge_id = ?
      `).get(challengeId);

      assert.equal(finalChallenge.attempt_count, 5);
      assert.equal(finalChallenge.consumed_at, null);
      assert.ok(finalChallenge.invalidated_at);

      const claim = sqlite.prepare(`
        SELECT claim_status
        FROM identity_claims
        WHERE claim_id = ?
      `).get(claimId);

      assert.equal(claim.claim_status, "RESERVED");

      const verificationCount = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM identity_verifications
        WHERE claim_id = ?
      `).get(claimId);

      assert.equal(verificationCount.total, 0);
    } finally {
      fixture.sqlite.close();
    }
  }
);


test(
  "Concurrent OTP confirmations create only one journey access token",
  async () => {
    const fixture = await createFixture();

    try {
      const {
        sqlite,
        db,
        caseA,
        claimId,
        baseTime
      } = fixture;

      const otp = "482731";
      const challengeId = "concurrent-otp-challenge";

      const issuedAt = new Date(baseTime);
      const expiresAt = new Date(
        baseTime + 5 * 60 * 1000
      );

      const verificationNow = new Date(
        baseTime + 60 * 1000
      );

      const otpDigest = await createOtpDigest(
        otp,
        IDENTITY_SECRET
      );

      sqlite.prepare(`
        INSERT INTO registration_email_otp_challenges (
          challenge_id,
          case_id,
          claim_id,
          otp_digest,
          issued_at,
          expires_at,
          resend_after,
          attempt_count,
          delivery_status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'SENT')
      `).run(
        challengeId,
        caseA,
        claimId,
        otpDigest,
        issuedAt.toISOString(),
        expiresAt.toISOString(),
        new Date(
          baseTime + 60 * 1000
        ).toISOString()
      );

      const confirm = (clientIp, requestId) =>
        confirmRegistrationEmailOtp({
          db,
          caseId: caseA,
          otp,
          clientIp,
          otpHmacSecret: IDENTITY_SECRET,
          rateLimitHmacSecret: IDENTITY_SECRET,
          journeyAccessHmacSecret: IDENTITY_SECRET,
          requestId,
          now: verificationNow
        });

      const results = await Promise.allSettled([
        confirm("203.0.113.21", "concurrent-request-1"),
        confirm("203.0.113.22", "concurrent-request-2")
      ]);

      const successful = results.filter(
        result => result.status === "fulfilled"
      );

      const rejected = results.filter(
        result => result.status === "rejected"
      );

      assert.equal(successful.length, 1);
      assert.equal(rejected.length, 1);

      const tokens = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM registration_journey_access_tokens
        WHERE case_id = ?
      `).get(caseA);

      assert.equal(tokens.total, 1);

      const verifications = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM identity_verifications
        WHERE claim_id = ?
          AND verification_status = 'SUCCESS'
      `).get(claimId);

      assert.equal(verifications.total, 1);

      const challenge = sqlite.prepare(`
        SELECT
          consumed_at,
          consumed_request_id
        FROM registration_email_otp_challenges
        WHERE challenge_id = ?
      `).get(challengeId);

      assert.ok(challenge.consumed_at);
      assert.ok(challenge.consumed_request_id);

      assert.ok(
        results.some(
          result =>
            result.status === "fulfilled" &&
            result.value.journeyAccessToken
        )
      );
    } finally {
      fixture.sqlite.close();
    }
  }
);

test(
  "Expired email reservation cannot be verified even when OTP remains valid",
  async () => {
    const fixture = await createFixture();

    try {
      const {
        sqlite,
        db,
        caseA,
        claimId,
        baseTime
      } = fixture;

      const otp = "482731";
      const challengeId = "expired-reservation-otp-challenge";

      // Claim tamat pada minit ke-10.
      // OTP dikeluarkan pada minit ke-9.
      const issuedAt = new Date(
        baseTime + 9 * 60 * 1000
      );

      const expiresAt = new Date(
        baseTime + 14 * 60 * 1000
      );

      // Pengesahan dibuat selepas claim tamat,
      // tetapi OTP masih belum tamat.
      const verificationNow = new Date(
        baseTime + 11 * 60 * 1000
      );

      const otpDigest = await createOtpDigest(
        otp,
        IDENTITY_SECRET
      );

      sqlite.prepare(`
        INSERT INTO registration_email_otp_challenges (
          challenge_id,
          case_id,
          claim_id,
          otp_digest,
          issued_at,
          expires_at,
          resend_after,
          attempt_count,
          delivery_status
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, 0, 'SENT')
      `).run(
        challengeId,
        caseA,
        claimId,
        otpDigest,
        issuedAt.toISOString(),
        expiresAt.toISOString(),
        new Date(
          issuedAt.getTime() + 60 * 1000
        ).toISOString()
      );

      await assert.rejects(
        () => confirmRegistrationEmailOtp({
          db,
          caseId: caseA,
          otp,
          clientIp: "203.0.113.30",
          otpHmacSecret: IDENTITY_SECRET,
          rateLimitHmacSecret: IDENTITY_SECRET,
          journeyAccessHmacSecret: IDENTITY_SECRET,
          requestId: "expired-reservation-confirmation",
          now: verificationNow
        }),
        error =>
          error.code === "REGISTRATION_OTP_VERIFICATION_CONFLICT"
      );

      const challenge = sqlite.prepare(`
        SELECT consumed_at, consumed_request_id
        FROM registration_email_otp_challenges
        WHERE challenge_id = ?
      `).get(challengeId);

      assert.equal(challenge.consumed_at, null);
      assert.equal(challenge.consumed_request_id, null);

      const claim = sqlite.prepare(`
        SELECT claim_status
        FROM identity_claims
        WHERE claim_id = ?
      `).get(claimId);

      assert.equal(claim.claim_status, "RESERVED");

      const verifications = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM identity_verifications
        WHERE claim_id = ?
      `).get(claimId);

      assert.equal(verifications.total, 0);

      const tokens = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM registration_journey_access_tokens
        WHERE case_id = ?
      `).get(caseA);

      assert.equal(tokens.total, 0);

      const registration = sqlite.prepare(`
        SELECT registration_status
        FROM registration_cases
        WHERE case_id = ?
      `).get(caseA);

      assert.equal(
        registration.registration_status,
        "EMAIL_VERIFICATION_PENDING"
      );
    } finally {
      fixture.sqlite.close();
    }
  }
);

