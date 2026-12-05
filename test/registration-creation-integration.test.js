
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import {
  createRegistration
} from "../src/security/registration-creation.js";

const NOW = new Date("2099-01-01T12:00:00.000Z");
const SECRET =
  "registration-creation-rate-limit-secret-for-tests";
const APPLICANT_ACCESS_SECRET =
  "method-b-applicant-access-secret-for-tests";

const migrations = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0008_audit_and_idempotency.sql",
  "0015_registration_lifecycle_foundation.sql",
  "0022_registration_creation_rate_limits.sql",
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
          meta: { changes: Number(result.changes) }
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

async function fixture() {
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

function create(db, {
  method = "METHOD_A",
  country = null,
  ip = "192.0.2.10",
  key = "registration-request-0001",
  now = NOW
} = {}) {
  return createRegistration({
    db,
    registrationMethod: method,
    issuingCountryCode: country,
    clientIp: ip,
    idempotencyKey: key,
    rateLimitHmacSecret: SECRET,
    applicantAccessTokenHmacSecret: APPLICANT_ACCESS_SECRET,
    requestId: "test-request",
    now
  });
}

test("Method A creates an email-verification-pending registration", async () => {
  const f = await fixture();

  try {
    const result = await create(f.db);

    assert.equal(result.success, true);
    assert.equal(result.registrationMethod, "METHOD_A");
    assert.equal(
      result.registrationStatus,
      "EMAIL_VERIFICATION_PENDING"
    );
    assert.equal(
      result.workflowStage,
      "AWAITING_EMAIL_VERIFICATION"
    );
    assert.equal(result.issuingCountryCode, null);
    assert.equal(result.nextAction, "REQUEST_EMAIL_VERIFICATION");

    const row = f.sqlite.prepare(`
      SELECT c.registration_status, p.workflow_stage,
             p.registration_method, p.issuing_country_code
      FROM registration_cases c
      JOIN registration_case_profiles p
        ON p.case_id = c.case_id
      WHERE c.case_id = ?
    `).get(result.caseId);

    assert.equal(row.registration_status, "EMAIL_VERIFICATION_PENDING");
    assert.equal(row.workflow_stage, "AWAITING_EMAIL_VERIFICATION");
    assert.equal(row.registration_method, "METHOD_A");
    assert.equal(row.issuing_country_code, null);

    const event = f.sqlite.prepare(`
      SELECT event_type, actor_type
      FROM case_events
      WHERE case_id = ?
    `).get(result.caseId);

    assert.equal(event.event_type, "REGISTRATION_CREATED");
    assert.equal(event.actor_type, "SERVICE");

    const audit = f.sqlite.prepare(`
      SELECT action, outcome, actor_type, source_ip_hash
      FROM audit_events
      WHERE entity_id = ?
    `).get(result.caseId);

    assert.equal(audit.action, "REGISTRATION_CREATED");
    assert.equal(audit.outcome, "SUCCESS");
    assert.equal(audit.actor_type, "ANONYMOUS");
    assert.equal(audit.source_ip_hash.length, 64);
  } finally {
    f.sqlite.close();
  }
});

test("Method B creates an admin-verification-pending registration", async () => {
  const f = await fixture();

  try {
    const result = await create(f.db, {
      method: "METHOD_B",
      country: "my"
    });

    assert.equal(result.success, true);
    assert.equal(result.registrationMethod, "METHOD_B");
        assert.match(
      result.applicantAccessToken,
      /^aat_[a-f0-9]{64}$/i
    );

    const replay = await create(f.db, {
      method: "METHOD_B",
      country: "my"
    });

    assert.equal(
      replay.applicantAccessToken,
      result.applicantAccessToken
    );

    const storedToken = f.sqlite.prepare(`
      SELECT token_digest
      FROM method_b_applicant_access_tokens
      WHERE case_id = ?
    `).get(result.caseId);

    assert.ok(storedToken);
    assert.notEqual(
      storedToken.token_digest,
      result.applicantAccessToken
    );

    const idempotency = f.sqlite.prepare(`
      SELECT response_body_json
      FROM idempotency_records
    `).get();

    assert.equal(
      idempotency.response_body_json.includes(
        result.applicantAccessToken
      ),
      false
    );
    assert.equal(result.registrationStatus, "SUBMITTED");
    assert.equal(result.workflowStage, "AWAITING_ADMIN_VERIFICATION");
    assert.equal(result.issuingCountryCode, "MY");
    assert.equal(
      result.nextAction,
      "AWAIT_ADMIN_IDENTITY_VERIFICATION"
    );

    const row = f.sqlite.prepare(`
      SELECT registration_status, submitted_at
      FROM registration_cases
      WHERE case_id = ?
    `).get(result.caseId);

    assert.equal(row.registration_status, "SUBMITTED");
    assert.equal(row.submitted_at, NOW.toISOString());
  } finally {
    f.sqlite.close();
  }
});

test("Repeating the same idempotency key returns the original registration", async () => {
  const f = await fixture();

  try {
    const first = await create(f.db);
    const second = await create(f.db);

    assert.deepEqual(second, first);

    const counts = f.sqlite.prepare(`
      SELECT
        (SELECT COUNT(*) FROM individuals) AS individuals,
        (SELECT COUNT(*) FROM registration_cases) AS cases,
        (SELECT COUNT(*) FROM case_events) AS events,
        (SELECT COUNT(*) FROM audit_events) AS audits,
        (SELECT COUNT(*) FROM idempotency_records) AS idempotency
    `).get();

    assert.equal(counts.individuals, 1);
    assert.equal(counts.cases, 1);
    assert.equal(counts.events, 1);
    assert.equal(counts.audits, 1);
    assert.equal(counts.idempotency, 1);
  } finally {
    f.sqlite.close();
  }
});

test("Reusing an idempotency key with a different request is rejected", async () => {
  const f = await fixture();

  try {
    await create(f.db);

    await assert.rejects(
      () => create(f.db, {
        method: "METHOD_B",
        country: "MY"
      }),
      error => error.code === "IDEMPOTENCY_KEY_REUSED"
    );

    const counts = f.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM registration_cases
    `).get();

    assert.equal(counts.total, 1);
  } finally {
    f.sqlite.close();
  }
});

test("The sixth registration request from one IP is rate limited", async () => {
  const f = await fixture();

  try {
    for (let index = 1; index <= 5; index += 1) {
      const result = await create(f.db, {
        key: `registration-request-${String(index).padStart(4, "0")}`
      });

      assert.equal(result.success, true);
    }

    await assert.rejects(
      () => create(f.db, {
        key: "registration-request-0006"
      }),
      error =>
        error.code === "REGISTRATION_CREATION_RATE_LIMITED"
    );

    const counts = f.sqlite.prepare(`
      SELECT
        (SELECT COUNT(*) FROM registration_cases) AS cases,
        (SELECT request_count
         FROM registration_creation_rate_limits) AS requests,
        (SELECT COUNT(*) FROM idempotency_records) AS idempotency
    `).get();

    assert.equal(counts.cases, 5);
    assert.equal(counts.requests, 5);
    assert.equal(counts.idempotency, 5);
  } finally {
    f.sqlite.close();
  }
});

test("Invalid Method B country is rejected without creating records", async () => {
  const f = await fixture();

  try {
    await assert.rejects(
      () => create(f.db, {
        method: "METHOD_B",
        country: "MYS"
      }),
      error => error.code === "ISSUING_COUNTRY_REQUIRED"
    );

    const count = f.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM registration_cases
    `).get();

    assert.equal(count.total, 0);
  } finally {
    f.sqlite.close();
  }
});

test("A failed registration transaction leaves no partial records", async () => {
  const f = await fixture();

  try {
    f.sqlite.exec(`
      CREATE TRIGGER test_fail_registration_event
      BEFORE INSERT ON case_events
      BEGIN
        SELECT RAISE(ABORT, 'forced test failure');
      END;
    `);

    await assert.rejects(
      () => create(f.db),
      error => error.code === "REGISTRATION_CREATION_CONFLICT"
    );

    const counts = f.sqlite.prepare(`
      SELECT
        (SELECT COUNT(*) FROM individuals) AS individuals,
        (SELECT COUNT(*) FROM registration_cases) AS cases,
        (SELECT COUNT(*) FROM registration_case_profiles) AS profiles,
        (SELECT COUNT(*) FROM audit_events) AS audits,
        (SELECT COUNT(*) FROM idempotency_records) AS idempotency,
        (SELECT COUNT(*) FROM registration_creation_rate_limits) AS rates
    `).get();

    assert.equal(counts.individuals, 0);
    assert.equal(counts.cases, 0);
    assert.equal(counts.profiles, 0);
    assert.equal(counts.audits, 0);
    assert.equal(counts.idempotency, 0);
    assert.equal(counts.rates, 0);
  } finally {
    f.sqlite.close();
  }
});
