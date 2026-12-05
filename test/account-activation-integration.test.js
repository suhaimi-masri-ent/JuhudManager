
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import {
  requestAccountActivation,
  confirmAccountActivation
} from "../src/security/account-activation.js";

import {
  createLoginEmailFingerprints
} from "../src/security/identity-fingerprint.js";

import {
  verifyPassword
} from "../src/security/password-hasher.js";

const NOW = new Date("2099-01-01T12:00:00.000Z");
const EMAIL = "applicant@example.test";
const PASSWORD = "KataLaluanBaruYangSelamat123!";
const IDENTITY_SECRET = "identity-fingerprint-secret-for-integration";
const TOKEN_SECRET = "account-activation-token-secret-integration";
const RATE_SECRET = "account-activation-rate-limit-secret-integration";

const KEY_RING = { V1: IDENTITY_SECRET };

const migrations = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0004_identity_registry.sql",
  "0005_case_identity_links.sql",
  "0007_account_linking.sql",
  "0008_audit_and_idempotency.sql",
  "0009_user_authentication.sql",
  "0015_registration_lifecycle_foundation.sql",
  "0019_registration_email_otp.sql",
  "0020_account_activation.sql",
  "0025_method_b_contact_email_activation.sql",
  "0026_method_b_applicant_access_tokens.sql"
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

async function createFixture({
  registrationMethod = "METHOD_A",
  linkPurpose = "PRIMARY_IDENTITY"
} = {}) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");

  for (const migration of migrations) {
    sqlite.exec(migration);
  }

  const db = new SQLiteD1(sqlite);
  const individualId = "individual-activation-test";
  const caseId = "case-activation-test";
  const claimId = "claim-activation-test";
  const fingerprintId = "fingerprint-activation-test";
  const identityLinkId = "identity-link-activation-test";

  sqlite.prepare(`
    INSERT INTO individuals (
      individual_id,
      individual_status,
      created_by,
      updated_by
    )
    VALUES (?, 'ACTIVE', 'test', 'test')
  `).run(individualId);

  sqlite.prepare(`
    INSERT INTO registration_cases (
      case_id,
      individual_id,
      registration_status,
      submitted_at,
      reviewed_at,
      created_by,
      updated_by
    )
    VALUES (?, ?, 'APPROVED', ?, ?, 'test', 'test')
  `).run(
    caseId,
    individualId,
    NOW.toISOString(),
    NOW.toISOString()
  );

  sqlite.prepare(`
    INSERT INTO registration_case_profiles (
      case_id,
      registration_method,
      issuing_country_code,
      workflow_stage
    )
    VALUES (?, ?, ?, 'APPROVED')
  `).run(
    caseId,
    registrationMethod,
    registrationMethod === "METHOD_B" ? "MY" : null
  );

  if (registrationMethod === "METHOD_B") {
    sqlite.prepare(`
      INSERT INTO method_b_applicant_access_tokens (
        case_id,
        token_digest,
        issued_at
      )
      VALUES (?, ?, ?)
    `).run(
      caseId,
      "a".repeat(64),
      NOW.toISOString()
    );
  }
  
  sqlite.prepare(`
    INSERT INTO identity_claims (
      claim_id,
      individual_id,
      identity_type,
      issuer_scope,
      claim_status,
      verified_at,
      created_by,
      updated_by
    )
    VALUES (?, ?, 'LOGIN_EMAIL', 'GLOBAL', 'VERIFIED', ?, 'test', 'test')
  `).run(claimId, individualId, NOW.toISOString());

  const fingerprints = await createLoginEmailFingerprints(
    EMAIL,
    KEY_RING,
    { issuerScope: "GLOBAL" }
  );

  for (const fingerprint of fingerprints) {
    sqlite.prepare(`
      INSERT INTO identity_fingerprints (
        fingerprint_id,
        claim_id,
        key_version,
        fingerprint,
        normalization_version,
        created_at
      )
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      fingerprintId,
      claimId,
      fingerprint.keyVersion,
      fingerprint.fingerprint,
      fingerprint.normalizationVersion,
      NOW.toISOString()
    );

    sqlite.prepare(`
      INSERT INTO identity_claim_slots (
        slot_id,
        claim_id,
        fingerprint_id,
        key_version,
        fingerprint,
        identity_type,
        issuer_scope,
        created_at
      )
      VALUES (?, ?, ?, ?, ?, 'LOGIN_EMAIL', 'GLOBAL', ?)
    `).run(
      `slot-${fingerprint.keyVersion}`,
      claimId,
      fingerprintId,
      fingerprint.keyVersion,
      fingerprint.fingerprint,
      NOW.toISOString()
    );
  }

  sqlite.prepare(`
    INSERT INTO identity_verifications (
      verification_id,
      claim_id,
      verification_method,
      verification_status,
      attempt_count,
      verified_by,
      created_at,
      completed_at
    )
    VALUES (?, ?, 'EMAIL_OTP', 'SUCCESS', 1, 'applicant', ?, ?)
  `).run(
    "verification-activation-test",
    claimId,
    NOW.toISOString(),
    NOW.toISOString()
  );

  sqlite.prepare(`
    INSERT INTO case_identity_claims (
      link_id,
      case_id,
      claim_id,
      individual_id,
      link_purpose,
      link_status,
      linked_at,
      created_by,
      updated_by,
      created_at,
      updated_at
    )
    VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, 'test', 'test', ?, ?)
  `).run(
    identityLinkId,
    caseId,
    claimId,
    individualId,
    linkPurpose,
    NOW.toISOString(),
    NOW.toISOString(),
    NOW.toISOString()
  );

  return {
    sqlite,
    db,
    individualId,
    caseId,
    claimId
  };
}

async function issueActivationLink(fixture, now = NOW) {
  let sentEmail = null;

  const result = await requestAccountActivation({
    db: fixture.db,
    caseId: fixture.caseId,
    email: EMAIL,
    clientIp: "192.0.2.10",
    keyRing: KEY_RING,
    tokenHmacSecret: TOKEN_SECRET,
    rateLimitHmacSecret: RATE_SECRET,
    baseUrl: "https://app.example.test/activate",
    requestId: "request-activation-test",
    now,
    sendEmail: async message => {
      sentEmail = message;
    }
  });

  assert.equal(result.success, true);
  assert.ok(sentEmail);
  assert.equal(sentEmail.to, EMAIL);

  const activationUrl = new URL(sentEmail.activationUrl);
  const token = activationUrl.searchParams.get("token");

  assert.match(
    token,
    /^[0-9a-f-]{36}\.[a-f0-9]{64}$/i
  );

  const stored = fixture.sqlite.prepare(`
    SELECT delivery_status, attempt_count, token_digest
    FROM account_activation_tokens
    WHERE case_id = ?
  `).get(fixture.caseId);

  assert.equal(stored.delivery_status, "SENT");
  assert.equal(stored.attempt_count, 0);
  assert.equal(stored.token_digest.length, 64);

  return token;
}

async function confirm(fixture, token, now = NOW) {
  return confirmAccountActivation({
    db: fixture.db,
    token,
    newPassword: PASSWORD,
    clientIp: "192.0.2.20",
    tokenHmacSecret: TOKEN_SECRET,
    rateLimitHmacSecret: RATE_SECRET,
    requestId: "request-confirmation-test",
    now
  });
}

test("Eligible applicant can activate an account and set their own password", async () => {
  const fixture = await createFixture();

  try {
    const token = await issueActivationLink(fixture);
    const result = await confirm(fixture, token);

    assert.equal(result.success, true);
    assert.equal(result.accountStatus, "ACTIVE");
    assert.equal(result.registrationStatus, "COMPLETED");

    const account = fixture.sqlite.prepare(`
      SELECT account_status
      FROM user_accounts
      WHERE user_id = ?
    `).get(result.userId);

    assert.equal(account.account_status, "ACTIVE");

    const credential = fixture.sqlite.prepare(`
      SELECT password_hash, hash_algorithm
      FROM user_credentials
      WHERE user_id = ?
    `).get(result.userId);

    assert.equal(credential.hash_algorithm, "ARGON2ID");
    assert.equal(
      await verifyPassword(PASSWORD, credential.password_hash),
      true
    );

    const individualLink = fixture.sqlite.prepare(`
      SELECT link_status
      FROM individual_account_links
      WHERE individual_id = ?
    `).get(fixture.individualId);

    assert.equal(individualLink.link_status, "ACTIVE");

    const caseLink = fixture.sqlite.prepare(`
      SELECT link_status
      FROM case_account_links
      WHERE case_id = ?
    `).get(fixture.caseId);

    assert.equal(caseLink.link_status, "ACTIVE");

    const receipt = fixture.sqlite.prepare(`
      SELECT token_id, user_id, case_id
      FROM account_activation_receipts
      WHERE user_id = ?
    `).get(result.userId);

    assert.ok(receipt);
    assert.equal(receipt.case_id, fixture.caseId);

    const caseState = fixture.sqlite.prepare(`
      SELECT c.registration_status, p.workflow_stage
      FROM registration_cases c
      JOIN registration_case_profiles p
        ON p.case_id = c.case_id
      WHERE c.case_id = ?
    `).get(fixture.caseId);

    assert.equal(caseState.registration_status, "COMPLETED");
    assert.equal(caseState.workflow_stage, "COMPLETED");

    const tokenState = fixture.sqlite.prepare(`
      SELECT consumed_at, attempt_count
      FROM account_activation_tokens
      WHERE token_id = ?
    `).get(receipt.token_id);

    assert.equal(tokenState.consumed_at, NOW.toISOString());
    assert.equal(tokenState.attempt_count, 0);

    const authEvent = fixture.sqlite.prepare(`
      SELECT event_type
      FROM user_auth_events
      WHERE user_id = ?
    `).get(result.userId);

    assert.equal(authEvent.event_type, "CREDENTIAL_CREATED");

    const audit = fixture.sqlite.prepare(`
      SELECT action, outcome
      FROM audit_events
      WHERE entity_id = ?
    `).get(result.userId);

    assert.equal(audit.action, "ACCOUNT_ACTIVATED");
    assert.equal(audit.outcome, "SUCCESS");
  } finally {
    fixture.sqlite.close();
  }
});

test("Method B applicant can activate using verified CONTACT email", async () => {
  const fixture = await createFixture({
    registrationMethod: "METHOD_B",
    linkPurpose: "CONTACT"
  });

  try {
    const token = await issueActivationLink(fixture);
    const result = await confirm(fixture, token);

    assert.equal(result.success, true);
    assert.equal(result.accountStatus, "ACTIVE");
    assert.equal(result.registrationStatus, "COMPLETED");

    const receipt = fixture.sqlite.prepare(`
      SELECT case_id, claim_id
      FROM account_activation_receipts
      WHERE case_id = ?
    `).get(fixture.caseId);

    assert.ok(receipt);
    assert.equal(receipt.case_id, fixture.caseId);
    assert.equal(receipt.claim_id, fixture.claimId);

    const contactLink = fixture.sqlite.prepare(`
      SELECT link_purpose, link_status
      FROM case_identity_claims
      WHERE case_id = ?
        AND claim_id = ?
    `).get(fixture.caseId, fixture.claimId);

    assert.equal(contactLink.link_purpose, "CONTACT");
    assert.equal(contactLink.link_status, "ACTIVE");

    const profile = fixture.sqlite.prepare(`
      SELECT registration_method, workflow_stage
      FROM registration_case_profiles
      WHERE case_id = ?
    `).get(fixture.caseId);

    assert.equal(profile.registration_method, "METHOD_B");
    assert.equal(profile.workflow_stage, "COMPLETED");
    const applicantAccess = fixture.sqlite.prepare(`
      SELECT revoked_at, revocation_reason
      FROM method_b_applicant_access_tokens
      WHERE case_id = ?
    `).get(fixture.caseId);

    assert.ok(applicantAccess.revoked_at);
    assert.equal(
      applicantAccess.revocation_reason,
      "ACCOUNT_ACTIVATED"
    );    
  } finally {
    fixture.sqlite.close();
  }
});

test("Five incorrect token secrets revoke the activation token", async () => {
  const fixture = await createFixture();

  try {
    const token = await issueActivationLink(fixture);
    const [tokenId, actualSecret] = token.split(".");

    const wrongSecret =
      actualSecret[0] === "a" ? "b" : "a";

    const wrongToken =
      `${tokenId}.${wrongSecret.repeat(64)}`;

    for (let attempt = 1; attempt <= 5; attempt++) {
      await assert.rejects(
        () => confirm(fixture, wrongToken),
        error =>
          error.code === "ACCOUNT_ACTIVATION_TOKEN_NOT_VALID"
      );
    }

    const tokenState = fixture.sqlite.prepare(`
      SELECT attempt_count, revoked_at, revocation_reason
      FROM account_activation_tokens
      WHERE token_id = ?
    `).get(tokenId);

    assert.equal(tokenState.attempt_count, 5);
    assert.ok(tokenState.revoked_at);
    assert.equal(
      tokenState.revocation_reason,
      "MAX_ATTEMPTS_EXCEEDED"
    );

    await assert.rejects(
      () => confirm(fixture, token),
      error =>
        error.code === "ACCOUNT_ACTIVATION_TOKEN_NOT_VALID"
    );
  } finally {
    fixture.sqlite.close();
  }
});

test("An expired activation token cannot activate an account", async () => {
  const fixture = await createFixture();

  try {
    const token = await issueActivationLink(fixture);
    const expiredAt = new Date(
      NOW.getTime() + 30 * 60 * 1000 + 1
    );

    await assert.rejects(
      () => confirm(fixture, token, expiredAt),
      error =>
        error.code === "ACCOUNT_ACTIVATION_TOKEN_NOT_VALID"
    );

    const accounts = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM user_accounts
    `).get();

    const tokenState = fixture.sqlite.prepare(`
      SELECT consumed_at, attempt_count
      FROM account_activation_tokens
    `).get();

    assert.equal(accounts.total, 0);
    assert.equal(tokenState.consumed_at, null);
    assert.equal(tokenState.attempt_count, 0);
  } finally {
    fixture.sqlite.close();
  }
});

test("An activation link cannot be resent before 60 seconds", async () => {
  const fixture = await createFixture();

  try {
    await issueActivationLink(fixture);

    const tooEarly = new Date(
      NOW.getTime() + 59 * 1000
    );

    await assert.rejects(
      () => issueActivationLink(fixture, tooEarly),
      error =>
        error.code === "ACCOUNT_ACTIVATION_RESEND_TOO_SOON"
    );

    const tokens = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM account_activation_tokens
    `).get();

    assert.equal(tokens.total, 1);
  } finally {
    fixture.sqlite.close();
  }
});

test("A new activation link replaces the previous link after 60 seconds", async () => {
  const fixture = await createFixture();

  try {
    const oldToken = await issueActivationLink(fixture);

    const resendAt = new Date(
      NOW.getTime() + 60 * 1000
    );

    const newToken = await issueActivationLink(
      fixture,
      resendAt
    );

    assert.notEqual(newToken, oldToken);

    await assert.rejects(
      () => confirm(fixture, oldToken, resendAt),
      error =>
        error.code === "ACCOUNT_ACTIVATION_TOKEN_NOT_VALID"
    );

    const result = await confirm(
      fixture,
      newToken,
      resendAt
    );

    assert.equal(result.success, true);

    const tokens = fixture.sqlite.prepare(`
      SELECT revocation_reason, consumed_at
      FROM account_activation_tokens
      ORDER BY issued_at ASC
    `).all();

    assert.equal(
      tokens[0].revocation_reason,
      "REPLACED_BY_NEW_REQUEST"
    );
    assert.ok(tokens[0].revocation_reason);
    assert.ok(tokens[1].consumed_at);
  } finally {
    fixture.sqlite.close();
  }
});

test("An activation token cannot be used twice", async () => {
  const fixture = await createFixture();

  try {
    const token = await issueActivationLink(fixture);

    await confirm(fixture, token);

    await assert.rejects(
      () => confirm(fixture, token),
      error => error.code === "ACCOUNT_ACTIVATION_TOKEN_NOT_VALID"
    );

    const receipts = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM account_activation_receipts
    `).get();

    const accounts = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM user_accounts
    `).get();

    assert.equal(receipts.total, 1);
    assert.equal(accounts.total, 1);
  } finally {
    fixture.sqlite.close();
  }
});

test("A failed account-link event rolls back the complete activation transaction", async () => {
  const fixture = await createFixture();

  try {
    const token = await issueActivationLink(fixture);

    fixture.sqlite.exec(`
      CREATE TRIGGER test_force_activation_rollback
      BEFORE INSERT ON account_link_events
      BEGIN
        SELECT RAISE(ABORT, 'forced integration rollback');
      END;
    `);

    await assert.rejects(
      () => confirm(fixture, token),
      error => error.code === "ACCOUNT_ACTIVATION_CONFLICT"
    );

    const accounts = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM user_accounts
    `).get();

    const credentials = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM user_credentials
    `).get();

    const receipts = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM account_activation_receipts
    `).get();

    const individualLinks = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM individual_account_links
    `).get();

    const tokenState = fixture.sqlite.prepare(`
      SELECT consumed_at, attempt_count
      FROM account_activation_tokens
    `).get();

    const caseState = fixture.sqlite.prepare(`
      SELECT registration_status
      FROM registration_cases
      WHERE case_id = ?
    `).get(fixture.caseId);

    assert.equal(accounts.total, 0);
    assert.equal(credentials.total, 0);
    assert.equal(receipts.total, 0);
    assert.equal(individualLinks.total, 0);
    assert.equal(tokenState.consumed_at, null);
    assert.equal(tokenState.attempt_count, 0);
    assert.equal(caseState.registration_status, "APPROVED");
  } finally {
    fixture.sqlite.close();
  }
});

test("Failed activation email delivery revokes the token without creating an account", async () => {
  const fixture = await createFixture();

  try {
    await assert.rejects(
      () => requestAccountActivation({
        db: fixture.db,
        caseId: fixture.caseId,
        email: EMAIL,
        clientIp: "192.0.2.40",
        keyRing: KEY_RING,
        tokenHmacSecret: TOKEN_SECRET,
        rateLimitHmacSecret: RATE_SECRET,
        baseUrl: "https://app.example.test/activate",
        requestId: "request-activation-delivery-failure",
        now: NOW,
        sendEmail: async () => {
          throw new Error("Simulated Brevo delivery failure");
        }
      }),
      error =>
        error.code === "ACCOUNT_ACTIVATION_DELIVERY_FAILED"
    );

    const token = fixture.sqlite.prepare(`
      SELECT delivery_status, revoked_at, revocation_reason
      FROM account_activation_tokens
      WHERE case_id = ?
    `).get(fixture.caseId);

    assert.equal(token.delivery_status, "FAILED");
    assert.ok(token.revoked_at);
    assert.equal(
      token.revocation_reason,
      "EMAIL_DELIVERY_FAILED"
    );

    const accounts = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM user_accounts
    `).get();

    assert.equal(accounts.total, 0);
  } finally {
    fixture.sqlite.close();
  }
});

test("Applicant can request a new activation link after email delivery failure", async () => {
  const fixture = await createFixture();

  try {
    await assert.rejects(
      () => requestAccountActivation({
        db: fixture.db,
        caseId: fixture.caseId,
        email: EMAIL,
        clientIp: "192.0.2.41",
        keyRing: KEY_RING,
        tokenHmacSecret: TOKEN_SECRET,
        rateLimitHmacSecret: RATE_SECRET,
        baseUrl: "https://app.example.test/activate",
        now: NOW,
        sendEmail: async () => {
          throw new Error("Simulated delivery failure");
        }
      }),
      error =>
        error.code === "ACCOUNT_ACTIVATION_DELIVERY_FAILED"
    );

    const retryAt = new Date(NOW.getTime() + 1000);
    let sentEmail = null;

    const result = await requestAccountActivation({
      db: fixture.db,
      caseId: fixture.caseId,
      email: EMAIL,
      clientIp: "192.0.2.41",
      keyRing: KEY_RING,
      tokenHmacSecret: TOKEN_SECRET,
      rateLimitHmacSecret: RATE_SECRET,
      baseUrl: "https://app.example.test/activate",
      now: retryAt,
      sendEmail: async message => {
        sentEmail = message;
      }
    });

    assert.equal(result.success, true);
    assert.ok(sentEmail);

    const tokens = fixture.sqlite.prepare(`
      SELECT delivery_status, revocation_reason
      FROM account_activation_tokens
      WHERE case_id = ?
      ORDER BY issued_at ASC
    `).all(fixture.caseId);

    assert.equal(tokens.length, 2);
    assert.equal(tokens[0].delivery_status, "FAILED");
    assert.equal(
      tokens[0].revocation_reason,
      "EMAIL_DELIVERY_FAILED"
    );
    assert.equal(tokens[1].delivery_status, "SENT");
    assert.equal(tokens[1].revocation_reason, null);
  } finally {
    fixture.sqlite.close();
  }
});


test("More than three activation requests for the same email are rate limited", async () => {
  const fixture = await createFixture();

  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const result = await requestAccountActivation({
        db: fixture.db,
        caseId: fixture.caseId,
        email: EMAIL,
        clientIp: `192.0.2.${60 + attempt}`,
        keyRing: KEY_RING,
        tokenHmacSecret: TOKEN_SECRET,
        rateLimitHmacSecret: RATE_SECRET,
        baseUrl: "https://app.example.test/activate",
        now: new Date(NOW.getTime() + attempt * 60 * 1000),
        sendEmail: async () => {}
      });

      assert.equal(result.success, true);
    }

    await assert.rejects(
      () => requestAccountActivation({
        db: fixture.db,
        caseId: fixture.caseId,
        email: EMAIL,
        clientIp: "192.0.2.70",
        keyRing: KEY_RING,
        tokenHmacSecret: TOKEN_SECRET,
        rateLimitHmacSecret: RATE_SECRET,
        baseUrl: "https://app.example.test/activate",
        now: new Date(NOW.getTime() + 3 * 60 * 1000),
        sendEmail: async () => {}
      }),
      error =>
        error.code === "ACCOUNT_ACTIVATION_RATE_LIMITED"
    );

    const rate = fixture.sqlite.prepare(`
      SELECT request_count
      FROM account_activation_rate_limits
      WHERE scope_type = 'EMAIL'
    `).get();

    assert.equal(rate.request_count, 4);
  } finally {
    fixture.sqlite.close();
  }
});

test("More than ten activation requests from the same IP are rate limited", async () => {
  const fixture = await createFixture();

  try {
    for (let attempt = 0; attempt < 10; attempt++) {
      const result = await requestAccountActivation({
        db: fixture.db,
        caseId: fixture.caseId,
        email: `different-${attempt}@example.test`,
        clientIp: "192.0.2.80",
        keyRing: KEY_RING,
        tokenHmacSecret: TOKEN_SECRET,
        rateLimitHmacSecret: RATE_SECRET,
        baseUrl: "https://app.example.test/activate",
        now: NOW,
        sendEmail: async () => {
          assert.fail("No email should be sent for an unverified address.");
        }
      });

      assert.equal(result.success, true);
    }

    await assert.rejects(
      () => requestAccountActivation({
        db: fixture.db,
        caseId: fixture.caseId,
        email: "another-address@example.test",
        clientIp: "192.0.2.80",
        keyRing: KEY_RING,
        tokenHmacSecret: TOKEN_SECRET,
        rateLimitHmacSecret: RATE_SECRET,
        baseUrl: "https://app.example.test/activate",
        now: NOW,
        sendEmail: async () => {}
      }),
      error =>
        error.code === "ACCOUNT_ACTIVATION_RATE_LIMITED"
    );

    const rate = fixture.sqlite.prepare(`
      SELECT request_count
      FROM account_activation_rate_limits
      WHERE scope_type = 'REQUEST_IP'
    `).get();

    assert.equal(rate.request_count, 11);
  } finally {
    fixture.sqlite.close();
  }
});

test("More than twenty activation confirmation attempts from the same IP are rate limited", async () => {
  const fixture = await createFixture();

  try {
    const token = await issueActivationLink(fixture);
    const [tokenId, actualSecret] = token.split(".");

    const wrongSecret =
      actualSecret[0] === "a" ? "b" : "a";

    const wrongToken =
      `${tokenId}.${wrongSecret.repeat(64)}`;

    for (let attempt = 0; attempt < 20; attempt++) {
      await assert.rejects(
        () => confirm(fixture, wrongToken),
        error =>
          error.code === "ACCOUNT_ACTIVATION_TOKEN_NOT_VALID"
      );
    }

    await assert.rejects(
      () => confirm(fixture, wrongToken),
      error =>
        error.code === "ACCOUNT_ACTIVATION_RATE_LIMITED"
    );

    const rate = fixture.sqlite.prepare(`
      SELECT request_count
      FROM account_activation_rate_limits
      WHERE scope_type = 'CONFIRMATION_IP'
    `).get();

    assert.equal(rate.request_count, 21);
  } finally {
    fixture.sqlite.close();
  }
});


test("Concurrent activation attempts create exactly one account", async () => {
  const fixture = await createFixture();

  try {
    const token = await issueActivationLink(fixture);

    const results = await Promise.allSettled([
      confirm(fixture, token),
      confirm(fixture, token)
    ]);

    const successful = results.filter(
      result => result.status === "fulfilled"
    );

    const failed = results.filter(
      result => result.status === "rejected"
    );

    assert.equal(successful.length, 1);
    assert.equal(failed.length, 1);

    const accounts = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM user_accounts
    `).get();

    const credentials = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM user_credentials
    `).get();

    const receipts = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM account_activation_receipts
    `).get();

    const links = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM individual_account_links
      WHERE individual_id = ?
        AND link_status = 'ACTIVE'
    `).get(fixture.individualId);

    assert.equal(accounts.total, 1);
    assert.equal(credentials.total, 1);
    assert.equal(receipts.total, 1);
    assert.equal(links.total, 1);
  } finally {
    fixture.sqlite.close();
  }
});

test("Activation is rejected when registration is no longer approved", async () => {
  const fixture = await createFixture();

  try {
    const token = await issueActivationLink(fixture);

    fixture.sqlite.prepare(`
      UPDATE registration_cases
      SET registration_status = 'CANCELLED'
      WHERE case_id = ?
    `).run(fixture.caseId);

    await assert.rejects(
      () => confirm(fixture, token),
      error =>
        error.code === "ACCOUNT_ACTIVATION_CONFLICT"
    );

    const accounts = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM user_accounts
    `).get();

    const receipts = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM account_activation_receipts
    `).get();

    assert.equal(accounts.total, 0);
    assert.equal(receipts.total, 0);
  } finally {
    fixture.sqlite.close();
  }
});

test("Activation is rejected when verified email identity is revoked", async () => {
  const fixture = await createFixture();

  try {
    const token = await issueActivationLink(fixture);

    fixture.sqlite.prepare(`
      UPDATE identity_claims
      SET claim_status = 'REVOKED'
      WHERE claim_id = ?
    `).run(fixture.claimId);

    await assert.rejects(
      () => confirm(fixture, token),
      error =>
        error.code === "ACCOUNT_ACTIVATION_CONFLICT"
    );

    const accounts = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM user_accounts
    `).get();

    const receipts = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM account_activation_receipts
    `).get();

    assert.equal(accounts.total, 0);
    assert.equal(receipts.total, 0);
  } finally {
    fixture.sqlite.close();
  }
});

test("Activation token and receipt history cannot be modified or deleted", async () => {
  const fixture = await createFixture();

  try {
    const token = await issueActivationLink(fixture);
    const result = await confirm(fixture, token);

    const receipt = fixture.sqlite.prepare(`
      SELECT token_id
      FROM account_activation_receipts
      WHERE user_id = ?
    `).get(result.userId);

    assert.ok(receipt);

    assert.throws(() => {
      fixture.sqlite.prepare(`
        UPDATE account_activation_tokens
        SET token_digest = ?
        WHERE token_id = ?
      `).run("a".repeat(64), receipt.token_id);
    }, /immutable/);

    assert.throws(() => {
      fixture.sqlite.prepare(`
        DELETE FROM account_activation_tokens
        WHERE token_id = ?
      `).run(receipt.token_id);
    }, /cannot be deleted/);

    assert.throws(() => {
      fixture.sqlite.prepare(`
        UPDATE account_activation_receipts
        SET actor_id = 'tampered'
        WHERE token_id = ?
      `).run(receipt.token_id);
    }, /immutable/);

    assert.throws(() => {
      fixture.sqlite.prepare(`
        DELETE FROM account_activation_receipts
        WHERE token_id = ?
      `).run(receipt.token_id);
    }, /cannot be deleted/);

    const receipts = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM account_activation_receipts
    `).get();

    assert.equal(receipts.total, 1);
  } finally {
    fixture.sqlite.close();
  }
});


test("An incorrect email does not issue an activation token", async () => {
  const fixture = await createFixture();

  try {
    const result = await requestAccountActivation({
      db: fixture.db,
      caseId: fixture.caseId,
      email: "someone-else@example.test",
      clientIp: "192.0.2.30",
      keyRing: KEY_RING,
      tokenHmacSecret: TOKEN_SECRET,
      rateLimitHmacSecret: RATE_SECRET,
      baseUrl: "https://app.example.test/activate",
      now: NOW,
      sendEmail: async () => {
        assert.fail("No email should be sent for a non-matching identity.");
      }
    });

    assert.equal(result.success, true);

    const tokens = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM account_activation_tokens
    `).get();

    assert.equal(tokens.total, 0);
  } finally {
    fixture.sqlite.close();
  }
});
