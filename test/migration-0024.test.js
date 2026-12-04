
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migration = readFileSync(
  new URL(
    "../migrations/0024_registration_notification_delivery.sql",
    import.meta.url
  ),
  "utf8"
);

test("Migration 0024 adds notification delivery lease fields", () => {
  const db = new DatabaseSync(":memory:");

  try {
    db.exec(`
      CREATE TABLE registration_notification_outbox (
        notification_id TEXT PRIMARY KEY,
        delivery_status TEXT NOT NULL DEFAULT 'PENDING',
        attempt_count INTEGER NOT NULL DEFAULT 0,
        sent_at TEXT,
        last_error TEXT,
        created_at TEXT NOT NULL DEFAULT '2026-01-01T00:00:00.000Z',
        updated_at TEXT NOT NULL
      );
    `);

    db.exec(migration);

    const columns = db.prepare(`
      PRAGMA table_info(registration_notification_outbox)
    `).all().map(row => row.name);

    assert.ok(columns.includes("lease_token"));
    assert.ok(columns.includes("lease_expires_at"));
    assert.ok(columns.includes("next_attempt_at"));
  } finally {
    db.close();
  }
});

test("Migration 0024 rejects PROCESSING without a lease", () => {
  const db = new DatabaseSync(":memory:");

  try {
    db.exec(`
      CREATE TABLE registration_notification_outbox (
        notification_id TEXT PRIMARY KEY,
        delivery_status TEXT NOT NULL DEFAULT 'PENDING',
        attempt_count INTEGER NOT NULL DEFAULT 0,
        sent_at TEXT,
        last_error TEXT,
        created_at TEXT NOT NULL DEFAULT '2026-01-01T00:00:00.000Z',
        updated_at TEXT NOT NULL
      );
    `);

    db.exec(migration);

    db.prepare(`
      INSERT INTO registration_notification_outbox (
        notification_id,
        delivery_status,
        updated_at
      )
      VALUES ('notification-1', 'PENDING', '2026-01-01T00:00:00.000Z')
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE registration_notification_outbox
        SET delivery_status = 'PROCESSING'
        WHERE notification_id = 'notification-1'
      `).run();
    }, /Invalid registration notification delivery state/);
  } finally {
    db.close();
  }
});

test("Migration 0024 rejects more than five attempts", () => {
  const db = new DatabaseSync(":memory:");

  try {
    db.exec(`
      CREATE TABLE registration_notification_outbox (
        notification_id TEXT PRIMARY KEY,
        delivery_status TEXT NOT NULL DEFAULT 'PENDING',
        attempt_count INTEGER NOT NULL DEFAULT 0,
        sent_at TEXT,
        last_error TEXT,
        created_at TEXT NOT NULL DEFAULT '2026-01-01T00:00:00.000Z',
        updated_at TEXT NOT NULL
      );
    `);

    db.exec(migration);

    db.prepare(`
      INSERT INTO registration_notification_outbox (
        notification_id,
        delivery_status,
        attempt_count,
        updated_at
      )
      VALUES ('notification-1', 'PENDING', 0, '2026-01-01T00:00:00.000Z')
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE registration_notification_outbox
        SET attempt_count = 6
        WHERE notification_id = 'notification-1'
      `).run();
    }, /Invalid registration notification delivery state/);
  } finally {
    db.close();
  }
});
