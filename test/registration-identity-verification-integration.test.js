import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import worker from "../src/index.js";

const SECRET = "integration-session-secret-at-least-32-bytes";
const NOW = "2099-01-01T12:00:00.000Z";

const migrations = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0008_audit_and_idempotency.sql",
  "0009_user_authentication.sql",
  "0015_registration_lifecycle_foundation.sql",
  "0016_admin_role_assignments.sql",
  "0017_case_event_super_admin_actor.sql"
].map(name =>
  readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8")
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
      new TextEncoder().encode(`JUHUDMANAGER:${purpose}:${value}`)
    )
  ).then(signature =>
    Array.from(new Uint8Array(signature))
      .map(byte => byte.toString(16).padStart(2, "0"))
      .join("")
  );
}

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
    return this.db.prepare(this.sql).run(...this.values);
  }
}

class SQLiteD1 {
  constructor(db) {
    this.sqlite = db;
  }

  prepare(sql) {
    return new D1Statement(this.sqlite, sql);
  }

  async batch(statements) {
    this.sqlite.exec("BEGIN IMMEDIATE");

    try {
      const results = statements.map(statement =>
        this.sqlite.prepare(statement.sql).run(...statement.values)
      );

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

  const users = [
    "super-1",
    "admin-my",
    "admin-sg"
  ];

  for (const userId of users) {
    sqlite.prepare(`
      INSERT INTO user_accounts (
        user_id,
        account_status,
        created_by,
        updated_by
      )
      VALUES (?, 'ACTIVE', 'integration-test', 'integration-test')
    `).run(userId);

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
      VALUES (?, ?, ?, 'ARGON2ID', '{}', 1, 'test', 'test')
    `).run(
      `credential-${userId}`,
      userId,
      "x".repeat(32)
    );
  }

  const roles = [
    [
      "super-role",
      "super-1",
      "SUPER_ADMIN",
      "GLOBAL",
      null,
      "bootstrap"
    ],
    [
      "admin-my-role",
      "admin-my",
      "ADMIN",
      "COUNTRY",
      "MY",
      "super-1"
    ],
    [
      "admin-sg-role",
      "admin-sg",
      "ADMIN",
      "COUNTRY",
      "SG",
      "super-1"
    ]
  ];

  for (const [
    assignmentId,
    userId,
    roleCode,
    scopeType,
    countryCode,
    grantedBy
  ] of roles) {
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
      VALUES (?, ?, ?, ?, ?, 'ACTIVE', ?, ?)
    `).run(
      assignmentId,
      userId,
      roleCode,
      scopeType,
      countryCode,
      grantedBy,
      NOW
    );
  }

  const rawTokens = {
    super: "super-admin-verification-token-12345678901234567890",
    my: "country-my-verification-token-12345678901234567890",
    sg: "country-sg-verification-token-12345678901234567890"
  };

  const sessions = [
    ["session-super", "super-1", rawTokens.super],
    ["session-my", "admin-my", rawTokens.my],
    ["session-sg", "admin-sg", rawTokens.sg]
  ];

  for (const [sessionId, userId, rawToken] of sessions) {
    const hash = await tokenDigest(
      SECRET,
      "SESSION_TOKEN",
      rawToken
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
      VALUES (?, ?, ?, 1, ?, ?, ?, ?, 'integration-test')
    `).run(
      sessionId,
      userId,
      hash,
      NOW,
      NOW,
      "2099-01-01T12:30:00.000Z",
      "2099-01-02T00:00:00.000Z"
    );
  }

  const individuals = [
    "individual-my",
    "individual-sg",
    "individual-a"
  ];

  for (const individualId of individuals) {
    sqlite.prepare(`
      INSERT INTO individuals (
        individual_id,
        created_by,
        updated_by
      )
      VALUES (?, 'integration-test', 'integration-test')
    `).run(individualId);
  }

  const cases = [
    ["case-my", "individual-my", "SUBMITTED"],
    ["case-sg", "individual-sg", "SUBMITTED"],
    ["case-a", "individual-a", "EMAIL_VERIFICATION_PENDING"]
  ];

  for (const [caseId, individualId, status] of cases) {
    sqlite.prepare(`
      INSERT INTO registration_cases (
        case_id,
        individual_id,
        registration_status,
        created_by,
        updated_by
      )
      VALUES (?, ?, ?, 'integration-test', 'integration-test')
    `).run(caseId, individualId, status);
  }

  const profiles = [
    [
      "case-my",
      "METHOD_B",
      "MY",
      "AWAITING_ADMIN_VERIFICATION"
    ],
    [
      "case-sg",
      "METHOD_B",
      "SG",
      "AWAITING_ADMIN_VERIFICATION"
    ],
    [
      "case-a",
      "METHOD_A",
      null,
      "AWAITING_EMAIL_VERIFICATION"
    ]
  ];

  for (const [
    caseId,
    method,
    country,
    stage
  ] of profiles) {
    sqlite.prepare(`
      INSERT INTO registration_case_profiles (
        case_id,
        registration_method,
        issuing_country_code,
        workflow_stage
      )
      VALUES (?, ?, ?, ?)
    `).run(caseId, method, country, stage);
  }

  return {
    db: new SQLiteD1(sqlite),
    sqlite,
    rawTokens
  };
}

async function callApi(db, path, token = null) {
  const headers = {};

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const request = new Request(
    `https://core.test${path}`,
    {
      method: "POST",
      headers
    }
  );

  return worker.fetch(request, {
    DB: db,
    SESSION_TOKEN_HMAC_SECRET: SECRET,
    ALLOWED_ORIGIN: "https://core.test",
    APP_ENV: "test"
  });
}

async function responseBody(response) {
  return response.json();
}

test("Unauthenticated caller cannot verify Method B identity", async () => {
  const fixture = await createFixture();

  try {
    const response = await callApi(
      fixture.db,
      "/admin/registrations/case-my/verify-identity"
    );

    assert.equal(response.status, 401);

    const body = await responseBody(response);
    assert.equal(body.error.code, "AUTHENTICATION_REQUIRED");
  } finally {
    fixture.sqlite.close();
  }
});

test("Country ADMIN can verify a Method B case in own country", async () => {
  const fixture = await createFixture();

  try {
    const response = await callApi(
      fixture.db,
      "/admin/registrations/case-my/verify-identity",
      fixture.rawTokens.my
    );

    assert.equal(response.status, 200);

    const body = await responseBody(response);

    assert.equal(body.success, true);
    assert.equal(body.caseId, "case-my");
    assert.equal(body.registrationStatus, "UNDER_REVIEW");
    assert.equal(body.workflowStage, "PENDING_REVIEW");
    assert.equal(body.verifiedBy, "admin-my");
    assert.equal(body.verifierRole, "ADMIN");

    const event = fixture.sqlite.prepare(`
      SELECT event_type, actor_type, actor_id
      FROM case_events
      WHERE case_id = 'case-my'
    `).get();

    assert.equal(event.event_type, "METHOD_B_IDENTITY_VERIFIED");
    assert.equal(event.actor_type, "ADMIN");
    assert.equal(event.actor_id, "admin-my");

    const audit = fixture.sqlite.prepare(`
      SELECT action, actor_type, actor_id
      FROM audit_events
      WHERE entity_id = 'case-my'
        AND action = 'METHOD_B_IDENTITY_VERIFIED'
    `).get();

    assert.equal(audit.actor_type, "ADMIN");
    assert.equal(audit.actor_id, "admin-my");

    const state = fixture.sqlite.prepare(`
      SELECT
        c.registration_status,
        p.workflow_stage,
        c.updated_by
      FROM registration_cases c
      JOIN registration_case_profiles p
        ON p.case_id = c.case_id
      WHERE c.case_id = 'case-my'
    `).get();

    assert.equal(state.registration_status, "UNDER_REVIEW");
    assert.equal(state.workflow_stage, "PENDING_REVIEW");
    assert.equal(state.updated_by, "admin-my");
  } finally {
    fixture.sqlite.close();
  }
});

test("Country ADMIN cannot verify a case belonging to another country", async () => {
  const fixture = await createFixture();

  try {
    const response = await callApi(
      fixture.db,
      "/admin/registrations/case-sg/verify-identity",
      fixture.rawTokens.my
    );

    assert.equal(response.status, 403);

    const body = await responseBody(response);
    assert.equal(body.error.code, "COUNTRY_ADMIN_REQUIRED");

    const state = fixture.sqlite.prepare(`
      SELECT
        c.registration_status,
        p.workflow_stage
      FROM registration_cases c
      JOIN registration_case_profiles p
        ON p.case_id = c.case_id
      WHERE c.case_id = 'case-sg'
    `).get();

    assert.equal(state.registration_status, "SUBMITTED");
    assert.equal(
      state.workflow_stage,
      "AWAITING_ADMIN_VERIFICATION"
    );

    const events = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM case_events
      WHERE case_id = 'case-sg'
    `).get();

    assert.equal(events.total, 0);
  } finally {
    fixture.sqlite.close();
  }
});

test("SUPER_ADMIN can verify a Method B case globally", async () => {
  const fixture = await createFixture();

  try {
    const response = await callApi(
      fixture.db,
      "/admin/registrations/case-sg/verify-identity",
      fixture.rawTokens.super
    );

    assert.equal(response.status, 200);

    const body = await responseBody(response);

    assert.equal(body.success, true);
    assert.equal(body.caseId, "case-sg");
    assert.equal(body.registrationStatus, "UNDER_REVIEW");
    assert.equal(body.workflowStage, "PENDING_REVIEW");
    assert.equal(body.verifiedBy, "super-1");
    assert.equal(body.verifierRole, "SUPER_ADMIN");

    const event = fixture.sqlite.prepare(`
      SELECT actor_type, actor_id
      FROM case_events
      WHERE case_id = 'case-sg'
    `).get();

    assert.equal(event.actor_type, "SUPER_ADMIN");
    assert.equal(event.actor_id, "super-1");

    const audit = fixture.sqlite.prepare(`
      SELECT actor_type, actor_id
      FROM audit_events
      WHERE entity_id = 'case-sg'
        AND action = 'METHOD_B_IDENTITY_VERIFIED'
    `).get();

    assert.equal(audit.actor_type, "SUPER_ADMIN");
    assert.equal(audit.actor_id, "super-1");
  } finally {
    fixture.sqlite.close();
  }
});

test("Method A registration cannot use Method B identity verification", async () => {
  const fixture = await createFixture();

  try {
    const response = await callApi(
      fixture.db,
      "/admin/registrations/case-a/verify-identity",
      fixture.rawTokens.my
    );

    assert.equal(response.status, 409);

    const body = await responseBody(response);
    assert.equal(body.error.code, "METHOD_B_REQUIRED");

    const events = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM case_events
      WHERE case_id = 'case-a'
    `).get();

    assert.equal(events.total, 0);
  } finally {
    fixture.sqlite.close();
  }
});

test("Repeated identity verification is rejected without duplicate events", async () => {
  const fixture = await createFixture();

  try {
    const first = await callApi(
      fixture.db,
      "/admin/registrations/case-my/verify-identity",
      fixture.rawTokens.my
    );

    assert.equal(first.status, 200);

    const second = await callApi(
      fixture.db,
      "/admin/registrations/case-my/verify-identity",
      fixture.rawTokens.my
    );

    assert.equal(second.status, 409);

    const eventCount = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM case_events
      WHERE case_id = 'case-my'
        AND event_type = 'METHOD_B_IDENTITY_VERIFIED'
    `).get();

    const auditCount = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM audit_events
      WHERE entity_id = 'case-my'
        AND action = 'METHOD_B_IDENTITY_VERIFIED'
    `).get();

    assert.equal(eventCount.total, 1);
    assert.equal(auditCount.total, 1);
  } finally {
    fixture.sqlite.close();
  }
});

test("Unknown Registration Case returns 404", async () => {
  const fixture = await createFixture();

  try {
    const response = await callApi(
      fixture.db,
      "/admin/registrations/unknown-case/verify-identity",
      fixture.rawTokens.my
    );

    assert.equal(response.status, 404);

    const body = await responseBody(response);
    assert.equal(body.error.code, "REGISTRATION_CASE_NOT_FOUND");
  } finally {
    fixture.sqlite.close();
  }
});
