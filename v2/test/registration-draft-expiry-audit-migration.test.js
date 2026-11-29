
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migrationUrl = new URL(
  "../migrations/0026_registration_draft_expiry_audit.sql",
  import.meta.url
);

let sql;

test("migration 0026 exists and creates the expiry audit trigger", async () => {
  sql = await readFile(migrationUrl, "utf8");

  assert.match(
    sql,
    /CREATE TRIGGER trg_registration_draft_expiry_audit/i
  );

  assert.match(
    sql,
    /AFTER UPDATE OF draft_expired_at/i
  );

  assert.match(
    sql,
    /ON user_registration_reviews/i
  );
});

test("trigger only records a first-time draft expiry", () => {
  assert.match(sql, /OLD\.draft_expired_at IS NULL/i);
  assert.match(sql, /NEW\.draft_expired_at IS NOT NULL/i);
});

test("trigger only records awaiting-email-verification drafts", () => {
  assert.match(
    sql,
    /OLD\.registration_status = 'AWAITING_EMAIL_VERIFICATION'/i
  );

  assert.match(
    sql,
    /NEW\.registration_status = 'AWAITING_EMAIL_VERIFICATION'/i
  );
});

test("trigger requires the configured expiry time to have passed", () => {
  assert.match(sql, /OLD\.draft_expires_at IS NOT NULL/i);
  assert.match(
    sql,
    /NEW\.draft_expired_at >= OLD\.draft_expires_at/i
  );
});

test("audit entry records a system-generated expiry event", () => {
  assert.match(sql, /INSERT INTO audit_logs/i);
  assert.match(sql, /actor_user_id,\s*action/i);
  assert.match(sql, /NULL,\s*'REGISTRATION_DRAFT_EXPIRED'/i);
  assert.match(sql, /'USER_REGISTRATION'/i);
  assert.match(sql, /before_json/i);
  assert.match(sql, /after_json/i);
  assert.match(sql, /NEW\.draft_expired_at/i);
});
