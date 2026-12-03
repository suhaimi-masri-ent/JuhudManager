import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import worker from "../src/index.js";

const SECRET = "registration-review-integration-secret-32-bytes";
const NOW = "2099-01-01T12:00:00.000Z";

const migrationNames = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0008_audit_and_idempotency.sql",
  "0009_user_authentication.sql",
  "0015_registration_lifecycle_foundation.sql",
  "0016_admin_role_assignments.sql",
  "0017_case_event_super_admin_actor.sql",
  "0018_registration_notification_outbox.sql"
];

const migrations = migrationNames.map(name =>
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
  constructor(sqlite) {
    this.sqlite = sqlite;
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

  const users = ["super-1", "admin-my"];

  for (const userId of users) {
    sqlite.prepare(`
      INSERT INTO user_accounts (
        user_id,
        account_status,
        created_by,
        updated_by
      )
      VALUES (?, 'ACTIVE', 'test', 'test')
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
    ["super-role", "super-1", "SUPER_ADMIN", "GLOBAL", null, "bootstrap"],
    ["admin-my-role", "admin-my", "ADMIN", "COUNTRY", "MY", "super-1"]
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
  super: "super-review-integration-token-123456789012345678901234567890",
  admin: "country-admin-review-integration-token-123456789012345678901234567890"
};

  for (const [sessionId, userId, rawToken] of [
    ["session-super", "super-1", rawTokens.super],
    ["session-admin", "admin-my", rawTokens.admin]
  ]) {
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
      VALUES (?, ?, ?, 1, ?, ?, ?, ?, 'test')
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

  const cases = [
    ["case-my", "individual-my", "UNDER_REVIEW", "METHOD_B", "MY"],
    ["case-sg", "individual-sg", "UNDER_REVIEW", "METHOD_B", "SG"],
    ["case-a", "individual-a", "SUBMITTED", "METHOD_A", null]
  ];

  for (const [
    caseId,
    individualId,
    status,
    method,
    country
  ] of cases) {
    sqlite.prepare(`
      INSERT INTO individuals (
        individual_id,
        created_by,
        updated_by
      )
      VALUES (?, 'test', 'test')
    `).run(individualId);

    sqlite.prepare(`
      INSERT INTO registration_cases (
        case_id,
        individual_id,
        registration_status,
        created_by,
        updated_by
      )
      VALUES (?, ?, ?, 'test', 'test')
    `).run(caseId, individualId, status);

    sqlite.prepare(`
      INSERT INTO registration_case_profiles (
        case_id,
        registration_method,
        issuing_country_code,
        workflow_stage
      )
      VALUES (?, ?, ?, 'PENDING_REVIEW')
    `).run(caseId, method, country);
  }

  return {
    sqlite,
    db: new SQLiteD1(sqlite),
    rawTokens
  };
}

async function callReview(db, caseId, body, token = null) {
  const headers = {
    "Content-Type": "application/json"
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  return worker.fetch(
    new Request(
      `https://core.test/admin/registrations/${caseId}/review`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(body)
      }
    ),
    {
      DB: db,
      SESSION_TOKEN_HMAC_SECRET: SECRET,
      ALLOWED_ORIGIN: "https://core.test",
      APP_ENV: "test"
    }
  );
}

test("Unauthenticated caller cannot decide a registration", async () => {
  const fixture = await createFixture();

  try {
    const response = await callReview(
      fixture.db,
      "case-my",
      { decision: "APPROVED" }
    );

    assert.equal(response.status, 401);
  } finally {
    fixture.sqlite.close();
  }
});

test("Country ADMIN can approve a Method B case in own country", async () => {
  const fixture = await createFixture();

  try {
    const response = await callReview(
      fixture.db,
      "case-my",
      { decision: "APPROVED" },
      fixture.rawTokens.admin
    );

    assert.equal(response.status, 200);

    const body = await response.json();

    assert.equal(body.decision, "APPROVED");
    assert.equal(body.registrationStatus, "APPROVED");
    assert.equal(body.workflowStage, "APPROVED");
    assert.equal(body.reviewedBy, "admin-my");
    assert.equal(body.reviewerRole, "ADMIN");
    assert.equal(body.notification.status, "QUEUED");

    const review = fixture.sqlite.prepare(`
      SELECT review_outcome, reviewed_by
      FROM case_reviews
      WHERE case_id = 'case-my'
    `).get();

    assert.equal(review.review_outcome, "APPROVED");
    assert.equal(review.reviewed_by, "admin-my");

    const audit = fixture.sqlite.prepare(`
      SELECT action, actor_type, actor_id
      FROM audit_events
      WHERE entity_id = 'case-my'
    `).get();

    assert.equal(audit.action, "REGISTRATION_APPROVED");
    assert.equal(audit.actor_type, "ADMIN");
    assert.equal(audit.actor_id, "admin-my");

    const notification = fixture.sqlite.prepare(`
      SELECT notification_type, delivery_status, individual_id
      FROM registration_notification_outbox
      WHERE case_id = 'case-my'
    `).get();

    assert.equal(
      notification.notification_type,
      "REGISTRATION_APPROVED"
    );
    assert.equal(notification.delivery_status, "PENDING");
    assert.equal(notification.individual_id, "individual-my");

    const account = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM user_accounts
      WHERE user_id = 'individual-my'
    `).get();

    assert.equal(account.total, 0);
  } finally {
    fixture.sqlite.close();
  }
});

test("Country ADMIN cannot decide a case from another country", async () => {
  const fixture = await createFixture();

  try {
    const response = await callReview(
      fixture.db,
      "case-sg",
      { decision: "APPROVED" },
      fixture.rawTokens.admin
    );

    assert.equal(response.status, 403);

    const state = fixture.sqlite.prepare(`
      SELECT registration_status
      FROM registration_cases
      WHERE case_id = 'case-sg'
    `).get();

    assert.equal(state.registration_status, "UNDER_REVIEW");

    const reviews = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM case_reviews
      WHERE case_id = 'case-sg'
    `).get();

    assert.equal(reviews.total, 0);
  } finally {
    fixture.sqlite.close();
  }
});

test("Country ADMIN cannot decide Method A without country scope", async () => {
  const fixture = await createFixture();

  try {
    const response = await callReview(
      fixture.db,
      "case-a",
      { decision: "APPROVED" },
      fixture.rawTokens.admin
    );

    assert.equal(response.status, 403);

    const reviews = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM case_reviews
      WHERE case_id = 'case-a'
    `).get();

    assert.equal(reviews.total, 0);
  } finally {
    fixture.sqlite.close();
  }
});

test("SUPER_ADMIN can reject Method A with mandatory reason", async () => {
  const fixture = await createFixture();

  try {
    const missingReason = await callReview(
      fixture.db,
      "case-a",
      { decision: "REJECTED" },
      fixture.rawTokens.super
    );

    assert.equal(missingReason.status, 400);

    const rejected = await callReview(
      fixture.db,
      "case-a",
      {
        decision: "REJECTED",
        reason: "Dokumen sokongan tidak memenuhi syarat."
      },
      fixture.rawTokens.super
    );

    assert.equal(rejected.status, 200);

    const body = await rejected.json();

    assert.equal(body.registrationStatus, "REJECTED");
    assert.equal(body.workflowStage, "REJECTED");
    assert.equal(body.reviewerRole, "SUPER_ADMIN");
    assert.deepEqual(
      body.permittedNextActions,
      ["APPEAL", "START_NEW_REGISTRATION"]
    );

    const review = fixture.sqlite.prepare(`
      SELECT review_outcome, reason, reviewed_by
      FROM case_reviews
      WHERE case_id = 'case-a'
    `).get();

    assert.equal(review.review_outcome, "REJECTED");
    assert.equal(
      review.reason,
      "Dokumen sokongan tidak memenuhi syarat."
    );
    assert.equal(review.reviewed_by, "super-1");

    const notification = fixture.sqlite.prepare(`
      SELECT notification_type, delivery_status
      FROM registration_notification_outbox
      WHERE case_id = 'case-a'
    `).get();

    assert.equal(
      notification.notification_type,
      "REGISTRATION_REJECTED"
    );
    assert.equal(notification.delivery_status, "PENDING");
  } finally {
    fixture.sqlite.close();
  }
});

test("Repeated review is rejected and does not duplicate history", async () => {
  const fixture = await createFixture();

  try {
    const first = await callReview(
      fixture.db,
      "case-my",
      { decision: "APPROVED" },
      fixture.rawTokens.admin
    );

    assert.equal(first.status, 200);

    const second = await callReview(
      fixture.db,
      "case-my",
      { decision: "REJECTED", reason: "Repeated decision" },
      fixture.rawTokens.admin
    );

    assert.equal(second.status, 409);

    const counts = fixture.sqlite.prepare(`
      SELECT
        (SELECT COUNT(*) FROM case_reviews
          WHERE case_id = 'case-my') AS reviews,
        (SELECT COUNT(*) FROM case_events
          WHERE case_id = 'case-my') AS events,
        (SELECT COUNT(*) FROM registration_notification_outbox
          WHERE case_id = 'case-my') AS notifications
    `).get();

    assert.equal(counts.reviews, 1);
    assert.equal(counts.events, 1);
    assert.equal(counts.notifications, 1);
  } finally {
    fixture.sqlite.close();
  }
});

test("Unknown registration returns 404", async () => {
  const fixture = await createFixture();

  try {
    const response = await callReview(
      fixture.db,
      "unknown-case",
      { decision: "APPROVED" },
      fixture.rawTokens.super
    );

    assert.equal(response.status, 404);
  } finally {
    fixture.sqlite.close();
  }
});
