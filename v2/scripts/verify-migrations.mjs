
import { DatabaseSync } from "node:sqlite";
import {
  existsSync,
  readdirSync,
  readFileSync
} from "node:fs";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";

const MIGRATIONS_DIR = resolve("migrations");
const EXPECTED_MIGRATION_COUNT = 34;

const BOOTSTRAP_USER = {
  userId: "6b3b4088-7e19-4efc-a942-387c7880460c",
  fullName: "JUHUD MANAGER",
  email: "al.masri.ent@gmail.com"
};

const LEGACY_FIXTURE = {
  userId: "test-legacy-cancelled-user",
  fullName: "Test Legacy Cancelled User",
  reason: "Automated legacy migration preservation test",
  reviewedAt: "2026-11-30T00:00:00.000Z",
  createdAt: "2026-11-25T00:00:00.000Z",
  updatedAt: "2026-11-28T00:00:00.000Z"
};

function pass(message) {
  console.log(`PASS: ${message}`);
}

function fail(message) {
  throw new Error(message);
}

function expectRejected(action, expectedMessage, label) {
  let error;

  try {
    action();
  } catch (caught) {
    error = caught;
  }

  if (!error) {
    fail(`${label}: operation was unexpectedly allowed.`);
  }

  if (!String(error.message).includes(expectedMessage)) {
    fail(
      `${label}: unexpected error.\n` +
      `Expected: ${expectedMessage}\n` +
      `Received: ${error.message}`
    );
  }

  pass(label);
}

function createLegacyCancelledFixture(db) {
  db.prepare(`
    INSERT INTO users (
      user_id,
      full_name,
      email,
      account_status
    )
    VALUES (?, ?, NULL, 'DISABLED')
  `).run(
    LEGACY_FIXTURE.userId,
    LEGACY_FIXTURE.fullName
  );

  db.prepare(`
    INSERT INTO user_registration_reviews (
      user_id,
      registration_status,
      reviewed_by,
      reviewed_at,
      cancellation_reason,
      created_at,
      updated_at
    )
    VALUES (?, 'CANCELLED', ?, ?, ?, ?, ?)
  `).run(
    LEGACY_FIXTURE.userId,
    BOOTSTRAP_USER.userId,
    LEGACY_FIXTURE.reviewedAt,
    LEGACY_FIXTURE.reason,
    LEGACY_FIXTURE.createdAt,
    LEGACY_FIXTURE.updatedAt
  );

  pass("Legacy CANCELLED registration fixture created before migration 0027.");
}

function verifyLegacyCancelledFixture(db, stage) {
  const row = db.prepare(`
    SELECT
      user_id,
      registration_method,
      registration_country_id,
      registration_status,
      reviewed_by,
      reviewed_at,
      cancellation_reason,
      created_at,
      updated_at
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(LEGACY_FIXTURE.userId);

  assert.ok(
    row,
    `Legacy registration record is missing ${stage}.`
  );

  assert.equal(
    row.registration_method,
    "LEGACY",
    `Legacy registration method is incorrect ${stage}.`
  );

  assert.equal(
    row.registration_country_id,
    null,
    `Legacy registration country must be NULL ${stage}.`
  );

  assert.equal(
    row.registration_status,
    "CANCELLED",
    `Legacy registration status was not preserved ${stage}.`
  );

  assert.equal(
    row.reviewed_by,
    BOOTSTRAP_USER.userId,
    `Legacy reviewer was not preserved ${stage}.`
  );

  assert.equal(
    row.reviewed_at,
    LEGACY_FIXTURE.reviewedAt,
    `Legacy review timestamp was not preserved ${stage}.`
  );

  assert.equal(
    row.cancellation_reason,
    LEGACY_FIXTURE.reason,
    `Legacy cancellation reason was not preserved ${stage}.`
  );

  assert.equal(
    row.created_at,
    LEGACY_FIXTURE.createdAt,
    `Legacy creation timestamp was not preserved ${stage}.`
  );

  assert.equal(
    row.updated_at,
    LEGACY_FIXTURE.updatedAt,
    `Legacy update timestamp was not preserved ${stage}.`
  );

  pass(`Legacy CANCELLED registration preserved ${stage}.`);
}

if (!existsSync(MIGRATIONS_DIR)) {
  fail(`Migration directory not found: ${MIGRATIONS_DIR}`);
}

const files = readdirSync(MIGRATIONS_DIR)
  .filter(name => /^\d+_.+\.sql$/i.test(name))
  .sort((a, b) => {
    const numberA = Number(a.match(/^\d+/)[0]);
    const numberB = Number(b.match(/^\d+/)[0]);
    return numberA - numberB;
  });

assert.equal(
  files.length,
  EXPECTED_MIGRATION_COUNT,
  `Expected ${EXPECTED_MIGRATION_COUNT} migration files, found ${files.length}.`
);

for (let index = 0; index < EXPECTED_MIGRATION_COUNT; index++) {
  const expectedNumber = index + 1;
  const actualNumber = Number(files[index].match(/^\d+/)[0]);

  assert.equal(
    actualNumber,
    expectedNumber,
    `Migration sequence error: expected ${expectedNumber}, found ${actualNumber}.`
  );
}

pass(
  `Migration sequence 0001-${String(EXPECTED_MIGRATION_COUNT).padStart(4, "0")} is complete.`
);

const db = new DatabaseSync(":memory:");

try {
  db.exec("PRAGMA foreign_keys = ON;");

  console.log("");
  console.log("Starting isolated in-memory SQLite migration test.");
  console.log("Production D1 is NOT connected.");

  for (const file of files) {
    const migrationNumber = Number(file.match(/^\d+/)[0]);

    if (migrationNumber === 9) {
      db.prepare(`
        INSERT INTO users (
          user_id,
          full_name,
          email,
          account_status
        )
        VALUES (?, ?, ?, 'DISABLED')
      `).run(
        BOOTSTRAP_USER.userId,
        BOOTSTRAP_USER.fullName,
        BOOTSTRAP_USER.email
      );

      pass("Local bootstrap owner fixture prepared.");
    }

    // Create a realistic old-schema CANCELLED record
    // immediately before migration 0027 rebuilds the table.
    if (migrationNumber === 27) {
      createLegacyCancelledFixture(db);
    }

    const sql = readFileSync(
      join(MIGRATIONS_DIR, file),
      "utf8"
    );

    try {
      db.exec("BEGIN;");
      db.exec(sql);
      db.exec("COMMIT;");

      pass(file);
    } catch (error) {
      try {
        db.exec("ROLLBACK;");
      } catch {
        // Preserve the original migration error.
      }

      throw new Error(
        `Migration failed: ${file}\n${error.message}`
      );
    }

    // Immediately verify that migration 0027 preserved
    // the old registration record and converted it to LEGACY.
    if (migrationNumber === 27) {
      verifyLegacyCancelledFixture(
        db,
        "immediately after migration 0027"
      );
    }
  }

  // Verify again after every migration through 0034.
  verifyLegacyCancelledFixture(
    db,
    "after all migrations through 0034"
  );

  const integrity = db.prepare(
    "PRAGMA integrity_check;"
  ).all();

  assert.equal(
    integrity.length,
    1,
    "SQLite integrity check returned an unexpected result."
  );

  assert.equal(
    integrity[0].integrity_check,
    "ok",
    "SQLite integrity check failed."
  );

  pass("SQLite integrity check.");

  const foreignKeys = db.prepare(
    "PRAGMA foreign_key_check;"
  ).all();

  assert.equal(
    foreignKeys.length,
    0,
    `Foreign key violations detected: ${JSON.stringify(foreignKeys)}`
  );

  pass("Foreign key integrity check.");

  const requiredTriggers = [
    "trg_registration_review_transition_guard",
    "trg_method_b_manual_identity_verification_guard",
    "trg_method_b_review_country_admin_guard",
    "trg_registration_rejection_revoke_sessions",
    "trg_registration_cancellation_protected_target_guard"
  ];

  const triggerQuery = db.prepare(`
    SELECT COUNT(*) AS count
    FROM sqlite_schema
    WHERE type = 'trigger'
      AND name = ?
  `);

  for (const triggerName of requiredTriggers) {
    const result = triggerQuery.get(triggerName);

    assert.equal(
      result.count,
      1,
      `Required trigger is missing: ${triggerName}`
    );

    pass(`Required trigger exists: ${triggerName}`);
  }

  const profileColumns = db.prepare(
    "PRAGMA table_info(user_profiles);"
  ).all().map(row => row.name);

  const requiredProfileColumns = [
    "user_id",
    "full_name",
    "date_of_birth",
    "address_line1",
    "address_line2",
    "city",
    "state_region",
    "postal_code",
    "country_id"
  ];

  const missingColumns = requiredProfileColumns.filter(
    column => !profileColumns.includes(column)
  );

  assert.equal(
    missingColumns.length,
    0,
    `Missing Profile columns: ${missingColumns.join(", ")}`
  );

  pass("Required Profile columns.");

  const addressHistory = db.prepare(`
    SELECT name
    FROM sqlite_schema
    WHERE type = 'table'
      AND name = 'user_profile_address_history'
  `).get();

  assert.ok(
    addressHistory,
    "Address history table is missing."
  );

  pass("Profile address history table.");

  const bootstrapState = db.prepare(`
    SELECT bootstrap_status
    FROM super_admin_bootstrap_state
    WHERE bootstrap_id = 1
  `).get();

  assert.equal(
    bootstrapState?.bootstrap_status,
    "PENDING",
    "Bootstrap state is invalid."
  );

  pass("Bootstrap state.");

  // -------------------------------------------------------
  // Migration 0032: behavioral protection tests
  // -------------------------------------------------------

  console.log("");
  console.log("Testing registration cancellation protections.");

  const actorId = "test-super-admin-actor";
  const protectedSuperAdminId = actorId;

  const activeSessionUserId = "test-active-session-user";
  const normalUserId = "test-normal-cancellation-user";

  db.prepare(`
    INSERT INTO users (
      user_id,
      full_name,
      email,
      account_status
    )
    VALUES (?, ?, NULL, 'DISABLED')
  `).run(actorId, "Test Super Admin Actor");

  db.prepare(`
    INSERT INTO user_roles (user_id, role_id)
    VALUES (?, 'role-super-admin')
  `).run(actorId);

  const insertReview = db.prepare(`
    INSERT INTO user_registration_reviews (user_id)
    VALUES (?)
  `);

  // The bootstrap owner must never be cancellable.
  // The email is cleared only inside this isolated test DB
  // so the earlier cancellation prerequisites are satisfied.
  db.prepare(`
    UPDATE users
    SET email = NULL
    WHERE user_id = ?
  `).run(BOOTSTRAP_USER.userId);

  insertReview.run(BOOTSTRAP_USER.userId);
  insertReview.run(protectedSuperAdminId);

  for (const userId of [
    activeSessionUserId,
    normalUserId
  ]) {
    db.prepare(`
      INSERT INTO users (
        user_id,
        full_name,
        email,
        account_status
      )
      VALUES (?, ?, NULL, 'DISABLED')
    `).run(userId, `Test User ${userId}`);

    insertReview.run(userId);
  }

  db.prepare(`
    INSERT INTO user_sessions (
      session_id,
      user_id,
      token_hash,
      device_type,
      expires_at,
      max_expires_at
    )
    VALUES (
      'test-active-session',
      ?,
      'test-session-token-hash',
      'OTHER',
      '2099-01-01T00:00:00.000Z',
      '2099-01-01T00:00:00.000Z'
    )
  `).run(activeSessionUserId);

  const cancelRegistration = userId => {
    db.prepare(`
      UPDATE user_registration_reviews
      SET
        registration_status = 'CANCELLED',
        reviewed_by = ?,
        reviewed_at = '2026-11-30T00:00:00.000Z',
        cancellation_reason = 'Automated migration protection test'
      WHERE user_id = ?
    `).run(actorId, userId);
  };

  expectRejected(
    () => cancelRegistration(BOOTSTRAP_USER.userId),
    "The protected bootstrap owner cannot be cancelled.",
    "Bootstrap owner cancellation is blocked"
  );

  expectRejected(
    () => cancelRegistration(protectedSuperAdminId),
    "A SUPER_ADMIN account cannot be cancelled.",
    "SUPER_ADMIN cancellation is blocked"
  );

  expectRejected(
    () => cancelRegistration(activeSessionUserId),
    "All active sessions must be revoked before registration cancellation.",
    "Cancellation with an active session is blocked"
  );

  cancelRegistration(normalUserId);

  const normalRegistration = db.prepare(`
    SELECT registration_status
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(normalUserId);

  assert.equal(
    normalRegistration?.registration_status,
    "CANCELLED",
    "A normal eligible registration could not be cancelled."
  );

  const cancellationAudit = db.prepare(`
    SELECT COUNT(*) AS count
    FROM audit_logs
    WHERE action = 'REGISTRATION_CANCELLED'
      AND entity_id = ?
  `).get(normalUserId);

  assert.equal(
    cancellationAudit.count,
    1,
    "Normal cancellation did not create exactly one audit record."
  );

  pass("Eligible normal registration can be cancelled and audited.");

  // -------------------------------------------------------
  // Final result
  // -------------------------------------------------------

  console.log("");
  console.log("========================================");
  console.log("SUCCESS: All migration checks passed.");
  console.log(`Migrations tested: ${files.length}`);
  console.log("Legacy CANCELLED record preservation: PASS");
  console.log("Foreign key violations: 0");
  console.log("Migration 0032 behavioral tests: 4 passed");
  console.log("Migrations 0033-0034 integrity checks: PASS");
  console.log("Production D1 accessed: NO");
  console.log("========================================");
} finally {
  db.close();
}
