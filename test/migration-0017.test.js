import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migration002 = readFileSync(
  new URL("../migrations/0002_core_entities.sql", import.meta.url),
  "utf8"
);

const migration003 = readFileSync(
  new URL("../migrations/0003_registration_cases.sql", import.meta.url),
  "utf8"
);

const migration017 = readFileSync(
  new URL("../migrations/0017_case_event_super_admin_actor.sql", import.meta.url),
  "utf8"
);

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(migration002);
  db.exec(migration003);
  return db;
}

function addCase(db) {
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
}

test("Migration 0017 preserves existing case event history", () => {
  const db = createDatabase();

  try {
    addCase(db);

    db.prepare(`
      INSERT INTO case_events (
        event_id,
        case_id,
        event_type,
        actor_type,
        actor_id
      )
      VALUES (
        'old-event',
        'case-1',
        'EXISTING_EVENT',
        'ADMIN',
        'admin-1'
      )
    `).run();

    db.exec(migration017);

    const event = db.prepare(`
      SELECT event_id, actor_type, actor_id
      FROM case_events
      WHERE event_id = 'old-event'
    `).get();

    assert.equal(event.event_id, "old-event");
    assert.equal(event.actor_type, "ADMIN");
    assert.equal(event.actor_id, "admin-1");
  } finally {
    db.close();
  }
});

test("SUPER_ADMIN can be recorded as a case event actor", () => {
  const db = createDatabase();

  try {
    addCase(db);
    db.exec(migration017);

    assert.doesNotThrow(() => {
      db.prepare(`
        INSERT INTO case_events (
          event_id,
          case_id,
          event_type,
          actor_type,
          actor_id
        )
        VALUES (
          'super-event',
          'case-1',
          'METHOD_B_IDENTITY_VERIFIED',
          'SUPER_ADMIN',
          'super-1'
        )
      `).run();
    });

    const event = db.prepare(`
      SELECT actor_type, actor_id
      FROM case_events
      WHERE event_id = 'super-event'
    `).get();

    assert.equal(event.actor_type, "SUPER_ADMIN");
    assert.equal(event.actor_id, "super-1");
  } finally {
    db.close();
  }
});

test("Case events remain append-only after migration", () => {
  const db = createDatabase();

  try {
    addCase(db);
    db.exec(migration017);

    db.prepare(`
      INSERT INTO case_events (
        event_id,
        case_id,
        event_type,
        actor_type,
        actor_id
      )
      VALUES (
        'immutable-event',
        'case-1',
        'TEST_EVENT',
        'ADMIN',
        'admin-1'
      )
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE case_events
        SET actor_id = 'changed'
        WHERE event_id = 'immutable-event'
      `).run();
    }, /append-only/);

    assert.throws(() => {
      db.prepare(`
        DELETE FROM case_events
        WHERE event_id = 'immutable-event'
      `).run();
    }, /append-only/);
  } finally {
    db.close();
  }
});
