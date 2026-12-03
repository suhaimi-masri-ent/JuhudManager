
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migrationNames = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0004_identity_registry.sql",
  "0005_case_identity_links.sql",
  "0007_account_linking.sql",
  "0008_audit_and_idempotency.sql",
  "0009_user_authentication.sql",
  "0015_registration_lifecycle_foundation.sql",
  "0019_registration_email_otp.sql",
  "0020_account_activation.sql"
];

const migrations = migrationNames.map(name =>
  readFileSync(
    new URL(`../migrations/${name}`, import.meta.url),
    "utf8"
  )
);

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");

  for (const migration of migrations) {
    db.exec(migration);
  }

  return db;
}

test("Migration 0020 creates all activation tables", () => {
  const db = createDatabase();

  try {
    const tables = db.prepare(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table'
        AND name IN (
          'account_activation_tokens',
          'account_activation_rate_limits',
          'account_activation_receipts'
        )
    `).all().map(row => row.name);

    assert.deepEqual(
      tables.sort(),
      [
        "account_activation_rate_limits",
        "account_activation_receipts",
        "account_activation_tokens"
      ]
    );
  } finally {
    db.close();
  }
});

test("Activation receipts do not store password hashes", () => {
  const db = createDatabase();

  try {
    const columns = db.prepare(`
      PRAGMA table_info(account_activation_receipts)
    `).all().map(row => row.name);

    assert.ok(columns.includes("token_id"));
    assert.ok(columns.includes("user_id"));
    assert.ok(columns.includes("case_id"));
    assert.ok(columns.includes("individual_id"));
    assert.ok(columns.includes("claim_id"));
    assert.ok(columns.includes("actor_id"));
    assert.ok(columns.includes("created_at"));

    assert.equal(columns.includes("password_hash"), false);
    assert.equal(columns.includes("hash_algorithm"), false);
    assert.equal(columns.includes("hash_parameters_json"), false);
  } finally {
    db.close();
  }
});

test("Activation rate limits accept only defined scopes", () => {
  const db = createDatabase();

  try {
    const insert = db.prepare(`
      INSERT INTO account_activation_rate_limits (
        rate_limit_id,
        scope_type,
        subject_hash,
        window_started_at,
        request_count,
        updated_at
      )
      VALUES (?, ?, ?, ?, 1, ?)
    `);

    const timestamp = "2099-01-01T12:00:00.000Z";
    const hash = "a".repeat(64);

    for (const scope of [
      "EMAIL",
      "REQUEST_IP",
      "CONFIRMATION_IP"
    ]) {
      insert.run(
        `rate-${scope}`,
        scope,
        `${hash.slice(0, 62)}${scope.length.toString(16).padStart(2, "0")}`,
        timestamp,
        timestamp
      );
    }

    assert.throws(() => {
      insert.run(
        "rate-invalid",
        "IP",
        hash,
        timestamp,
        timestamp
      );
    }, /CHECK constraint failed/);

    const count = db.prepare(`
      SELECT COUNT(*) AS total
      FROM account_activation_rate_limits
    `).get();

    assert.equal(count.total, 3);
  } finally {
    db.close();
  }
});

test("Activation token attempt count is limited to zero through five", () => {
  const db = createDatabase();

  try {
    const columns = db.prepare(`
      SELECT sql
      FROM sqlite_master
      WHERE type = 'table'
        AND name = 'account_activation_tokens'
    `).get();

    assert.match(
      columns.sql,
      /attempt_count INTEGER NOT NULL DEFAULT 0/
    );

    assert.match(
      columns.sql,
      /attempt_count BETWEEN 0 AND 5/
    );
  } finally {
    db.close();
  }
});

test("Activation receipt integrity triggers exist", () => {
  const db = createDatabase();

  try {
    const triggers = db.prepare(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'trigger'
        AND name IN (
          'trg_account_activation_receipt_eligibility',
          'trg_account_activation_receipt_no_update',
          'trg_account_activation_receipt_no_delete',
          'trg_account_activation_token_identity_immutable',
          'trg_account_activation_token_no_delete'
        )
    `).all().map(row => row.name);

    assert.equal(triggers.length, 5);
  } finally {
    db.close();
  }
});
