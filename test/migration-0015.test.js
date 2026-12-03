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

const migration015 = readFileSync(
  new URL("../migrations/0015_registration_lifecycle_foundation.sql", import.meta.url),
  "utf8"
);

function createDatabase() {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(migration002);
  db.exec(migration003);
  db.exec(migration015);
  return db;
}

function addIndividual(db, individualId) {
  db.prepare(`
    INSERT INTO individuals (
      individual_id,
      created_by,
      updated_by
    )
    VALUES (?, 'test', 'test')
  `).run(individualId);
}

function addCase(db, caseId, individualId, status = "DRAFT") {
  db.prepare(`
    INSERT INTO registration_cases (
      case_id,
      individual_id,
      registration_status,
      created_by,
      updated_by
    )
    VALUES (?, ?, ?, 'test', 'test')
  `).run(caseId, individualId, status);
}

test("Migration 0015 creates registration profile table", () => {
  const db = createDatabase();

  try {
    const result = db.prepare(`
      SELECT name
      FROM sqlite_master
      WHERE type = 'table'
        AND name = 'registration_case_profiles'
    `).get();

    assert.ok(result);
  } finally {
    db.close();
  }
});

test("Method A profile can be stored without issuing country", () => {
  const db = createDatabase();

  try {
    addIndividual(db, "individual-a");
    addCase(db, "case-a", "individual-a");

    db.prepare(`
      INSERT INTO registration_case_profiles (
        case_id,
        registration_method,
        workflow_stage
      )
      VALUES (?, 'METHOD_A', 'DRAFT')
    `).run("case-a");

    const result = db.prepare(`
      SELECT registration_method, issuing_country_code
      FROM registration_case_profiles
      WHERE case_id = ?
    `).get("case-a");

    assert.equal(result.registration_method, "METHOD_A");
    assert.equal(result.issuing_country_code, null);
  } finally {
    db.close();
  }
});

test("Method B profile requires an issuing country", () => {
  const db = createDatabase();

  try {
    addIndividual(db, "individual-b");
    addCase(db, "case-b", "individual-b");

    assert.throws(() => {
      db.prepare(`
        INSERT INTO registration_case_profiles (
          case_id,
          registration_method,
          workflow_stage
        )
        VALUES (?, 'METHOD_B', 'DRAFT')
      `).run("case-b");
    }, /CHECK constraint failed/);
  } finally {
    db.close();
  }
});

test("Method B profile accepts a two-letter issuing country", () => {
  const db = createDatabase();

  try {
    addIndividual(db, "individual-c");
    addCase(db, "case-c", "individual-c");

    assert.doesNotThrow(() => {
      db.prepare(`
        INSERT INTO registration_case_profiles (
          case_id,
          registration_method,
          issuing_country_code,
          workflow_stage
        )
        VALUES (?, 'METHOD_B', 'MY', 'DRAFT')
      `).run("case-c");
    });
  } finally {
    db.close();
  }
});

test("One Individual cannot have two active Registration Cases", () => {
  const db = createDatabase();

  try {
    addIndividual(db, "individual-duplicate");
    addCase(db, "case-first", "individual-duplicate");

    assert.throws(() => {
      addCase(db, "case-second", "individual-duplicate");
    }, /already has an active Registration Case/);
  } finally {
    db.close();
  }
});

test("A new Registration Case is allowed after the previous case is rejected", () => {
  const db = createDatabase();

  try {
    addIndividual(db, "individual-retry");
    addCase(db, "case-old", "individual-retry");

    db.prepare(`
      UPDATE registration_cases
      SET registration_status = 'REJECTED'
      WHERE case_id = 'case-old'
    `).run();

    assert.doesNotThrow(() => {
      addCase(db, "case-new", "individual-retry");
    });
  } finally {
    db.close();
  }
});

test("A new Registration Case is allowed after the previous case is closed", () => {
  const db = createDatabase();

  try {
    addIndividual(db, "individual-closed");
    addCase(db, "case-closed", "individual-closed");

    db.prepare(`
      UPDATE registration_cases
      SET registration_status = 'CLOSED'
      WHERE case_id = 'case-closed'
    `).run();

    assert.doesNotThrow(() => {
      addCase(db, "case-after-closed", "individual-closed");
    });
  } finally {
    db.close();
  }
});

test("Registration method and issuing country cannot be changed", () => {
  const db = createDatabase();

  try {
    addIndividual(db, "individual-immutable");
    addCase(db, "case-immutable", "individual-immutable");

    db.prepare(`
      INSERT INTO registration_case_profiles (
        case_id,
        registration_method,
        workflow_stage
      )
      VALUES ('case-immutable', 'METHOD_A', 'DRAFT')
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE registration_case_profiles
        SET registration_method = 'METHOD_B',
            issuing_country_code = 'MY'
        WHERE case_id = 'case-immutable'
      `).run();
    }, /immutable/);
  } finally {
    db.close();
  }
});

test("Registration profile cannot be deleted", () => {
  const db = createDatabase();

  try {
    addIndividual(db, "individual-retain");
    addCase(db, "case-retain", "individual-retain");

    db.prepare(`
      INSERT INTO registration_case_profiles (
        case_id,
        registration_method,
        workflow_stage
      )
      VALUES ('case-retain', 'METHOD_A', 'DRAFT')
    `).run();

    assert.throws(() => {
      db.prepare(`
        DELETE FROM registration_case_profiles
        WHERE case_id = 'case-retain'
      `).run();
    }, /cannot be deleted/);
  } finally {
    db.close();
  }
});
