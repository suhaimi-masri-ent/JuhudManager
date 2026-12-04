
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migration = readFileSync(
  new URL(
    "../migrations/0023_registration_email_contacts.sql",
    import.meta.url
  ),
  "utf8"
);

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");

  db.exec(`
    CREATE TABLE registration_cases (
      case_id TEXT PRIMARY KEY
    );

    CREATE TABLE identity_claims (
      claim_id TEXT PRIMARY KEY
    );
  `);

  db.exec(migration);

  return db;
}

test("Migration 0023 creates encrypted email contact storage", () => {
  const db = createDatabase();

  try {
    const columns = db.prepare(`
      PRAGMA table_info(registration_email_contacts)
    `).all();

    const names = columns.map(column => column.name);

    for (const name of [
      "contact_id",
      "case_id",
      "claim_id",
      "encryption_algorithm",
      "key_version",
      "nonce",
      "ciphertext",
      "created_at"
    ]) {
      assert.ok(names.includes(name), `Missing column: ${name}`);
    }
  } finally {
    db.close();
  }
});

test("Email contact requires existing case and identity claim", () => {
  const db = createDatabase();

  try {
    assert.throws(() => {
      db.prepare(`
        INSERT INTO registration_email_contacts (
          contact_id,
          case_id,
          claim_id,
          key_version,
          nonce,
          ciphertext
        )
        VALUES (
          'contact-1',
          'missing-case',
          'missing-claim',
          'V1',
          'AAAAAAAAAAAAAAAA',
          'AAAAAAAAAAAAAAAAAAAAAA'
        )
      `).run();
    }, /FOREIGN KEY constraint failed/);
  } finally {
    db.close();
  }
});

test("Email contact cannot be updated or deleted", () => {
  const db = createDatabase();

  try {
    db.prepare(`
      INSERT INTO registration_cases (case_id)
      VALUES ('case-1')
    `).run();

    db.prepare(`
      INSERT INTO identity_claims (claim_id)
      VALUES ('claim-1')
    `).run();

    db.prepare(`
      INSERT INTO registration_email_contacts (
        contact_id,
        case_id,
        claim_id,
        key_version,
        nonce,
        ciphertext
      )
      VALUES (
        'contact-1',
        'case-1',
        'claim-1',
        'V1',
        'AAAAAAAAAAAAAAAA',
        'AAAAAAAAAAAAAAAAAAAAAA'
      )
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE registration_email_contacts
        SET ciphertext = 'changed'
        WHERE contact_id = 'contact-1'
      `).run();
    }, /immutable/);

    assert.throws(() => {
      db.prepare(`
        DELETE FROM registration_email_contacts
        WHERE contact_id = 'contact-1'
      `).run();
    }, /cannot be deleted/);
  } finally {
    db.close();
  }
});

