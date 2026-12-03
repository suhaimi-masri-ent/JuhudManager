
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migrationNames = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0004_identity_registry.sql",
  "0005_case_identity_links.sql",
  "0008_audit_and_idempotency.sql",
  "0015_registration_lifecycle_foundation.sql",
  "0017_case_event_super_admin_actor.sql",
  "0019_registration_email_otp.sql"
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

function addRegistration(db) {
  db.prepare(`
    INSERT INTO individuals (
      individual_id,
      created_by,
      updated_by
    )
    VALUES ('individual-1', 'test', 'test')
  `).run();

  db.prepare(`
    INSERT INTO registration_cases (
      case_id,
      individual_id,
      registration_status,
      created_by,
      updated_by
    )
    VALUES (
      'case-1',
      'individual-1',
      'EMAIL_VERIFICATION_PENDING',
      'test',
      'test'
    )
  `).run();

  db.prepare(`
    INSERT INTO registration_case_profiles (
      case_id,
      registration_method,
      workflow_stage
    )
    VALUES (
      'case-1',
      'METHOD_A',
      'AWAITING_EMAIL_VERIFICATION'
    )
  `).run();

  db.prepare(`
    INSERT INTO identity_claims (
      claim_id,
      individual_id,
      identity_type,
      issuer_scope,
      claim_status,
      reserved_at,
      expires_at,
      created_by,
      updated_by
    )
    VALUES (
      'claim-1',
      'individual-1',
      'LOGIN_EMAIL',
      'GLOBAL',
      'RESERVED',
      '2026-12-03T10:00:00.000Z',
      '2026-12-03T10:15:00.000Z',
      'test',
      'test'
    )
  `).run();
}

test("Migration 0019 creates OTP challenge and rate-limit tables", () => {
  const db = createDatabase();

  try {
    const tables = db.prepare(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table'
        AND name IN (
          'registration_email_otp_challenges',
          'registration_email_otp_rate_limits'
        )
    `).all();

    assert.equal(tables.length, 2);
  } finally {
    db.close();
  }
});

test("OTP challenge can be stored with a digest", () => {
  const db = createDatabase();

  try {
    addRegistration(db);

    db.prepare(`
      INSERT INTO registration_email_otp_challenges (
        challenge_id,
        case_id,
        claim_id,
        otp_digest,
        issued_at,
        expires_at,
        resend_after
      )
      VALUES (
        'challenge-1',
        'case-1',
        'claim-1',
        '${"a".repeat(64)}',
        '2026-12-03T10:00:00.000Z',
        '2026-12-03T10:05:00.000Z',
        '2026-12-03T10:01:00.000Z'
      )
    `).run();

    const challenge = db.prepare(`
      SELECT delivery_status, attempt_count
      FROM registration_email_otp_challenges
      WHERE challenge_id = 'challenge-1'
    `).get();

    assert.equal(challenge.delivery_status, "PENDING");
    assert.equal(challenge.attempt_count, 0);
  } finally {
    db.close();
  }
});

test("Only one active OTP challenge is allowed per case", () => {
  const db = createDatabase();

  try {
    addRegistration(db);

    const insert = db.prepare(`
      INSERT INTO registration_email_otp_challenges (
        challenge_id,
        case_id,
        claim_id,
        otp_digest,
        issued_at,
        expires_at,
        resend_after
      )
      VALUES (?, 'case-1', 'claim-1', ?, ?, ?, ?)
    `);

    insert.run(
      "challenge-1",
      "a".repeat(64),
      "2026-12-03T10:00:00.000Z",
      "2026-12-03T10:05:00.000Z",
      "2026-12-03T10:01:00.000Z"
    );

    assert.throws(() => {
      insert.run(
        "challenge-2",
        "b".repeat(64),
        "2026-12-03T10:01:00.000Z",
        "2026-12-03T10:06:00.000Z",
        "2026-12-03T10:02:00.000Z"
      );
    }, /UNIQUE constraint failed/);
  } finally {
    db.close();
  }
});

test("OTP challenge identity fields cannot be changed", () => {
  const db = createDatabase();

  try {
    addRegistration(db);

    db.prepare(`
      INSERT INTO registration_email_otp_challenges (
        challenge_id,
        case_id,
        claim_id,
        otp_digest,
        issued_at,
        expires_at,
        resend_after
      )
      VALUES (
        'challenge-1',
        'case-1',
        'claim-1',
        '${"a".repeat(64)}',
        '2026-12-03T10:00:00.000Z',
        '2026-12-03T10:05:00.000Z',
        '2026-12-03T10:01:00.000Z'
      )
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE registration_email_otp_challenges
        SET otp_digest = '${"b".repeat(64)}'
        WHERE challenge_id = 'challenge-1'
      `).run();
    }, /identity is immutable/);
  } finally {
    db.close();
  }
});

test("OTP challenge history cannot be deleted", () => {
  const db = createDatabase();

  try {
    addRegistration(db);

    db.prepare(`
      INSERT INTO registration_email_otp_challenges (
        challenge_id,
        case_id,
        claim_id,
        otp_digest,
        issued_at,
        expires_at,
        resend_after
      )
      VALUES (
        'challenge-1',
        'case-1',
        'claim-1',
        '${"a".repeat(64)}',
        '2026-12-03T10:00:00.000Z',
        '2026-12-03T10:05:00.000Z',
        '2026-12-03T10:01:00.000Z'
      )
    `).run();

    assert.throws(() => {
      db.prepare(`
        DELETE FROM registration_email_otp_challenges
        WHERE challenge_id = 'challenge-1'
      `).run();
    }, /cannot be deleted/);
  } finally {
    db.close();
  }
});
