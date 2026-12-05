import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import {
  requestSuperAdminBootstrapOtp,
  completeSuperAdminBootstrap
} from "../src/security/super-admin-bootstrap.js";

const NOW = new Date("2026-12-06T00:00:00.000Z");

const OTP_SECRET =
  "super-admin-bootstrap-otp-secret-at-least-32-bytes";

const RATE_SECRET =
  "super-admin-bootstrap-rate-secret-at-least-32-bytes";

const IDENTITY_SECRET =
  "super-admin-bootstrap-identity-secret-at-least-32-bytes";

const KEY_RING = {
  V1: IDENTITY_SECRET
};

const PASSWORD = "OwnerPasswordSecure2026!";

const migrations = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0004_identity_registry.sql",
  "0005_case_identity_links.sql",
  "0007_account_linking.sql",
  "0008_audit_and_idempotency.sql",
  "0009_user_authentication.sql",
  "0016_admin_role_assignments.sql",
  "0027_super_admin_bootstrap_otp.sql"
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
        const result = this.sqlite
          .prepare(statement.sql)
          .run(...statement.values);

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

  return {
    sqlite,
    db: new SQLiteD1(sqlite)
  };
}

function bootstrapRequest(fixture, {
  now = NOW,
  sendEmail,
  clientIp = "203.0.113.10",
  requestId = "bootstrap-request"
} = {}) {
  return requestSuperAdminBootstrapOtp({
    db: fixture.db,
    clientIp,
    otpHmacSecret: OTP_SECRET,
    rateLimitHmacSecret: RATE_SECRET,
    identityKeyRing: KEY_RING,
    sendEmail,
    requestId,
    now
  });
}

function bootstrapComplete(fixture, {
  challengeId,
  otp,
  password = PASSWORD,
  now = new Date(NOW.getTime() + 60_000),
  requestId = "bootstrap-complete"
}) {
  return completeSuperAdminBootstrap({
    db: fixture.db,
    challengeId,
    otp,
    password,
    otpHmacSecret: OTP_SECRET,
    rateLimitHmacSecret: RATE_SECRET,
    identityKeyRing: KEY_RING,
    requestId,
    now
  });
}

async function issueOtp(fixture, {
  now = NOW,
  requestId = "issue-otp"
} = {}) {
  let deliveredOtp = null;

  const result = await bootstrapRequest(fixture, {
    now,
    requestId,
    sendEmail: async ({ to, otp }) => {
      assert.equal(to, "al.masri.ent@gmail.com");
      deliveredOtp = otp;
    }
  });

  return {
    result,
    otp: deliveredOtp
  };
}

test(
  "Bootstrap OTP request creates a sent challenge and returns its ID",
  async () => {
    const fixture = await createFixture();

    try {
      const { sqlite } = fixture;

      const { result, otp } = await issueOtp(fixture);

      assert.equal(result.success, true);
      assert.ok(result.challengeId);
      assert.equal(result.expiresInMinutes, 5);
      assert.equal(result.resendAfterSeconds, 60);

      assert.match(otp, /^\d{6}$/);

      const challenge = sqlite.prepare(`
        SELECT
          challenge_id,
          otp_digest,
          delivery_status,
          attempt_count,
          consumed_at,
          invalidated_at
        FROM super_admin_bootstrap_otp_challenges
        WHERE challenge_id = ?
      `).get(result.challengeId);

      assert.ok(challenge);
      assert.equal(challenge.delivery_status, "SENT");
      assert.equal(challenge.attempt_count, 0);
      assert.equal(challenge.consumed_at, null);
      assert.equal(challenge.invalidated_at, null);

      assert.equal(challenge.otp_digest.length, 64);
      assert.notEqual(challenge.otp_digest, otp);

      const audit = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM audit_events
        WHERE action = 'SUPER_ADMIN_BOOTSTRAP_OTP_SENT'
      `).get();

      assert.equal(audit.total, 1);
    } finally {
      fixture.sqlite.close();
    }
  }
);

test(
  "Bootstrap OTP cannot be resent before 60 seconds",
  async () => {
    const fixture = await createFixture();

    try {
      const first = await issueOtp(fixture);

      await assert.rejects(
        () => bootstrapRequest(fixture, {
          now: new Date(NOW.getTime() + 30_000),
          requestId: "too-early-resend",
          sendEmail: async () => {
            assert.fail("Email must not be sent");
          }
        }),
        error =>
          error.code ===
          "SUPER_ADMIN_BOOTSTRAP_RESEND_TOO_SOON"
      );

      const second = await issueOtp(fixture, {
        now: new Date(NOW.getTime() + 61_000),
        requestId: "valid-resend"
      });

      assert.notEqual(
        first.result.challengeId,
        second.result.challengeId
      );

      const oldChallenge = fixture.sqlite.prepare(`
        SELECT invalidated_at, invalidation_reason
        FROM super_admin_bootstrap_otp_challenges
        WHERE challenge_id = ?
      `).get(first.result.challengeId);

      assert.ok(oldChallenge.invalidated_at);
      assert.equal(
        oldChallenge.invalidation_reason,
        "REPLACED_BY_NEW_REQUEST"
      );

      const activeChallenges = fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM super_admin_bootstrap_otp_challenges
        WHERE consumed_at IS NULL
          AND invalidated_at IS NULL
          AND delivery_status IN ('PENDING', 'SENT')
      `).get();

      assert.equal(activeChallenges.total, 1);
    } finally {
      fixture.sqlite.close();
    }
  }
);

test(
  "Failed email delivery invalidates the pending OTP",
  async () => {
    const fixture = await createFixture();

    try {
      await assert.rejects(
        () => bootstrapRequest(fixture, {
          sendEmail: async () => {
            throw new Error("Simulated email failure");
          }
        }),
        error =>
          error.code ===
          "SUPER_ADMIN_BOOTSTRAP_EMAIL_FAILED"
      );

      const challenge = fixture.sqlite.prepare(`
        SELECT
          delivery_status,
          invalidated_at,
          invalidation_reason
        FROM super_admin_bootstrap_otp_challenges
      `).get();

      assert.equal(challenge.delivery_status, "FAILED");
      assert.ok(challenge.invalidated_at);
      assert.equal(
        challenge.invalidation_reason,
        "EMAIL_DELIVERY_FAILED"
      );

      const audit = fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM audit_events
        WHERE action =
          'SUPER_ADMIN_BOOTSTRAP_OTP_DELIVERY_FAILED'
      `).get();

      assert.equal(audit.total, 1);
    } finally {
      fixture.sqlite.close();
    }
  }
);

test(
  "Five incorrect OTP attempts permanently invalidate the challenge",
  async () => {
    const fixture = await createFixture();

    try {
      const { result, otp } = await issueOtp(fixture);
      const wrongOtp = otp === "111111" ? "111112" : "111111";

      for (let attempt = 1; attempt <= 5; attempt += 1) {
        await assert.rejects(
          () => bootstrapComplete(fixture, {
            challengeId: result.challengeId,
            otp: wrongOtp,
            requestId: `wrong-otp-${attempt}`
          }),
          error =>
            error.code ===
            "SUPER_ADMIN_BOOTSTRAP_OTP_INVALID"
        );
      }

      const challenge = fixture.sqlite.prepare(`
        SELECT
          attempt_count,
          invalidated_at,
          invalidation_reason,
          consumed_at
        FROM super_admin_bootstrap_otp_challenges
        WHERE challenge_id = ?
      `).get(result.challengeId);

      assert.equal(challenge.attempt_count, 5);
      assert.ok(challenge.invalidated_at);
      assert.equal(
        challenge.invalidation_reason,
        "MAXIMUM_ATTEMPTS_REACHED"
      );
      assert.equal(challenge.consumed_at, null);

      await assert.rejects(
        () => bootstrapComplete(fixture, {
          challengeId: result.challengeId,
          otp: "111111",
          requestId: "sixth-attempt"
        }),
        error =>
          error.code ===
          "SUPER_ADMIN_BOOTSTRAP_OTP_EXPIRED"
      );
    } finally {
      fixture.sqlite.close();
    }
  }
);

test(
  "Expired OTP cannot create the first Super Admin account",
  async () => {
    const fixture = await createFixture();

    try {
      const { result, otp } = await issueOtp(fixture);

      await assert.rejects(
        () => bootstrapComplete(fixture, {
          challengeId: result.challengeId,
          otp,
          now: new Date(NOW.getTime() + 6 * 60_000)
        }),
        error =>
          error.code ===
          "SUPER_ADMIN_BOOTSTRAP_OTP_EXPIRED"
      );

      const accounts = fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM user_accounts
      `).get();

      assert.equal(accounts.total, 0);

      const state = fixture.sqlite.prepare(`
        SELECT bootstrap_status
        FROM super_admin_bootstrap_state
        WHERE singleton_id = 1
      `).get();

      assert.equal(state.bootstrap_status, "AVAILABLE");
    } finally {
      fixture.sqlite.close();
    }
  }
);

test(
  "Successful OTP verification creates the first Super Admin account",
  async () => {
    const fixture = await createFixture();

    try {
      const { result, otp } = await issueOtp(fixture);

      const completed = await bootstrapComplete(fixture, {
        challengeId: result.challengeId,
        otp,
        requestId: "successful-owner-bootstrap"
      });

      assert.equal(completed.success, true);
      assert.equal(
        completed.email,
        "al.masri.ent@gmail.com"
      );
      assert.equal(completed.role, "SUPER_ADMIN");
      assert.equal(completed.scope, "GLOBAL");
      assert.equal(completed.accountStatus, "ACTIVE");

      const { sqlite } = fixture;

      const state = sqlite.prepare(`
        SELECT
          bootstrap_status,
          bootstrap_user_id,
          attempt_id,
          completed_at
        FROM super_admin_bootstrap_state
        WHERE singleton_id = 1
      `).get();

      assert.equal(state.bootstrap_status, "COMPLETED");
      assert.equal(state.bootstrap_user_id, completed.userId);
      assert.ok(state.attempt_id);
      assert.ok(state.completed_at);

      const account = sqlite.prepare(`
        SELECT account_status
        FROM user_accounts
        WHERE user_id = ?
      `).get(completed.userId);

      assert.equal(account.account_status, "ACTIVE");

      const credential = sqlite.prepare(`
        SELECT hash_algorithm, password_hash
        FROM user_credentials
        WHERE user_id = ?
      `).get(completed.userId);

      assert.equal(credential.hash_algorithm, "ARGON2ID");
      assert.ok(credential.password_hash);
      assert.notEqual(credential.password_hash, PASSWORD);

      const role = sqlite.prepare(`
        SELECT
          role_code,
          scope_type,
          country_code,
          assignment_status
        FROM admin_role_assignments
        WHERE user_id = ?
      `).get(completed.userId);

      assert.equal(role.role_code, "SUPER_ADMIN");
      assert.equal(role.scope_type, "GLOBAL");
      assert.equal(role.country_code, null);
      assert.equal(role.assignment_status, "ACTIVE");

      const link = sqlite.prepare(`
        SELECT link_status
        FROM individual_account_links
        WHERE user_id = ?
      `).get(completed.userId);

      assert.equal(link.link_status, "ACTIVE");

      const claim = sqlite.prepare(`
        SELECT
          identity_type,
          issuer_scope,
          claim_status
        FROM identity_claims
        WHERE individual_id = (
          SELECT individual_id
          FROM individual_account_links
          WHERE user_id = ?
        )
      `).get(completed.userId);

      assert.equal(claim.identity_type, "LOGIN_EMAIL");
      assert.equal(claim.issuer_scope, "GLOBAL");
      assert.equal(claim.claim_status, "VERIFIED");

      const authEvent = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM user_auth_events
        WHERE user_id = ?
          AND event_type = 'CREDENTIAL_CREATED'
      `).get(completed.userId);

      assert.equal(authEvent.total, 1);

      const audit = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM audit_events
        WHERE action = 'SUPER_ADMIN_BOOTSTRAPPED'
          AND entity_id = ?
      `).get(completed.userId);

      assert.equal(audit.total, 1);

      const challenge = sqlite.prepare(`
        SELECT consumed_at, consumed_request_id
        FROM super_admin_bootstrap_otp_challenges
        WHERE challenge_id = ?
      `).get(result.challengeId);

      assert.ok(challenge.consumed_at);
      assert.equal(
        challenge.consumed_request_id,
        "successful-owner-bootstrap"
      );

      const totalAccounts = sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM user_accounts
      `).get();

      assert.equal(totalAccounts.total, 1);
    } finally {
      fixture.sqlite.close();
    }
  }
);

test(
  "Bootstrap cannot be repeated after successful activation",
  async () => {
    const fixture = await createFixture();

    try {
      const { result, otp } = await issueOtp(fixture);

      await bootstrapComplete(fixture, {
        challengeId: result.challengeId,
        otp
      });

      await assert.rejects(
        () => bootstrapRequest(fixture, {
          now: new Date(NOW.getTime() + 120_000),
          requestId: "second-bootstrap-request",
          sendEmail: async () => {
            assert.fail("Email must not be sent");
          }
        }),
        error =>
          error.code ===
          "SUPER_ADMIN_BOOTSTRAP_UNAVAILABLE"
      );

      const accounts = fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM user_accounts
      `).get();

      assert.equal(accounts.total, 1);
    } finally {
      fixture.sqlite.close();
    }
  }
);

test(
  "Concurrent bootstrap completion creates exactly one owner account",
  async () => {
    const fixture = await createFixture();

    try {
      const { result, otp } = await issueOtp(fixture);

      const complete = requestId =>
        bootstrapComplete(fixture, {
          challengeId: result.challengeId,
          otp,
          requestId
        });

      const results = await Promise.allSettled([
        complete("concurrent-bootstrap-1"),
        complete("concurrent-bootstrap-2")
      ]);

      const successful = results.filter(
        item => item.status === "fulfilled"
      );

      const rejected = results.filter(
        item => item.status === "rejected"
      );

      assert.equal(successful.length, 1);
      assert.equal(rejected.length, 1);

      const accounts = fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM user_accounts
      `).get();

      assert.equal(accounts.total, 1);

      const roles = fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM admin_role_assignments
        WHERE role_code = 'SUPER_ADMIN'
          AND assignment_status = 'ACTIVE'
      `).get();

      assert.equal(roles.total, 1);

      const state = fixture.sqlite.prepare(`
        SELECT bootstrap_status
        FROM super_admin_bootstrap_state
        WHERE singleton_id = 1
      `).get();

      assert.equal(state.bootstrap_status, "COMPLETED");
    } finally {
      fixture.sqlite.close();
    }
  }
);
