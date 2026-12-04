
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import {
  requestRegistrationAssistance,
  submitRegistrationAssistanceResponse,
  extendRegistrationAssistance,
  resolveRegistrationAssistance
} from "../src/security/registration-assistance.js";

const NOW = new Date("2099-01-01T12:00:00.000Z");
const TIME = NOW.toISOString();

const SESSION_SECRET =
  "session-token-secret-for-assistance-integration-tests";

const JOURNEY_SECRET =
  "registration-journey-secret-for-assistance-integration-tests";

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

function addRole(fixture, {
  userId,
  role = "SUPER_ADMIN",
  scope = "GLOBAL",
  country = null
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

async function addJourneyToken(fixture, caseData, token) {
  const digest = await hmac(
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
    digest,
    TIME,
    "2099-01-02T12:00:00.000Z"
  );
}

async function createSuperAdmin(fixture) {
  const userId = "super-admin-1";
  const token = "s".repeat(43);

  addUser(fixture, userId);
  addRole(fixture, { userId });
  await addSession(fixture, userId, token);

  return new Request("https://core.test", {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
}

async function createCountryAdmin(fixture) {
  const userId = "country-admin-1";
  const token = "c".repeat(43);

  addUser(fixture, userId);
  addRole(fixture, {
    userId,
    role: "ADMIN",
    scope: "COUNTRY",
    country: "MY"
  });
  await addSession(fixture, userId, token);

  return new Request("https://core.test", {
    headers: {
      Authorization: `Bearer ${token}`
    }
  });
}

async function openAssistance(fixture, caseData, request) {
  return requestRegistrationAssistance({
    db: fixture.db,
    request,
    sessionTokenHmacSecret: SESSION_SECRET,
    caseId: caseData.caseId,
    message: "Sila berikan maklumat tambahan.",
    now: NOW
  });
}

test("SUPER_ADMIN can request Method A assistance without changing registration status", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture);
    const request = await createSuperAdmin(fixture);

    const result = await openAssistance(
      fixture,
      caseData,
      request
    );

    assert.equal(result.success, true);
    assert.equal(result.status, "WAITING_FOR_APPLICANT");
    assert.equal(result.waitingPeriodDays, 14);

    const registration = fixture.sqlite.prepare(`
      SELECT registration_status
      FROM registration_cases
      WHERE case_id = ?
    `).get(caseData.caseId);

    assert.equal(registration.registration_status, "SUBMITTED");

    const event = fixture.sqlite.prepare(`
      SELECT event_type, actor_type
      FROM assistance_case_events
      WHERE assistance_id = ?
    `).get(result.assistanceId);

    assert.equal(event.event_type, "INFORMATION_REQUESTED");
    assert.equal(event.actor_type, "ADMIN");
  } finally {
    fixture.sqlite.close();
  }
});

test("Applicant response records the real individual ID in history and audit", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture);
    const adminRequest = await createSuperAdmin(fixture);
    const assistance = await openAssistance(
      fixture,
      caseData,
      adminRequest
    );

    const token = "a".repeat(43);
    await addJourneyToken(fixture, caseData, token);

    const applicantRequest = new Request("https://core.test", {
      headers: {
        Authorization: `Bearer ${token}`
      }
    });

    const result = await submitRegistrationAssistanceResponse({
      db: fixture.db,
      request: applicantRequest,
      journeyAccessHmacSecret: JOURNEY_SECRET,
      caseId: caseData.caseId,
      message: "Ini maklumat tambahan Applicant.",
      now: NOW
    });

    assert.equal(result.success, true);
    assert.equal(result.status, "OPEN");

    const assistanceRow = fixture.sqlite.prepare(`
      SELECT assistance_status, due_at, waiting_since
      FROM assistance_cases
      WHERE assistance_id = ?
    `).get(assistance.assistanceId);

    assert.equal(assistanceRow.assistance_status, "OPEN");
    assert.equal(assistanceRow.due_at, null);
    assert.equal(assistanceRow.waiting_since, null);

    const event = fixture.sqlite.prepare(`
      SELECT actor_type, actor_id, event_type, event_data_json
      FROM assistance_case_events
      WHERE assistance_id = ?
        AND event_type = 'INFORMATION_SUBMITTED'
    `).get(assistance.assistanceId);

    assert.equal(event.actor_type, "APPLICANT");
    assert.equal(event.actor_id, caseData.individualId);
    assert.equal(event.event_type, "INFORMATION_SUBMITTED");
    assert.equal(
      JSON.parse(event.event_data_json).message,
      "Ini maklumat tambahan Applicant."
    );

    const audit = fixture.sqlite.prepare(`
      SELECT event_category, actor_type, actor_id, action
      FROM audit_events
      WHERE entity_id = ?
        AND action = 'ASSISTANCE_INFORMATION_SUBMITTED'
    `).get(assistance.assistanceId);

    assert.equal(audit.event_category, "ASSISTANCE");
    assert.equal(audit.actor_type, "APPLICANT");
    assert.equal(audit.actor_id, caseData.individualId);
  } finally {
    fixture.sqlite.close();
  }
});

test("SUPER_ADMIN can extend the waiting period and extension history is retained", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture);
    const request = await createSuperAdmin(fixture);
    const assistance = await openAssistance(
      fixture,
      caseData,
      request
    );

    const result = await extendRegistrationAssistance({
      db: fixture.db,
      request,
      sessionTokenHmacSecret: SESSION_SECRET,
      caseId: caseData.caseId,
      extensionDays: 5,
      reason: "Applicant memerlukan masa tambahan.",
      now: NOW
    });

    assert.equal(result.success, true);
    assert.equal(result.extensionDays, 5);

    const extension = fixture.sqlite.prepare(`
      SELECT extension_days, reason, extended_by
      FROM assistance_extensions
      WHERE assistance_id = ?
    `).get(assistance.assistanceId);

    assert.equal(extension.extension_days, 5);
    assert.equal(
      extension.reason,
      "Applicant memerlukan masa tambahan."
    );
    assert.equal(extension.extended_by, "super-admin-1");

    const event = fixture.sqlite.prepare(`
      SELECT event_type
      FROM assistance_case_events
      WHERE assistance_id = ?
        AND event_type = 'PERIOD_EXTENDED'
    `).get(assistance.assistanceId);

    assert.equal(event.event_type, "PERIOD_EXTENDED");
  } finally {
    fixture.sqlite.close();
  }
});

test("SUPER_ADMIN can resolve OPEN assistance and preserve closure history", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture);
    const request = await createSuperAdmin(fixture);
    const assistance = await openAssistance(
      fixture,
      caseData,
      request
    );

    const token = "b".repeat(43);
    await addJourneyToken(fixture, caseData, token);

    await submitRegistrationAssistanceResponse({
      db: fixture.db,
      request: new Request("https://core.test", {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }),
      journeyAccessHmacSecret: JOURNEY_SECRET,
      caseId: caseData.caseId,
      message: "Maklumat telah diberikan.",
      now: NOW
    });

    const result = await resolveRegistrationAssistance({
      db: fixture.db,
      request,
      sessionTokenHmacSecret: SESSION_SECRET,
      caseId: caseData.caseId,
      reason: "Maklumat tambahan telah disemak.",
      now: NOW
    });

    assert.equal(result.success, true);
    assert.equal(result.status, "RESOLVED");

    const saved = fixture.sqlite.prepare(`
      SELECT assistance_status, closure_reason, closed_at
      FROM assistance_cases
      WHERE assistance_id = ?
    `).get(assistance.assistanceId);

    assert.equal(saved.assistance_status, "RESOLVED");
    assert.equal(
      saved.closure_reason,
      "Maklumat tambahan telah disemak."
    );
    assert.ok(saved.closed_at);

    const event = fixture.sqlite.prepare(`
      SELECT event_type
      FROM assistance_case_events
      WHERE assistance_id = ?
        AND event_type = 'RESOLVED'
    `).get(assistance.assistanceId);

    assert.equal(event.event_type, "RESOLVED");
  } finally {
    fixture.sqlite.close();
  }
});

test("Country ADMIN cannot request Method A assistance", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture);
    const request = await createCountryAdmin(fixture);

    await assert.rejects(
      () => openAssistance(fixture, caseData, request),
      error => error.code === "SUPER_ADMIN_REQUIRED"
    );

    const count = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM assistance_cases
    `).get();

    assert.equal(count.total, 0);
  } finally {
    fixture.sqlite.close();
  }
});

test("Method B registration cannot use Method A assistance", async () => {
  const fixture = await createFixture();

  try {
    const caseData = addCase(fixture, {
      method: "METHOD_B",
      country: "MY",
      status: "UNDER_REVIEW",
      identityMethod: "ADMIN_DOCUMENT"
    });

    const request = await createSuperAdmin(fixture);

    await assert.rejects(
      () => openAssistance(fixture, caseData, request),
      error => error.code === "ASSISTANCE_METHOD_NOT_SUPPORTED"
    );

    const count = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM assistance_cases
    `).get();

    assert.equal(count.total, 0);
  } finally {
    fixture.sqlite.close();
  }
});
