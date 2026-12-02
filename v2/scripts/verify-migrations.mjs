
import { DatabaseSync } from "node:sqlite";
import {
  existsSync,
  readdirSync,
  readFileSync
} from "node:fs";
import { resolve, join } from "node:path";
import assert from "node:assert/strict";

const MIGRATIONS_DIR = resolve("migrations");
const EXPECTED_MIGRATION_COUNT = 36;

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

  assert.ok(row, `Legacy registration record is missing ${stage}.`);

  assert.equal(row.registration_method, "LEGACY");
  assert.equal(row.registration_country_id, null);
  assert.equal(row.registration_status, "CANCELLED");
  assert.equal(row.reviewed_by, BOOTSTRAP_USER.userId);
  assert.equal(row.reviewed_at, LEGACY_FIXTURE.reviewedAt);
  assert.equal(row.cancellation_reason, LEGACY_FIXTURE.reason);
  assert.equal(row.created_at, LEGACY_FIXTURE.createdAt);
  assert.equal(row.updated_at, LEGACY_FIXTURE.updatedAt);

  pass(`Legacy CANCELLED registration preserved ${stage}.`);
}


function verifyRegistrationCaseBackfill(db) {
  const counts = db.prepare(`
    SELECT
      (SELECT COUNT(*) FROM user_registration_reviews) AS legacy_count,
      (SELECT COUNT(*) FROM registration_cases) AS case_count,
      (SELECT COUNT(*) FROM registration_case_legacy_map) AS map_count
  `).get();

  assert.equal(
    counts.case_count,
    counts.legacy_count,
    "Registration case count does not match legacy review count."
  );

  assert.equal(
    counts.map_count,
    counts.legacy_count,
    "Legacy mapping count does not match legacy review count."
  );

  const mismatches = db.prepare(`
    SELECT r.user_id
    FROM user_registration_reviews r
    LEFT JOIN registration_cases c
      ON c.user_id = r.user_id
    LEFT JOIN registration_case_legacy_map m
      ON m.user_id = r.user_id
     AND m.registration_id = c.registration_id
    WHERE
      c.registration_id IS NULL
      OR m.user_id IS NULL
      OR c.registration_method IS NOT r.registration_method
      OR c.registration_country_id IS NOT r.registration_country_id
      OR c.registration_status IS NOT r.registration_status
      OR c.reviewed_by IS NOT r.reviewed_by
      OR c.reviewed_at IS NOT r.reviewed_at
      OR c.rejection_reason IS NOT r.rejection_reason
      OR c.cancellation_reason IS NOT r.cancellation_reason
      OR c.review_reason IS NOT r.review_reason
      OR c.admin_assisted_recovery_at IS NOT r.admin_assisted_recovery_at
      OR c.admin_assisted_recovery_by IS NOT r.admin_assisted_recovery_by
      OR c.admin_assisted_recovery_method IS NOT r.admin_assisted_recovery_method
      OR c.admin_assisted_recovery_reason IS NOT r.admin_assisted_recovery_reason
      OR c.draft_expires_at IS NOT r.draft_expires_at
      OR c.retention_started_at IS NOT r.retention_started_at
      OR c.draft_expired_at IS NOT r.draft_expired_at
      OR c.created_at IS NOT r.created_at
      OR c.updated_at IS NOT r.updated_at
  `).all();

  assert.equal(
    mismatches.length,
    0,
    `Registration case backfill mismatches: ${JSON.stringify(mismatches)}`
  );

  pass("Migration 0036 preserves all legacy registration data.");

  const fixture = db.prepare(`
    SELECT user_id
    FROM registration_case_legacy_map
    LIMIT 1
  `).get();

  assert.ok(fixture, "Legacy mapping fixture is missing.");

  expectRejected(
    () => db.prepare(`
      UPDATE registration_case_legacy_map
      SET mapped_at = mapped_at
      WHERE user_id = ?
    `).run(fixture.user_id),
    "Legacy registration case mapping is immutable.",
    "Legacy mapping update protection"
  );

  expectRejected(
    () => db.prepare(`
      DELETE FROM registration_case_legacy_map
      WHERE user_id = ?
    `).run(fixture.user_id),
    "Legacy registration case mapping cannot be deleted.",
    "Legacy mapping deletion protection"
  );

  const foreignKeys = db.prepare(
    "PRAGMA foreign_key_check;"
  ).all();

  assert.equal(
    foreignKeys.length,
    0,
    `Foreign key violations after migration 0036: ${JSON.stringify(foreignKeys)}`
  );

  pass("Migration 0036 foreign key integrity.");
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

    if (migrationNumber === 27) {
      createLegacyCancelledFixture(db);
    }

    if (migrationNumber === 33) {
      db.prepare(`
        INSERT INTO user_sessions (
          session_id,
          user_id,
          token_hash,
          device_type,
          created_at,
          last_activity_at,
          expires_at
        )
        VALUES (
          'test-legacy-session-expiry',
          ?,
          'test-legacy-session-expiry-token',
          'OTHER',
          '2026-11-01T00:00:00.000Z',
          '2026-11-01T00:00:00.000Z',
          '2099-01-01T00:00:00.000Z'
        )
      `).run(BOOTSTRAP_USER.userId);

      pass("Legacy session with excessive expiry fixture created.");
    }

    const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");

    try {
      db.exec("BEGIN;");
      db.exec(sql);
      db.exec("COMMIT;");

      pass(file);
    } catch (error) {
      try {
        db.exec("ROLLBACK;");
      } catch {
        // Preserve original migration error.
      }

      throw new Error(`Migration failed: ${file}\n${error.message}`);
    }

    if (migrationNumber === 36) {
      verifyRegistrationCaseBackfill(db);
    }

    if (migrationNumber === 27) {
      verifyLegacyCancelledFixture(
        db,
        "immediately after migration 0027"
      );
    }
  }

  verifyLegacyCancelledFixture(
    db,
    "after all migrations through 0036"
  );

  const repairedSession = db.prepare(`
    SELECT expires_at, max_expires_at
    FROM user_sessions
    WHERE session_id = 'test-legacy-session-expiry'
  `).get();

  assert.ok(repairedSession, "Legacy session fixture is missing.");

  assert.equal(
    repairedSession.expires_at,
    repairedSession.max_expires_at,
    "Migration 0035 did not clamp legacy session expiry."
  );

  assert.equal(
    repairedSession.max_expires_at,
    "2026-11-01T12:00:00.000Z"
  );

  pass("Migration 0035 repairs legacy session expiry.");

  const integrity = db.prepare("PRAGMA integrity_check;").all();

  assert.equal(integrity.length, 1);
  assert.equal(integrity[0].integrity_check, "ok");

  pass("SQLite integrity check.");

  const foreignKeys = db.prepare("PRAGMA foreign_key_check;").all();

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

    assert.equal(result.count, 1, `Required trigger is missing: ${triggerName}`);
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

  assert.ok(addressHistory, "Address history table is missing.");
  pass("Profile address history table.");

  const bootstrapState = db.prepare(`
    SELECT bootstrap_status
    FROM super_admin_bootstrap_state
    WHERE bootstrap_id = 1
  `).get();

  assert.equal(bootstrapState?.bootstrap_status, "PENDING");
  pass("Bootstrap state.");

  // -------------------------------------------------------
  // Migration 0032: registration cancellation protections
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

  db.prepare(`
    UPDATE users
    SET email = NULL
    WHERE user_id = ?
  `).run(BOOTSTRAP_USER.userId);

  insertReview.run(BOOTSTRAP_USER.userId);
  insertReview.run(protectedSuperAdminId);

  for (const userId of [activeSessionUserId, normalUserId]) {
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

  assert.equal(normalRegistration?.registration_status, "CANCELLED");

  const cancellationAudit = db.prepare(`
    SELECT COUNT(*) AS count
    FROM audit_logs
    WHERE action = 'REGISTRATION_CANCELLED'
      AND entity_id = ?
  `).get(normalUserId);

  assert.equal(cancellationAudit.count, 1);

  pass("Eligible normal registration can be cancelled and audited.");

  // -------------------------------------------------------
  // Migration 0033: Method A / Method B approval behavior
  // -------------------------------------------------------

  console.log("");
  console.log("Testing Method A / Method B approval and rejection.");

  // The tests focus on the post-review account-status and audit
  // triggers. We bypass only the initial registration INSERT guard
  // to create PENDING_REVIEW fixtures directly.
  //
  // The review transition guard and approval/account/audit triggers
  // remain active.
  const initialGuard = db.prepare(`
    SELECT sql
    FROM sqlite_schema
    WHERE type = 'trigger'
      AND name = 'trg_registration_method_initial_status_guard'
  `).get();

  assert.ok(
    initialGuard?.sql,
    "Registration initial-state guard is missing."
  );

  db.exec("DROP TRIGGER trg_registration_method_initial_status_guard;");

  try {
    db.prepare(`
      INSERT OR IGNORE INTO countries (
        country_id,
        country_code,
        country_name
      )
      VALUES ('MY', 'MY', 'Malaysia')
    `).run();

    const approvalFixtures = [
      {
        method: "METHOD_A",
        decision: "APPROVED",
        expected: "ACTIVE"
      },
      {
        method: "METHOD_B",
        decision: "APPROVED",
        expected: "DISABLED"
      },
      {
        method: "METHOD_A",
        decision: "REJECTED",
        expected: "DISABLED"
      },
      {
        method: "METHOD_B",
        decision: "REJECTED",
        expected: "DISABLED"
      }
    ];

    for (let index = 0; index < approvalFixtures.length; index++) {
      const fixture = approvalFixtures[index];
      const userId = `test-approval-${index + 1}`;
      const reason = `Automated ${fixture.method} ${fixture.decision} test`;

      db.prepare(`
        INSERT INTO users (
          user_id,
          full_name,
          email,
          account_status
        )
        VALUES (?, ?, NULL, 'DISABLED')
      `).run(
        userId,
        `Test ${fixture.method} ${fixture.decision}`
      );

      db.prepare(`
        INSERT INTO user_registration_reviews (
          user_id,
          registration_method,
          registration_country_id,
          registration_status,
          review_reason
        )
        VALUES (?, ?, 'MY', 'PENDING_REVIEW', ?)
      `).run(userId, fixture.method, reason);

      db.prepare(`
        UPDATE user_registration_reviews
        SET
          registration_status = ?,
          reviewed_by = ?,
          reviewed_at = '2026-12-02T00:00:00.000Z',
          rejection_reason = ?
        WHERE user_id = ?
      `).run(
        fixture.decision,
        actorId,
        fixture.decision === "REJECTED" ? reason : null,
        userId
      );

      const account = db.prepare(`
        SELECT account_status
        FROM users
        WHERE user_id = ?
      `).get(userId);

      assert.equal(
        account?.account_status,
        fixture.expected,
        `${fixture.method} ${fixture.decision}: incorrect account status.`
      );

      const audit = db.prepare(`
        SELECT action, after_json
        FROM audit_logs
        WHERE entity_type = 'USER_REGISTRATION'
          AND entity_id = ?
          AND action IN (
            'REGISTRATION_APPROVED',
            'REGISTRATION_REJECTED'
          )
      `).get(userId);

      assert.ok(
        audit,
        `${fixture.method} ${fixture.decision}: audit record missing.`
      );

      assert.equal(
        audit.action,
        fixture.decision === "APPROVED"
          ? "REGISTRATION_APPROVED"
          : "REGISTRATION_REJECTED"
      );

      const auditAfter = JSON.parse(audit.after_json);

      assert.equal(
        auditAfter.registration_status,
        fixture.decision
      );

      assert.equal(
        auditAfter.account_status,
        fixture.expected,
        `${fixture.method} ${fixture.decision}: audit account status is incorrect.`
      );

      pass(
        `${fixture.method} ${fixture.decision}: account and audit status = ${fixture.expected}.`
      );
    }
  } finally {
    // Restore the original initial-state guard.
    db.exec(initialGuard.sql);
  }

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
  console.log("Migration 0033 Method A/Method B behavioral tests: 4 passed");
  console.log("Migration 0033-0035 session lifecycle integrity checks: PASS");
  console.log("Production D1 accessed: NO");
  console.log("========================================");
} finally {
  db.close();
}
