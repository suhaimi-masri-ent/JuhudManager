
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import worker from "../src/index.js";

const SECRET = "integration-session-secret-at-least-32-bytes";
const IDENTITY_SECRET = "integration-identity-fingerprint-secret-at-least-32-bytes";
const NOW = "2099-01-01T12:00:00.000Z";

const DEFAULT_DOCUMENT = {
  identityType: "NATIONAL_ID",
  documentNumber: "MY-IC-123456"
};

const migrations = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0004_identity_registry.sql",
  "0005_case_identity_links.sql",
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
    "individual-a",
    "individual-my-other"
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
    ["case-a", "individual-a", "EMAIL_VERIFICATION_PENDING"],
    ["case-my-other", "individual-my-other", "SUBMITTED"]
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
    ],
    [
      "case-my-other",
      "METHOD_B",
      "MY",
      "AWAITING_ADMIN_VERIFICATION"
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

async function callApi(
  db,
  path,
  token = null,
  document = DEFAULT_DOCUMENT
) {
  const headers = {
    "Content-Type": "application/json"
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const request = new Request(
    `https://core.test${path}`,
    {
      method: "POST",
      headers,
      body: JSON.stringify(document)
    }
  );

  return worker.fetch(request, {
    DB: db,
    SESSION_TOKEN_HMAC_SECRET: SECRET,
    IDENTITY_FINGERPRINT_HMAC_SECRET: IDENTITY_SECRET,
    ALLOWED_ORIGIN: "https://core.test",
    APP_ENV: "test"
  });
}

async function responseBody(response) {
  return response.json();
}

function countForCase(sqlite, table, caseId) {
  return sqlite.prepare(`
    SELECT COUNT(*) AS total
    FROM ${table}
    WHERE case_id = ?
  `).get(caseId).total;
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

test("Country ADMIN verifies NATIONAL_ID and creates complete identity records", async () => {
  const fixture = await createFixture();

  try {
    const response = await callApi(
      fixture.db,
      "/admin/registrations/case-my/verify-identity",
      fixture.rawTokens.my,
      {
        identityType: "NATIONAL_ID",
        documentNumber: "MY-IC-123456"
      }
    );

    assert.equal(response.status, 200);

    const body = await responseBody(response);

    assert.equal(body.success, true);
    assert.equal(body.caseId, "case-my");
    assert.equal(body.identityType, "NATIONAL_ID");
    assert.equal(body.issuerScope, "MY");
    assert.equal(body.registrationStatus, "UNDER_REVIEW");
    assert.equal(body.workflowStage, "PENDING_REVIEW");
    assert.equal(body.verifiedBy, "admin-my");
    assert.equal(body.verifierRole, "ADMIN");
    assert.ok(body.claimId);
    assert.ok(body.verificationId);

    const claim = fixture.sqlite.prepare(`
      SELECT
        individual_id,
        identity_type,
        issuer_scope,
        claim_status,
        reserved_at,
        expires_at,
        verified_at
      FROM identity_claims
      WHERE claim_id = ?
    `).get(body.claimId);

    assert.equal(claim.individual_id, "individual-my");
    assert.equal(claim.identity_type, "NATIONAL_ID");
    assert.equal(claim.issuer_scope, "MY");
    assert.equal(claim.claim_status, "VERIFIED");
    assert.equal(claim.reserved_at, null);
    assert.equal(claim.expires_at, null);
    assert.ok(claim.verified_at);
    assert.ok(Number.isFinite(Date.parse(claim.verified_at)));

    const fingerprint = fixture.sqlite.prepare(`
      SELECT
        key_version,
        fingerprint,
        normalization_version
      FROM identity_fingerprints
      WHERE claim_id = ?
    `).get(body.claimId);

    assert.ok(fingerprint);
    assert.ok(fingerprint.fingerprint);
    assert.notEqual(fingerprint.fingerprint, "MY-IC-123456");
    assert.ok(fingerprint.key_version);
    assert.ok(fingerprint.normalization_version);

    const slot = fixture.sqlite.prepare(`
      SELECT identity_type, issuer_scope, fingerprint
      FROM identity_claim_slots
      WHERE claim_id = ?
    `).get(body.claimId);

    assert.equal(slot.identity_type, "NATIONAL_ID");
    assert.equal(slot.issuer_scope, "MY");
    assert.equal(slot.fingerprint, fingerprint.fingerprint);

    const verification = fixture.sqlite.prepare(`
      SELECT
        verification_method,
        verification_status,
        attempt_count,
        verified_by,
        completed_at
      FROM identity_verifications
      WHERE verification_id = ?
    `).get(body.verificationId);

    assert.equal(
      verification.verification_method,
      "METHOD_B_ADMIN_DOCUMENT_REVIEW"
    );
    assert.equal(verification.verification_status, "SUCCESS");
    assert.equal(verification.attempt_count, 1);
    assert.equal(verification.verified_by, "admin-my");
    assert.ok(verification.completed_at);
    assert.ok(Number.isFinite(Date.parse(verification.completed_at)));

    const link = fixture.sqlite.prepare(`
      SELECT
        case_id,
        claim_id,
        individual_id,
        link_purpose,
        link_status
      FROM case_identity_claims
      WHERE case_id = 'case-my'
    `).get();

    assert.equal(link.claim_id, body.claimId);
    assert.equal(link.individual_id, "individual-my");
    assert.equal(link.link_purpose, "PRIMARY_IDENTITY");
    assert.equal(link.link_status, "ACTIVE");

    const claimEvent = fixture.sqlite.prepare(`
      SELECT event_type, actor_type, actor_id
      FROM identity_claim_events
      WHERE claim_id = ?
    `).get(body.claimId);

    assert.equal(claimEvent.event_type, "VERIFIED");
    assert.equal(claimEvent.actor_type, "ADMIN");
    assert.equal(claimEvent.actor_id, "admin-my");

    const linkEvent = fixture.sqlite.prepare(`
      SELECT event_type, actor_type, actor_id
      FROM case_identity_link_events
      WHERE case_id = 'case-my'
    `).get();

    assert.equal(linkEvent.event_type, "LINKED");
    assert.equal(linkEvent.actor_type, "ADMIN");
    assert.equal(linkEvent.actor_id, "admin-my");

    const caseEvent = fixture.sqlite.prepare(`
      SELECT event_type, actor_type, actor_id
      FROM case_events
      WHERE case_id = 'case-my'
    `).get();

    assert.equal(caseEvent.event_type, "METHOD_B_IDENTITY_VERIFIED");
    assert.equal(caseEvent.actor_type, "ADMIN");
    assert.equal(caseEvent.actor_id, "admin-my");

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

    // The raw document number must not be stored in identity records.
    const storedValues = fixture.sqlite.prepare(`
      SELECT fingerprint AS value
      FROM identity_fingerprints
      UNION ALL
      SELECT event_data_json AS value
      FROM identity_claim_events
      UNION ALL
      SELECT event_data_json AS value
      FROM case_identity_link_events
    `).all();

    for (const row of storedValues) {
      assert.equal(
        String(row.value ?? "").includes("MY-IC-123456"),
        false
      );
    }
  } finally {
    fixture.sqlite.close();
  }
});

test("SUPER_ADMIN can verify a PASSPORT globally", async () => {
  const fixture = await createFixture();

  try {
    const response = await callApi(
      fixture.db,
      "/admin/registrations/case-sg/verify-identity",
      fixture.rawTokens.super,
      {
        identityType: "PASSPORT",
        documentNumber: "P12345678"
      }
    );

    assert.equal(response.status, 200);

    const body = await responseBody(response);

    assert.equal(body.success, true);
    assert.equal(body.caseId, "case-sg");
    assert.equal(body.identityType, "PASSPORT");
    assert.equal(body.issuerScope, "SG");
    assert.equal(body.registrationStatus, "UNDER_REVIEW");
    assert.equal(body.workflowStage, "PENDING_REVIEW");
    assert.equal(body.verifiedBy, "super-1");
    assert.equal(body.verifierRole, "SUPER_ADMIN");

    const claim = fixture.sqlite.prepare(`
      SELECT identity_type, issuer_scope, claim_status
      FROM identity_claims
      WHERE claim_id = ?
    `).get(body.claimId);

    assert.equal(claim.identity_type, "PASSPORT");
    assert.equal(claim.issuer_scope, "SG");
    assert.equal(claim.claim_status, "VERIFIED");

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

    // Registry event tables intentionally use ADMIN for SUPER_ADMIN.
    const claimEvent = fixture.sqlite.prepare(`
      SELECT actor_type
      FROM identity_claim_events
      WHERE claim_id = ?
    `).get(body.claimId);

    const linkEvent = fixture.sqlite.prepare(`
      SELECT actor_type
      FROM case_identity_link_events
      WHERE case_id = 'case-sg'
    `).get();

    assert.equal(claimEvent.actor_type, "ADMIN");
    assert.equal(linkEvent.actor_type, "ADMIN");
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

    assert.equal(countForCase(fixture.sqlite, "case_events", "case-sg"), 0);
    assert.equal(countForCase(fixture.sqlite, "case_identity_claims", "case-sg"), 0);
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

    assert.equal(countForCase(fixture.sqlite, "case_events", "case-a"), 0);
    assert.equal(countForCase(fixture.sqlite, "case_identity_claims", "case-a"), 0);
  } finally {
    fixture.sqlite.close();
  }
});

test("A document fingerprint already owned by another Individual is rejected", async () => {
  const fixture = await createFixture();

  try {
    const first = await callApi(
      fixture.db,
      "/admin/registrations/case-my/verify-identity",
      fixture.rawTokens.my,
      {
        identityType: "NATIONAL_ID",
        documentNumber: "MY-DUPLICATE-778899"
      }
    );

    assert.equal(first.status, 200);

    const firstBody = await responseBody(first);
    assert.ok(firstBody.claimId);

    const second = await callApi(
      fixture.db,
      "/admin/registrations/case-my-other/verify-identity",
      fixture.rawTokens.my,
      {
        identityType: "NATIONAL_ID",
        documentNumber: "MY-DUPLICATE-778899"
      }
    );

    assert.equal(second.status, 409);

    const secondBody = await responseBody(second);
    assert.equal(
      secondBody.error.code,
      "IDENTITY_DOCUMENT_ALREADY_CLAIMED"
    );

    const claimCount = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM identity_claims
    `).get().total;

    assert.equal(claimCount, 1);

    assert.equal(
      countForCase(fixture.sqlite, "case_events", "case-my-other"),
      0
    );

    assert.equal(
      countForCase(fixture.sqlite, "case_identity_claims", "case-my-other"),
      0
    );

    const state = fixture.sqlite.prepare(`
      SELECT registration_status
      FROM registration_cases
      WHERE case_id = 'case-my-other'
    `).get();

    assert.equal(state.registration_status, "SUBMITTED");
  } finally {
    fixture.sqlite.close();
  }
});

test("Repeated identity verification is rejected without duplicate records", async () => {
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

    assert.equal(
      countForCase(fixture.sqlite, "case_events", "case-my"),
      1
    );

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total
        FROM audit_events
        WHERE entity_id = 'case-my'
          AND action = 'METHOD_B_IDENTITY_VERIFIED'
      `).get().total,
      1
    );

    assert.equal(
      countForCase(fixture.sqlite, "case_identity_claims", "case-my"),
      1
    );

    const verificationCount = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM identity_verifications
    `).get().total;

    assert.equal(verificationCount, 1);
  } finally {
    fixture.sqlite.close();
  }
});

test("A failed identity verification batch rolls back every write", async () => {
  const fixture = await createFixture();

  try {
    fixture.sqlite.exec(`
      CREATE TRIGGER test_force_identity_verification_failure
      BEFORE INSERT ON identity_verifications
      BEGIN
        SELECT RAISE(ABORT, 'forced integration test failure');
      END;
    `);

    const response = await callApi(
      fixture.db,
      "/admin/registrations/case-my/verify-identity",
      fixture.rawTokens.my
    );

    assert.equal(response.status, 500);

    const state = fixture.sqlite.prepare(`
      SELECT
        c.registration_status,
        p.workflow_stage
      FROM registration_cases c
      JOIN registration_case_profiles p
        ON p.case_id = c.case_id
      WHERE c.case_id = 'case-my'
    `).get();

    assert.equal(state.registration_status, "SUBMITTED");
    assert.equal(
      state.workflow_stage,
      "AWAITING_ADMIN_VERIFICATION"
    );

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total FROM case_events
        WHERE case_id = 'case-my'
      `).get().total,
      0
    );

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total FROM identity_claims
      `).get().total,
      0
    );

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total FROM identity_fingerprints
      `).get().total,
      0
    );

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total FROM identity_verifications
      `).get().total,
      0
    );

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total FROM case_identity_claims
      `).get().total,
      0
    );

    assert.equal(
      fixture.sqlite.prepare(`
        SELECT COUNT(*) AS total FROM audit_events
        WHERE entity_id = 'case-my'
      `).get().total,
      0
    );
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
