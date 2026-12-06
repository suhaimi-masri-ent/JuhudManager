
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { createRegistration } from "../src/security/registration-creation.js";
import {
  requestRegistrationEmailOtp,
  confirmRegistrationEmailOtp
} from "../src/security/registration-email-otp.js";
import {
  verifyMethodBIdentity
} from "../src/security/registration-identity-verification.js";
import {
  reviewRegistration
} from "../src/security/registration-review.js";
import {
  requestAccountActivation,
  confirmAccountActivation
} from "../src/security/account-activation.js";

const NOW = new Date("2099-01-01T12:00:00.000Z");

const EMAIL = "lifecycle-applicant@example.test";
const PASSWORD = "KataLaluanBaruYangSelamat123!";

const SESSION_SECRET =
  "registration-lifecycle-session-secret-for-tests";

const IDENTITY_SECRET =
  "registration-lifecycle-identity-secret-for-tests";

const CREATION_SECRET =
  "registration-lifecycle-creation-rate-secret";

const APPLICANT_ACCESS_SECRET =
  "registration-lifecycle-applicant-access-secret";

const OTP_SECRET =
  "registration-lifecycle-otp-secret-for-tests";

const OTP_RATE_SECRET =
  "registration-lifecycle-otp-rate-secret";

const ACTIVATION_SECRET =
  "registration-lifecycle-activation-token-secret";

const ACTIVATION_RATE_SECRET =
  "registration-lifecycle-activation-rate-secret";

const KEY_RING = {
  V1: IDENTITY_SECRET
};

const migrations = [
  "0001_core_foundation.sql",
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0004_identity_registry.sql",
  "0005_case_identity_links.sql",
  "0006_assistance_and_appeals.sql",
  "0007_account_linking.sql",
  "0008_audit_and_idempotency.sql",
  "0009_user_authentication.sql",
  "0010_password_reset_recovery.sql",
  "0011_password_reset_api_recovery.sql",
  "0012_password_reset_rate_limits.sql",
  "0013_password_reset_confirmation_rate_limits.sql",
  "0014_login_rate_limits.sql",
  "0015_registration_lifecycle_foundation.sql",
  "0016_admin_role_assignments.sql",
  "0017_case_event_super_admin_actor.sql",
  "0018_registration_notification_outbox.sql",
  "0019_registration_email_otp.sql",
  "0020_account_activation.sql",
  "0021_registration_journey_access.sql",
  "0022_registration_creation_rate_limits.sql",
  "0023_registration_email_contacts.sql",
  "0024_registration_notification_delivery.sql",
  "0025_method_b_contact_email_activation.sql",
  "0026_method_b_applicant_access_tokens.sql",
  "0027_super_admin_bootstrap_otp.sql"
].map(name =>
  readFileSync(
    new URL(`../migrations/${name}`, import.meta.url),
    "utf8"
  )
);

function tokenDigest(secret, purpose, value) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  ).then(key =>
    crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(
        `JUHUDMANAGER:${purpose}:${value}`
      )
    )
  ).then(signature =>
    Array.from(new Uint8Array(signature))
      .map(byte => byte.toString(16).padStart(2, "0"))
      .join("")
  );
}

class D1Statement {
  constructor(sqlite, sql) {
    this.sqlite = sqlite;
    this.sql = sql;
    this.values = [];
  }

  bind(...values) {
    this.values = values;
    return this;
  }

  async first() {
    return this.sqlite.prepare(this.sql)
      .get(...this.values) ?? null;
  }

  async all() {
    return {
      results: this.sqlite.prepare(this.sql)
        .all(...this.values)
    };
  }

  async run() {
    const result = this.sqlite.prepare(this.sql)
      .run(...this.values);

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

  const users = [
    {
      id: "lifecycle-super-admin",
      role: "SUPER_ADMIN",
      scope: "GLOBAL",
      country: null,
      assignment: "lifecycle-super-role",
      token: "lifecycle-super-admin-session-token-12345678901234567890"
    },
    {
      id: "lifecycle-country-admin",
      role: "ADMIN",
      scope: "COUNTRY",
      country: "MY",
      assignment: "lifecycle-country-role",
      token: "lifecycle-country-admin-session-token-12345678901234567890"
    }
  ];

  for (const user of users) {
    sqlite.prepare(`
      INSERT INTO user_accounts (
        user_id,
        account_status,
        created_by,
        updated_by
      )
      VALUES (?, 'ACTIVE', 'e2e-test', 'e2e-test')
    `).run(user.id);

    sqlite.prepare(`
      INSERT INTO user_credentials (
        credential_id,
        user_id,
        password_hash,
        hash_algorithm,
        hash_parameters_json,
        credential_version,
        created_by,
        updated_by
      )
      VALUES (?, ?, ?, 'ARGON2ID', '{}', 1, 'e2e-test', 'e2e-test')
    `).run(
      `credential-${user.id}`,
      user.id,
      "x".repeat(32)
    );

    sqlite.prepare(`
      INSERT INTO admin_role_assignments (
        assignment_id,
        user_id,
        role_code,
        scope_type,
        country_code,
        assignment_status,
        granted_by,
        granted_at
      )
      VALUES (?, ?, ?, ?, ?, 'ACTIVE', 'e2e-test', ?)
    `).run(
      user.assignment,
      user.id,
      user.role,
      user.scope,
      user.country,
      NOW.toISOString()
    );

    const hash = await tokenDigest(
      SESSION_SECRET,
      "SESSION_TOKEN",
      user.token
    );

    sqlite.prepare(`
      INSERT INTO user_sessions (
        session_id,
        user_id,
        token_hash,
        credential_version,
        created_at,
        last_seen_at,
        idle_expires_at,
        absolute_expires_at,
        created_by
      )
      VALUES (?, ?, ?, 1, ?, ?, ?, ?, 'e2e-test')
    `).run(
      `session-${user.id}`,
      user.id,
      hash,
      NOW.toISOString(),
      NOW.toISOString(),
      "2099-01-01T12:30:00.000Z",
      "2099-01-02T00:00:00.000Z"
    );
  }

  return {
    sqlite,
    db,
    superToken: users[0].token,
    adminToken: users[1].token
  };
}

function adminRequest(token) {
  return new Request("https://core.test", {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
}

async function createApplicant(db, method) {
  return createRegistration({
    db,
    registrationMethod: method,
    issuingCountryCode: method === "METHOD_B" ? "MY" : null,
    clientIp: "192.0.2.101",
    idempotencyKey: `lifecycle-e2e-${method}-request-0001`,
    rateLimitHmacSecret: CREATION_SECRET,
    applicantAccessTokenHmacSecret: APPLICANT_ACCESS_SECRET,
    requestId: `lifecycle-e2e-${method}`,
    now: NOW
  });
}

async function verifyApplicantEmail({
  db,
  caseId,
  applicantAccessToken = null
}) {
  let sentEmail = null;

  const request = await requestRegistrationEmailOtp({
    db,
    caseId,
    email: EMAIL,
    clientIp: "192.0.2.102",
    keyRing: KEY_RING,
    otpHmacSecret: OTP_SECRET,
    rateLimitHmacSecret: OTP_RATE_SECRET,
    applicantAccessToken,
    applicantAccessTokenHmacSecret: APPLICANT_ACCESS_SECRET,
    requestId: `otp-request-${caseId}`,
    now: NOW,
    sendEmail: async message => {
      sentEmail = message;
    }
  });

  assert.equal(request.success, true);
  assert.ok(sentEmail);
  assert.equal(sentEmail.to, EMAIL);
  assert.match(sentEmail.otp, /^\d{6}$/);

  const confirmation = await confirmRegistrationEmailOtp({
    db,
    caseId,
    otp: sentEmail.otp,
    clientIp: "192.0.2.103",
    otpHmacSecret: OTP_SECRET,
    rateLimitHmacSecret: OTP_RATE_SECRET,
    applicantAccessToken,
    applicantAccessTokenHmacSecret: APPLICANT_ACCESS_SECRET,
    journeyAccessHmacSecret: IDENTITY_SECRET,
    requestId: `otp-confirm-${caseId}`,
    now: NOW
  });

  assert.equal(confirmation.success, true);
  assert.equal(confirmation.emailStatus, "VERIFIED");

  return confirmation;
}

async function approveRegistration({
  db,
  caseId,
  token
}) {
  const result = await reviewRegistration({
    db,
    request: adminRequest(token),
    sessionTokenHmacSecret: SESSION_SECRET,
    caseId,
    decision: "APPROVED",
    requestId: `review-${caseId}`,
    now: NOW
  });

  assert.equal(result.success, true);
  assert.equal(result.decision, "APPROVED");
  assert.equal(result.registrationStatus, "APPROVED");
  assert.equal(result.workflowStage, "APPROVED");

  return result;
}

async function assertActivationBlocked({
  db,
  sqlite,
  caseId
}) {
  let sentEmail = null;

  const result = await requestAccountActivation({
    db,
    caseId,
    email: EMAIL,
    clientIp: "192.0.2.104",
    keyRing: KEY_RING,
    tokenHmacSecret: ACTIVATION_SECRET,
    rateLimitHmacSecret: ACTIVATION_RATE_SECRET,
    baseUrl: "https://app.example.test/activate",
    requestId: `activation-blocked-${caseId}`,
    now: NOW,
    sendEmail: async message => {
      sentEmail = message;
    }
  });

  assert.equal(result.success, true);
  assert.equal(sentEmail, null);

  const tokenCount = sqlite.prepare(`
    SELECT COUNT(*) AS total
    FROM account_activation_tokens
    WHERE case_id = ?
  `).get(caseId).total;

  assert.equal(tokenCount, 0);


  const accountLinkCount = sqlite.prepare(`
    SELECT COUNT(*) AS total
    FROM individual_account_links
    WHERE individual_id = (
      SELECT individual_id
      FROM registration_cases
      WHERE case_id = ?
    )
      AND link_status = 'ACTIVE'
  `).get(caseId).total;

  assert.equal(accountLinkCount, 0);
}

async function activateApplicant({
  db,
  sqlite,
  caseId
}) {
  let sentEmail = null;

  const request = await requestAccountActivation({
    db,
    caseId,
    email: EMAIL,
    clientIp: "192.0.2.105",
    keyRing: KEY_RING,
    tokenHmacSecret: ACTIVATION_SECRET,
    rateLimitHmacSecret: ACTIVATION_RATE_SECRET,
    baseUrl: "https://app.example.test/activate",
    requestId: `activation-request-${caseId}`,
    now: NOW,
    sendEmail: async message => {
      sentEmail = message;
    }
  });

  assert.equal(request.success, true);
  assert.ok(sentEmail);
  assert.equal(sentEmail.to, EMAIL);

  const activationUrl = new URL(sentEmail.activationUrl);
  const token = activationUrl.searchParams.get("token");

  assert.ok(token);

  const activation = await confirmAccountActivation({
    db,
    token,
    newPassword: PASSWORD,
    clientIp: "192.0.2.106",
    tokenHmacSecret: ACTIVATION_SECRET,
    rateLimitHmacSecret: ACTIVATION_RATE_SECRET,
    requestId: `activation-confirm-${caseId}`,
    now: NOW
  });

  assert.equal(activation.success, true);
  assert.equal(activation.accountStatus, "ACTIVE");
  assert.equal(activation.registrationStatus, "COMPLETED");

  const account = sqlite.prepare(`
    SELECT account_status
    FROM user_accounts
    WHERE user_id = ?
  `).get(activation.userId);

  assert.equal(account.account_status, "ACTIVE");

  const registration = sqlite.prepare(`
    SELECT
      c.registration_status,
      p.workflow_stage
    FROM registration_cases c
    JOIN registration_case_profiles p
      ON p.case_id = c.case_id
    WHERE c.case_id = ?
  `).get(caseId);

  assert.equal(registration.registration_status, "COMPLETED");
  assert.equal(registration.workflow_stage, "COMPLETED");

  const link = sqlite.prepare(`
    SELECT link_status
    FROM individual_account_links
    WHERE user_id = ?
  `).get(activation.userId);

  assert.equal(link.link_status, "ACTIVE");

  const receipt = sqlite.prepare(`
    SELECT COUNT(*) AS total
    FROM account_activation_receipts
    WHERE user_id = ?
  `).get(activation.userId);

  assert.equal(receipt.total, 1);

  return activation;
}

test(
  "Method A completes registration, email verification, approval and account activation",
  async () => {
    const fixture = await createFixture();

    try {
      const created = await createApplicant(
        fixture.db,
        "METHOD_A"
      );

      assert.equal(created.success, true);
      assert.equal(created.registrationMethod, "METHOD_A");
      assert.equal(
        created.registrationStatus,
        "EMAIL_VERIFICATION_PENDING"
      );

      const emailConfirmation = await verifyApplicantEmail({
        db: fixture.db,
        caseId: created.caseId
      });

      assert.ok(emailConfirmation.journeyAccessToken);

      const beforeApproval = fixture.sqlite.prepare(`
        SELECT registration_status, workflow_stage
        FROM registration_cases c
        JOIN registration_case_profiles p
          ON p.case_id = c.case_id
        WHERE c.case_id = ?
      `).get(created.caseId);

      assert.equal(beforeApproval.registration_status, "SUBMITTED");
      assert.equal(beforeApproval.workflow_stage, "PENDING_REVIEW");

      await assertActivationBlocked({
        db: fixture.db,
        sqlite: fixture.sqlite,
        caseId: created.caseId
      });

      await approveRegistration({
        db: fixture.db,
        caseId: created.caseId,
        token: fixture.superToken
      });

      const activation = await activateApplicant({
        db: fixture.db,
        sqlite: fixture.sqlite,
        caseId: created.caseId
      });

      assert.ok(activation.userId);

      const history = fixture.sqlite.prepare(`
        SELECT event_type
        FROM case_events
        WHERE case_id = ?
        ORDER BY created_at
      `).all(created.caseId).map(row => row.event_type);

      assert.ok(history.includes("REGISTRATION_CREATED"));
      assert.ok(history.includes("METHOD_A_EMAIL_VERIFIED"));
      assert.ok(history.includes("ACCOUNT_ACTIVATED"));
    } finally {
      fixture.sqlite.close();
    }
  }
);

test(
  "Method B completes identity verification, approval, CONTACT email verification and account activation",
  async () => {
    const fixture = await createFixture();

    try {
      const created = await createApplicant(
        fixture.db,
        "METHOD_B"
      );

      assert.equal(created.success, true);
      assert.equal(created.registrationMethod, "METHOD_B");
      assert.equal(created.registrationStatus, "SUBMITTED");
      assert.ok(created.applicantAccessToken);

      const identity = await verifyMethodBIdentity({
        db: fixture.db,
        request: adminRequest(fixture.adminToken),
        sessionTokenHmacSecret: SESSION_SECRET,
        identityFingerprintHmacSecret: IDENTITY_SECRET,
        identityType: "NATIONAL_ID",
        documentNumber: "MY-E2E-IDENTITY-123456",
        caseId: created.caseId,
        requestId: `identity-${created.caseId}`,
        now: NOW
      });

      assert.equal(identity.success, true);
      assert.equal(identity.registrationStatus, "UNDER_REVIEW");
      assert.equal(identity.workflowStage, "PENDING_REVIEW");

      await assertActivationBlocked({
        db: fixture.db,
        sqlite: fixture.sqlite,
        caseId: created.caseId
      });

      await approveRegistration({
        db: fixture.db,
        caseId: created.caseId,
        token: fixture.adminToken
      });

      const emailConfirmation = await verifyApplicantEmail({
        db: fixture.db,
        caseId: created.caseId,
        applicantAccessToken: created.applicantAccessToken
      });

      assert.equal(
        emailConfirmation.emailLinkPurpose,
        "CONTACT"
      );

      const contactLink = fixture.sqlite.prepare(`
        SELECT link_purpose, link_status
        FROM case_identity_claims
        WHERE case_id = ?
          AND link_purpose = 'CONTACT'
      `).get(created.caseId);

      assert.ok(contactLink);
      assert.equal(contactLink.link_status, "ACTIVE");

      const activation = await activateApplicant({
        db: fixture.db,
        sqlite: fixture.sqlite,
        caseId: created.caseId
      });

      assert.ok(activation.userId);

      const applicantToken = fixture.sqlite.prepare(`
        SELECT revoked_at, revocation_reason
        FROM method_b_applicant_access_tokens
        WHERE case_id = ?
      `).get(created.caseId);

      assert.ok(applicantToken.revoked_at);
      assert.equal(
        applicantToken.revocation_reason,
        "ACCOUNT_ACTIVATED"
      );

      const history = fixture.sqlite.prepare(`
        SELECT event_type
        FROM case_events
        WHERE case_id = ?
      `).all(created.caseId).map(row => row.event_type);

      assert.ok(history.includes("METHOD_B_IDENTITY_VERIFIED"));
      assert.ok(history.includes("ACCOUNT_ACTIVATED"));
    } finally {
      fixture.sqlite.close();
    }
  }
);
