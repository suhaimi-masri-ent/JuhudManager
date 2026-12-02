import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migration002 = readFileSync(
  new URL("../migrations/0002_core_entities.sql", import.meta.url),
  "utf8"
);

const migration009 = readFileSync(
  new URL("../migrations/0009_user_authentication.sql", import.meta.url),
  "utf8"
);

const migration010 = readFileSync(
  new URL("../migrations/0010_password_reset_recovery.sql", import.meta.url),
  "utf8"
);

const migration011 = readFileSync(
  new URL("../migrations/0011_password_reset_api_recovery.sql", import.meta.url),
  "utf8"
);

function createDatabase(include011 = true) {
  const db = new DatabaseSync(":memory:");

  db.exec("PRAGMA foreign_keys = ON;");
  db.exec(migration002);
  db.exec(migration009);
  db.exec(migration010);

  if (include011) {
    db.exec(migration011);
  }

  return db;
}

function addAccount(db, userId, status = "ACTIVE") {
  db.prepare(`
    INSERT INTO user_accounts (
      user_id,
      account_status,
      created_by,
      updated_by
    )
    VALUES (?, ?, 'test', 'test')
  `).run(userId, status);

  if (status !== "DISABLED") {
    db.prepare(`
      INSERT INTO user_credentials (
        credential_id,
        user_id,
        password_hash,
        hash_algorithm,
        hash_parameters_json,
        credential_version,
        created_by,
        updated_by
      )
      VALUES (?, ?, ?, 'ARGON2ID', ?, 1, 'test', 'test')
    `).run(
      `credential-${userId}`,
      userId,
      "x".repeat(60),
      JSON.stringify({
        memory: 65536,
        iterations: 3
      })
    );
  }
}

function addResetToken(db, userId, tokenId, deliveryStatus = "PENDING") {
  const issuedAt = new Date().toISOString();
  const expiresAt = new Date(
    Date.now() + 15 * 60 * 1000
  ).toISOString();

  db.prepare(`
    INSERT INTO password_reset_tokens (
      reset_token_id,
      user_id,
      token_digest,
      credential_version,
      issued_at,
      expires_at,
      created_by,
      delivery_status
    )
    VALUES (?, ?, ?, 1, ?, ?, 'test', ?)
  `).run(
    tokenId,
    userId,
    tokenId.padEnd(64, "x"),
    issuedAt,
    expiresAt,
    deliveryStatus
  );
}

test("Migration 0011 adds delivery_status", () => {
  const db = createDatabase();

  try {
    const columns = db.prepare(`
      PRAGMA table_info(password_reset_tokens)
    `).all();

    assert.ok(
      columns.some(column => column.name === "delivery_status")
    );
  } finally {
    db.close();
  }
});

test("Existing tokens remain SENT after migration", () => {
  const db = createDatabase(false);

  try {
    addAccount(db, "legacy-user");

    const issuedAt = new Date().toISOString();
    const expiresAt = new Date(
      Date.now() + 15 * 60 * 1000
    ).toISOString();

    db.prepare(`
      INSERT INTO password_reset_tokens (
        reset_token_id,
        user_id,
        token_digest,
        credential_version,
        issued_at,
        expires_at,
        created_by
      )
      VALUES (?, ?, ?, 1, ?, ?, 'test')
    `).run(
      "legacy-token",
      "legacy-user",
      "legacy-token".padEnd(64, "x"),
      issuedAt,
      expiresAt
    );

    db.exec(migration011);

    const result = db.prepare(`
      SELECT delivery_status
      FROM password_reset_tokens
      WHERE reset_token_id = 'legacy-token'
    `).get();

    assert.equal(result.delivery_status, "SENT");
  } finally {
    db.close();
  }
});

test("New tokens must explicitly start as PENDING", () => {
  const db = createDatabase();

  try {
    addAccount(db, "pending-user");

    assert.throws(() => {
      const issuedAt = new Date().toISOString();
      const expiresAt = new Date(
        Date.now() + 15 * 60 * 1000
      ).toISOString();

      db.prepare(`
        INSERT INTO password_reset_tokens (
          reset_token_id,
          user_id,
          token_digest,
          credential_version,
          issued_at,
          expires_at,
          created_by
        )
        VALUES (?, ?, ?, 1, ?, ?, 'test')
      `).run(
        "missing-status",
        "pending-user",
        "missing-status".padEnd(64, "x"),
        issuedAt,
        expiresAt
      );
    }, /must start as PENDING/);
  } finally {
    db.close();
  }
});

test("PENDING token cannot be consumed", () => {
  const db = createDatabase();

  try {
    addAccount(db, "pending-user");
    addResetToken(db, "pending-user", "pending-token");

    assert.throws(() => {
      db.prepare(`
        UPDATE password_reset_tokens
        SET consumed_at = ?
        WHERE reset_token_id = 'pending-token'
      `).run(new Date().toISOString());
    }, /not been delivered/);
  } finally {
    db.close();
  }
});

test("SENT token can be consumed", () => {
  const db = createDatabase();

  try {
    addAccount(db, "sent-user");
    addResetToken(db, "sent-user", "sent-token");

    db.prepare(`
      UPDATE password_reset_tokens
      SET delivery_status = 'SENT'
      WHERE reset_token_id = 'sent-token'
    `).run();

    db.prepare(`
      UPDATE password_reset_tokens
      SET consumed_at = ?
      WHERE reset_token_id = 'sent-token'
    `).run(new Date().toISOString());

    const result = db.prepare(`
      SELECT delivery_status, consumed_at
      FROM password_reset_tokens
      WHERE reset_token_id = 'sent-token'
    `).get();

    assert.equal(result.delivery_status, "SENT");
    assert.ok(result.consumed_at);
  } finally {
    db.close();
  }
});

test("FAILED token cannot be consumed", () => {
  const db = createDatabase();

  try {
    addAccount(db, "failed-user");
    addResetToken(db, "failed-user", "failed-token");

    db.prepare(`
      UPDATE password_reset_tokens
      SET delivery_status = 'FAILED'
      WHERE reset_token_id = 'failed-token'
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE password_reset_tokens
        SET consumed_at = ?
        WHERE reset_token_id = 'failed-token'
      `).run(new Date().toISOString());
    }, /not been delivered/);
  } finally {
    db.close();
  }
});

test("Delivery status cannot move backwards", () => {
  const db = createDatabase();

  try {
    addAccount(db, "transition-user");
    addResetToken(db, "transition-user", "transition-token");

    db.prepare(`
      UPDATE password_reset_tokens
      SET delivery_status = 'SENT'
      WHERE reset_token_id = 'transition-token'
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE password_reset_tokens
        SET delivery_status = 'FAILED'
        WHERE reset_token_id = 'transition-token'
      `).run();
    }, /Invalid password reset delivery status transition/);
  } finally {
    db.close();
  }
});

test("DISABLED account cannot mark a pending token as SENT", () => {
  const db = createDatabase();

  try {
    addAccount(db, "disabled-user");
    addResetToken(db, "disabled-user", "disabled-token");

    db.prepare(`
      UPDATE user_accounts
      SET account_status = 'DISABLED'
      WHERE user_id = 'disabled-user'
    `).run();

    assert.throws(() => {
      db.prepare(`
        UPDATE password_reset_tokens
        SET delivery_status = 'SENT'
        WHERE reset_token_id = 'disabled-token'
      `).run();
    }, /not eligible for password reset delivery/);
  } finally {
    db.close();
  }
});

test("FAILED token can be revoked and remains unusable", () => {
  const db = createDatabase();

  try {
    addAccount(db, "revoke-user");
    addResetToken(db, "revoke-user", "revoke-token");

    const now = new Date().toISOString();

    db.prepare(`
      UPDATE password_reset_tokens
      SET delivery_status = 'FAILED'
      WHERE reset_token_id = 'revoke-token'
    `).run();

    db.prepare(`
      UPDATE password_reset_tokens
      SET revoked_at = ?,
          revocation_reason = 'EMAIL_DELIVERY_FAILED'
      WHERE reset_token_id = 'revoke-token'
    `).run(now);

    assert.throws(() => {
      db.prepare(`
        UPDATE password_reset_tokens
        SET delivery_status = 'SENT'
        WHERE reset_token_id = 'revoke-token'
      `).run();
    }, /terminal|Invalid password reset delivery status transition/);
  } finally {
    db.close();
  }
});
