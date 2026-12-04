import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import {
  getRegistrationWizard
} from "../src/security/registration-wizard.js";

const NOW = new Date("2099-01-01T12:00:00.000Z");
const TIME = NOW.toISOString();

const SESSION_SECRET =
  "session-token-secret-for-wizard-integration-tests";

const JOURNEY_SECRET =
  "registration-journey-secret-for-integration-tests";

const migrations = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0004_identity_registry.sql",
  "0005_case_identity_links.sql",
  "0006_assistance_and_appeals.sql",
  "0007_account_linking.sql",
  "0008_audit_and_idempotency.sql",
  "0009_user_authentication.sql",
  "0015_registration_lifecycle_foundation.sql",
  "0016_admin_role_assignments.sql",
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
    return { meta: { changes: Number(result.changes) } };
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
        const result = this.sqlite.prepare(statement.sql)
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

async function hmac(secret, purpose, value) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(
      `JUHUDMANAGER:${purpose}:${value}`
    )
  );

  return Array.from(new Uint8Array(signature))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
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

function addCase(fixture, {
  caseId = "case-1",
  individualId = "individual-1",
  method = "METHOD_A",
  country = null,
  status = "SUBMITTED",
  stage = "PENDING_REVIEW",
  identityMethod = "EMAIL_OTP"
} = {}) {
  const { sqlite } = fixture;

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
      created_by,
      updated_by
    )
    VALUES (?, ?, ?, ?, 'test', 'test')
  `).run(caseId, individualId, status, TIME);

  sqlite.prepare(`
    INSERT INTO registration_case_profiles (
      case_id,
      registration_method,
      issuing_country_code,
      workflow_stage
    )
    VALUES (?, ?, ?, ?)
  `).run(caseId, method, country, stage);

  const claimId = `claim-${caseId}`;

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
  `).run(claimId, individualId, TIME);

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
    VALUES (?, ?, ?, 'SUCCESS', 1, 'test', ?, ?)
  `).run(
    `verification-${caseId}`,
    claimId,
    identityMethod,
    TIME,
    TIME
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
      updated_by
    )
    VALUES (?, ?, ?, ?, 'PRIMARY_IDENTITY', 'ACTIVE', ?, 'test', 'test')
  `).run(
    `identity-link-${caseId}`,
    caseId,
    claimId,
    individualId,
    TIME
  );

  return { caseId, individualId, claimId };
}

async function addJourneyToken(fixture, caseData, token) {
  const tokenDigest = await hmac(
    JOURNEY_SECRET,
    "REGISTRATION_JOURNEY_ACCESS",
    token
  );

  fixture.sqlite.prepare(`
    INSERT INTO registration_journey_access_tokens (
      access_token_id,
      case_id,
      token_digest,
      issued_at,
      expires_at
    )
    VALUES (?, ?, ?, ?, ?)
  `).run(
    `access-${caseData.caseId}`,
    caseData.caseId,
    tokenDigest,
    TIME,
    "2099-01-02T12:00:00.000Z"
  );
}

function addUser(fixture, userId) {
  fixture.sqlite.prepare(`
    INSERT INTO user_accounts (
      user_id,
      account_status,
      created_by,
      updated_by
    )
    VALUES (?, 'ACTIVE', 'test', 'test')
  `).run(userId);

  fixture.sqlite.prepare(`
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
    VALUES (?, ?, ?, 'ARGON2ID', '{}', 1, 'test', 'test')
  `).run(
    `credential-${userId}`,
    userId,
    "x".repeat(32)
  );
}

async function addSession(fixture, userId, token) {
  const tokenHash = await hmac(
    SESSION_SECRET,
    "SESSION_TOKEN",
    token
  );

  fixture.sqlite.prepare(`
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
    VALUES (?, ?, ?, 1, ?, ?, ?, ?, 'test')
  `).run(
    `session-${userId}`,
    userId,
    tokenHash,
    TIME,
    TIME,
    "2099-01-01T12:30:00.000Z",
    "2099-01-02T00:00:00.000Z"
  );
}

function addRole(fixture, {
  userId,
  role = "ADMIN",
  scope = "COUNTRY",
  country = "MY"
}) {
  fixture.sqlite.prepare(`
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
    VALUES (?, ?, ?, ?, ?, 'ACTIVE', 'test', ?)
  `).run(
    `role-${userId}`,
    userId,
    role,
    scope,
    country,
    TIME
  );
}

async function addAccountLink(fixture, caseData, userId) {
  const { sqlite } = fixture;
  const individualLinkId = `individual-link-${userId}`;

  sqlite.prepare(`
    INSERT INTO individual_account_links (
      link_id,
      individual_id,
      user_id,
      link_status,
      linked_at,
      created_by,
      updated_by
    )
    VALUES (?, ?, ?, 'ACTIVE', ?, 'test', 'test')
  `).run(
    individualLinkId,
    caseData.individualId,
    userId,
    TIME
  );

  sqlite.prepare(`
    INSERT INTO case_account_links (
      case_account_link_id,
      case_id,
      individual_id,
      user_id,
      individual_account_link_id,
      link_status,
      linked_at,
      created_by,
      updated_by
    )
    VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, 'test', 'test')
  `).run(
    `case-link-${userId}`,
    caseData.caseId,
    caseData.individualId,
    userId,
    individualLinkId,
    TIME
  );
}

async function callWizard(fixture, caseId, token) {
  const request = new Request(
    `https://core.test/registration/wizard/${caseId}`,
    {
      headers: {
        Authorization: `Bearer ${token}`
      }
    }
  );

  return getRegistrationWizard({
    db: fixture.db,
    request,
    caseId,
    journeyAccessHmacSecret: JOURNEY_SECRET,
    sessionTokenHmacSecret: SESSION_SECRET,
    now: NOW
  });
}

test("Method A Applicant can view journey using verified email token", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture);
    const token = "a".repeat(43);

    await addJourneyToken(fixture, caseData, token);

    const result = await callWizard(
      fixture,
      caseData.caseId,
      token
    );

    assert.equal(result.success, true);
    assert.equal(result.viewer, "APPLICANT");
    assert.equal(result.registration.method, "METHOD_A");
    assert.equal(result.registration.status, "SUBMITTED");
    assert.equal(result.nextAction, "WAIT_FOR_ADMIN_REVIEW");
  } finally {
    fixture.sqlite.close();
  }
});

test("Invalid journey token is rejected", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture);

    await assert.rejects(
      () => callWizard(
        fixture,
        caseData.caseId,
        "b".repeat(43)
      ),
      error => error.code === "JOURNEY_ACCESS_NOT_VALID"
    );
  } finally {
    fixture.sqlite.close();
  }
});

test("Method B Applicant without an account cannot use journey access", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture, {
      method: "METHOD_B",
      country: "MY",
      status: "UNDER_REVIEW",
      stage: "PENDING_REVIEW",
      identityMethod: "ADMIN_DOCUMENT"
    });

    await assert.rejects(
      () => callWizard(
        fixture,
        caseData.caseId,
        "c".repeat(43)
      ),
      error => error.code === "JOURNEY_ACCESS_NOT_VALID"
    );
  } finally {
    fixture.sqlite.close();
  }
});

test("SUPER_ADMIN can view Method A registration", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture);
    addUser(fixture, "super-user");

    addRole(fixture, {
      userId: "super-user",
      role: "SUPER_ADMIN",
      scope: "GLOBAL",
      country: null
    });

    const sessionToken = "s".repeat(43);
    await addSession(fixture, "super-user", sessionToken);

    const result = await callWizard(
      fixture,
      caseData.caseId,
      sessionToken
    );

    assert.equal(result.success, true);
    assert.equal(result.viewer, "SUPER_ADMIN");
    assert.equal(result.nextAction, "REVIEW_REGISTRATION");
  } finally {
    fixture.sqlite.close();
  }
});

test("Country ADMIN can view Method B registration in assigned country", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture, {
      method: "METHOD_B",
      country: "MY",
      status: "UNDER_REVIEW",
      stage: "PENDING_REVIEW",
      identityMethod: "ADMIN_DOCUMENT"
    });

    addUser(fixture, "my-admin");

    addRole(fixture, {
      userId: "my-admin",
      role: "ADMIN",
      scope: "COUNTRY",
      country: "MY"
    });

    const sessionToken = "m".repeat(43);
    await addSession(fixture, "my-admin", sessionToken);

    const result = await callWizard(
      fixture,
      caseData.caseId,
      sessionToken
    );

    assert.equal(result.success, true);
    assert.equal(result.viewer, "ADMIN");
    assert.equal(result.registration.countryCode, "MY");
  } finally {
    fixture.sqlite.close();
  }
});

test("Country ADMIN cannot view Method B registration outside assigned country", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture, {
      method: "METHOD_B",
      country: "SG",
      status: "UNDER_REVIEW",
      stage: "PENDING_REVIEW",
      identityMethod: "ADMIN_DOCUMENT"
    });

    addUser(fixture, "my-admin");

    addRole(fixture, {
      userId: "my-admin",
      role: "ADMIN",
      scope: "COUNTRY",
      country: "MY"
    });

    const sessionToken = "n".repeat(43);
    await addSession(fixture, "my-admin", sessionToken);

    await assert.rejects(
      () => callWizard(
        fixture,
        caseData.caseId,
        sessionToken
      ),
      error => error.code === "REGISTRATION_CASE_ACCESS_DENIED"
    );
  } finally {
    fixture.sqlite.close();
  }
});

test("Applicant account can view only its own linked registration", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture, {
      status: "COMPLETED",
      stage: "COMPLETED"
    });

    addUser(fixture, "applicant-user");
    await addAccountLink(fixture, caseData, "applicant-user");

    const sessionToken = "p".repeat(43);
    await addSession(fixture, "applicant-user", sessionToken);

    const result = await callWizard(
      fixture,
      caseData.caseId,
      sessionToken
    );

    assert.equal(result.success, true);
    assert.equal(result.viewer, "APPLICANT");
    assert.equal(result.nextAction, "SIGN_IN");
  } finally {
    fixture.sqlite.close();
  }
});


test("Country ADMIN cannot view Method A registration", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture);
    addUser(fixture, "country-admin");

    addRole(fixture, {
      userId: "country-admin",
      role: "ADMIN",
      scope: "COUNTRY",
      country: "MY"
    });

    const sessionToken = "q".repeat(43);
    await addSession(fixture, "country-admin", sessionToken);

    await assert.rejects(
      () => callWizard(fixture, caseData.caseId, sessionToken),
      error => error.code === "REGISTRATION_CASE_ACCESS_DENIED"
    );
  } finally {
    fixture.sqlite.close();
  }
});

test("SUPER_ADMIN can view Method B registration", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture, {
      method: "METHOD_B",
      country: "MY",
      status: "UNDER_REVIEW",
      stage: "PENDING_REVIEW",
      identityMethod: "ADMIN_DOCUMENT"
    });

    addUser(fixture, "global-admin");

    addRole(fixture, {
      userId: "global-admin",
      role: "SUPER_ADMIN",
      scope: "GLOBAL",
      country: null
    });

    const sessionToken = "g".repeat(43);
    await addSession(fixture, "global-admin", sessionToken);

    const result = await callWizard(
      fixture,
      caseData.caseId,
      sessionToken
    );

    assert.equal(result.viewer, "SUPER_ADMIN");
    assert.equal(result.registration.method, "METHOD_B");
  } finally {
    fixture.sqlite.close();
  }
});

test("Journey token cannot access another registration case", async () => {
  const fixture = await createFixture();

  try {
    const firstCase = addCase(fixture, {
      caseId: "case-first",
      individualId: "individual-first"
    });

    addCase(fixture, {
      caseId: "case-second",
      individualId: "individual-second"
    });

    const token = "x".repeat(43);
    await addJourneyToken(fixture, firstCase, token);

    await assert.rejects(
      () => callWizard(fixture, "case-second", token),
      error => error.code === "JOURNEY_ACCESS_NOT_VALID"
    );
  } finally {
    fixture.sqlite.close();
  }
});

test("Expired journey token is rejected", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture);
    const token = "e".repeat(43);

    const tokenDigest = await hmac(
      JOURNEY_SECRET,
      "REGISTRATION_JOURNEY_ACCESS",
      token
    );

    fixture.sqlite.prepare(`
      INSERT INTO registration_journey_access_tokens (
        access_token_id,
        case_id,
        token_digest,
        issued_at,
        expires_at
      )
      VALUES (?, ?, ?, ?, ?)
    `).run(
      "expired-access",
      caseData.caseId,
      tokenDigest,
      "2098-01-01T00:00:00.000Z",
      "2098-01-02T00:00:00.000Z"
    );

    await assert.rejects(
      () => callWizard(fixture, caseData.caseId, token),
      error => error.code === "JOURNEY_ACCESS_NOT_VALID"
    );
  } finally {
    fixture.sqlite.close();
  }
});

test("Applicant journey remains accessible after approval and shows activation action", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture);
    const token = "z".repeat(43);

    await addJourneyToken(fixture, caseData, token);

    fixture.sqlite.prepare(`
      UPDATE registration_cases
      SET registration_status = 'APPROVED'
      WHERE case_id = ?
    `).run(caseData.caseId);

    fixture.sqlite.prepare(`
      UPDATE registration_case_profiles
      SET workflow_stage = 'APPROVED'
      WHERE case_id = ?
    `).run(caseData.caseId);

    const result = await callWizard(
      fixture,
      caseData.caseId,
      token
    );

    assert.equal(result.registration.status, "APPROVED");
    assert.equal(
      result.nextAction,
      "SELF_SERVICE_ACCOUNT_ACTIVATION"
    );
  } finally {
    fixture.sqlite.close();
  }
});
