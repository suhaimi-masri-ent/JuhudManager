import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

const routePath = new URL(
  "../src/routes/admin-method-b-registrations.js",
  import.meta.url
);

test("verification audit SQL requires exactly one successful identity update", async () => {
  const source = await readFile(routePath, "utf8");

  assert.match(source, /const auditStatement = db\.prepare\(/);
  assert.match(source, /WHEN changes\(\) = 1/);
  assert.match(
    source,
    /i\.verification_status = 'VERIFIED'/
  );
  assert.match(
    source,
    /i\.verification_method = 'ADMIN_MANUAL'/
  );
  assert.match(source, /ELSE NULL/);

  assert.match(
    source,
    /await db\.batch\(\[\s*updateStatement,\s*auditStatement\s*\]\)/
  );

  assert.match(source, /updateChanges !== 1 \|\| auditChanges !== 1/);
});

test("SQLite audit guard accepts a successful identity update", () => {
  const db = new DatabaseSync(":memory:");

  try {
    db.exec(`
      CREATE TABLE identities (
        identity_id TEXT PRIMARY KEY,
        verification_status TEXT NOT NULL,
        verification_method TEXT,
        verified_by TEXT,
        verified_at TEXT,
        expires_at TEXT
      );

      CREATE TABLE audit_logs (
        audit_id TEXT PRIMARY KEY,
        actor_user_id TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_id TEXT NOT NULL
      );

      INSERT INTO identities (
        identity_id,
        verification_status
      )
      VALUES ('identity-1', 'PENDING');
    `);

    db.exec("BEGIN");

    db.prepare(`
      UPDATE identities
      SET
        verification_status = 'VERIFIED',
        verification_method = 'ADMIN_MANUAL',
        verified_by = ?1,
        verified_at = ?2,
        expires_at = NULL
      WHERE identity_id = ?3
        AND verification_status = 'PENDING'
    `).run(
      "admin-1",
      "2026-11-30T10:00:00.000Z",
      "identity-1"
    );

    db.prepare(`
      INSERT INTO audit_logs (
        audit_id,
        actor_user_id,
        action,
        entity_id
      )
      SELECT
        'audit-1',
        ?1,
        CASE
          WHEN changes() = 1
            AND EXISTS (
              SELECT 1
              FROM identities
              WHERE identity_id = ?2
                AND verification_status = 'VERIFIED'
                AND verification_method = 'ADMIN_MANUAL'
                AND verified_by = ?1
                AND verified_at = ?3
                AND expires_at IS NULL
            )
          THEN 'METHOD_B_NATIONAL_ID_VERIFIED'
          ELSE NULL
        END,
        ?2
    `).run(
      "admin-1",
      "identity-1",
      "2026-11-30T10:00:00.000Z"
    );

    db.exec("COMMIT");

    assert.equal(
      db.prepare("SELECT action FROM audit_logs").get().action,
      "METHOD_B_NATIONAL_ID_VERIFIED"
    );
  } finally {
    db.close();
  }
});

test("SQLite audit guard rejects an unsuccessful identity update and rolls back", () => {
  const db = new DatabaseSync(":memory:");

  try {
    db.exec(`
      CREATE TABLE identities (
        identity_id TEXT PRIMARY KEY,
        verification_status TEXT NOT NULL,
        verification_method TEXT,
        verified_by TEXT,
        verified_at TEXT,
        expires_at TEXT
      );

      CREATE TABLE audit_logs (
        audit_id TEXT PRIMARY KEY,
        actor_user_id TEXT NOT NULL,
        action TEXT NOT NULL,
        entity_id TEXT NOT NULL
      );

      INSERT INTO identities (
        identity_id,
        verification_status
      )
      VALUES ('identity-1', 'VERIFIED');
    `);

    db.exec("BEGIN");

    db.prepare(`
      UPDATE identities
      SET
        verification_status = 'VERIFIED',
        verification_method = 'ADMIN_MANUAL',
        verified_by = ?1,
        verified_at = ?2,
        expires_at = NULL
      WHERE identity_id = ?3
        AND verification_status = 'PENDING'
    `).run(
      "admin-1",
      "2026-11-30T10:00:00.000Z",
      "identity-1"
    );

    assert.throws(() => {
      db.prepare(`
        INSERT INTO audit_logs (
          audit_id,
          actor_user_id,
          action,
          entity_id
        )
        SELECT
          'audit-1',
          ?1,
          CASE
            WHEN changes() = 1
              AND EXISTS (
                SELECT 1
                FROM identities
                WHERE identity_id = ?2
                  AND verification_status = 'VERIFIED'
                  AND verification_method = 'ADMIN_MANUAL'
                  AND verified_by = ?1
                  AND verified_at = ?3
                  AND expires_at IS NULL
              )
            THEN 'METHOD_B_NATIONAL_ID_VERIFIED'
            ELSE NULL
          END,
          ?2
      `).run(
        "admin-1",
        "identity-1",
        "2026-11-30T10:00:00.000Z"
      );
    }, /NOT NULL constraint failed/);

    db.exec("ROLLBACK");

    assert.equal(
      db.prepare(
        "SELECT verification_status FROM identities WHERE identity_id = 'identity-1'"
      ).get().verification_status,
      "VERIFIED"
    );

    assert.equal(
      db.prepare("SELECT COUNT(*) AS total FROM audit_logs").get().total,
      0
    );
  } finally {
    db.close();
  }
});
