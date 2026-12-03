import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migrationNames = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0008_audit_and_idempotency.sql",
  "0017_case_event_super_admin_actor.sql",
  "0018_registration_notification_outbox.sql"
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
      created_by,
      updated_by
    )
    VALUES ('case-1', 'individual-1', 'test', 'test')
  `).run();

  db.prepare(`
    INSERT INTO case_reviews (
      review_id,
      case_id,
      review_round,
      review_outcome,
      reviewed_by
    )
    VALUES (
      'review-1',
      'case-1',
      1,
      'APPROVED',
      'admin-1'
    )
  `).run();
}

test("Migration 0018 creates a valid pending notification", () => {
  const db = createDatabase();

  try {
    addRegistration(db);

    db.prepare(`
      INSERT INTO registration_notification_outbox (
        notification_id,
        review_id,
        case_id,
        individual_id,
        notification_type,
        template_key,
        payload_json
      )
      VALUES (
        'notification-1',
        'review-1',
        'case-1',
        'individual-1',
        'REGISTRATION_APPROVED',
        'REGISTRATION_APPROVED',
        '{"caseId":"case-1","decision":"APPROVED"}'
      )
    `).run();

    const notification = db.prepare(`
      SELECT delivery_status, notification_type
      FROM registration_notification_outbox
      WHERE notification_id = 'notification-1'
    `).get();

    assert.equal(notification.delivery_status, "PENDING");
    assert.equal(
      notification.notification_type,
      "REGISTRATION_APPROVED"
    );
  } finally {
    db.close();
  }
});

test("Notification identity cannot be changed or deleted", () => {
  const db = createDatabase();

  try {
    addRegistration(db);

    db.prepare(`
      INSERT INTO registration_notification_outbox (
        notification_id,
        review_id,
        case_id,
        individual_id,
        notification_type,
        template_key,
        payload_json
      )
      VALUES (
        'notification-1',
        'review-1',
        'case-1',
        'individual-1',
        'REGISTRATION_APPROVED',
        'REGISTRATION_APPROVED',
        '{"decision":"APPROVED"}'
      )
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE registration_notification_outbox
        SET payload_json = '{"decision":"REJECTED"}'
        WHERE notification_id = 'notification-1'
      `).run();
    }, /identity is immutable/);

    assert.throws(() => {
      db.prepare(`
        DELETE FROM registration_notification_outbox
        WHERE notification_id = 'notification-1'
      `).run();
    }, /cannot be deleted/);
  } finally {
    db.close();
  }
});

test("Notification cannot reference a nonexistent review", () => {
  const db = createDatabase();

  try {
    addRegistration(db);

    assert.throws(() => {
      db.prepare(`
        INSERT INTO registration_notification_outbox (
          notification_id,
          review_id,
          case_id,
          individual_id,
          notification_type,
          template_key,
          payload_json
        )
        VALUES (
          'notification-2',
          'missing-review',
          'case-1',
          'individual-1',
          'REGISTRATION_APPROVED',
          'REGISTRATION_APPROVED',
          '{"decision":"APPROVED"}'
        )
      `).run();
    }, /FOREIGN KEY constraint failed/);
  } finally {
    db.close();
  }
});
