import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import worker from "../src/index.js";

const SECRET = "integration-session-secret-at-least-32-bytes";
const NOW = "2026-12-03T12:00:00.000Z";

const migrations = [
  "0002_core_entities.sql",
  "0008_audit_and_idempotency.sql",
  "0009_user_authentication.sql",
  "0016_admin_role_assignments.sql"
].map(name =>
  readFileSync(new URL(`../migrations/${name}`, import.meta.url), "utf8")
);

function tokenDigest(secret, purpose, value) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  ).then(key =>
    crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`JUHUDMANAGER:${purpose}:${value}`)
    )
  ).then(signature =>
    Array.from(new Uint8Array(signature))
      .map(byte => byte.toString(16).padStart(2, "0"))
      .join("")
  );
}

class D1Statement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.values = [];
  }

  bind(...values) {
    this.values = values;
    return this;
  }

  async first() {
    return this.db.prepare(this.sql).get(...this.values) ?? null;
  }

  async all() {
    return {
      results: this.db.prepare(this.sql).all(...this.values)
    };
  }

  async run() {
    return this.db.prepare(this.sql).run(...this.values);
  }
}

class SQLiteD1 {
  constructor(db) {
    this.sqlite = db;
  }

  prepare(sql) {
    return new D1Statement(this.sqlite, sql);
  }

  async batch(statements) {
    this.sqlite.exec("BEGIN IMMEDIATE");

    try {
      const results = statements.map(statement =>
        this.sqlite.prepare(statement.sql).run(...statement.values)
      );

      this.sqlite.exec("COMMIT");
      return results;
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }
}

async function createFixture() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");

  for (const migration of migrations) {
    sqlite.exec(migration);
  }

  const users = [
    ["super-1", "ACTIVE"],
    ["admin-1", "ACTIVE"],
    ["target-1", "ACTIVE"],
    ["disabled-1", "DISABLED"]
  ];

for (const [userId, status] of users) {
  sqlite.prepare(`
    INSERT INTO user_accounts (
      user_id,
      account_status,
      created_by,
      updated_by
    )
    VALUES (?, ?, 'integration-test', 'integration-test')
  `).run(userId, status);

  // DISABLED accounts must not receive credentials.
  if (status !== "DISABLED") {
    sqlite.prepare(`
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
      VALUES (?, ?, ?, 'ARGON2ID', '{}', 1, 'test', 'test')
    `).run(`credential-${userId}`, userId, "x".repeat(32));
  }
}
  sqlite.prepare(`
    INSERT INTO admin_role_assignments (
      assignment_id,
      user_id,
      role_code,
      scope_type,
      country_code,
      assignment_status,
      granted_by,
      granted_at
    )
    VALUES (
      'super-role-1',
      'super-1',
      'SUPER_ADMIN',
      'GLOBAL',
      NULL,
      'ACTIVE',
      'bootstrap',
      ?
    )
  `).run(NOW);

  sqlite.prepare(`
    INSERT INTO admin_role_assignments (
      assignment_id,
      user_id,
      role_code,
      scope_type,
      country_code,
      assignment_status,
      granted_by,
      granted_at
    )
    VALUES (
      'country-role-1',
      'admin-1',
      'ADMIN',
      'COUNTRY',
      'MY',
      'ACTIVE',
      'super-1',
      ?
    )
  `).run(NOW);

  const rawTokens = {
    super: "super-admin-integration-token-12345678901234567890",
    admin: "country-admin-integration-token-12345678901234567890"
  };

  const sessions = [
    ["session-super", "super-1", rawTokens.super],
    ["session-admin", "admin-1", rawTokens.admin]
  ];

  for (const [sessionId, userId, rawToken] of sessions) {
    const hash = await tokenDigest(SECRET, "SESSION_TOKEN", rawToken);

    sqlite.prepare(`
      INSERT INTO user_sessions (
        session_id,
        user_id,
        token_hash,
        credential_version,
        created_at,
        last_seen_at,
        idle_expires_at,
        absolute_expires_at,
        created_by
      )
      VALUES (?, ?, ?, 1, ?, ?, ?, ?, 'integration-test')
    `).run(
      sessionId,
      userId,
      hash,
      NOW,
      NOW,
      "2026-12-03T12:30:00.000Z",
      "2026-12-04T00:00:00.000Z"
    );
  }

  return {
    db: new SQLiteD1(sqlite),
    sqlite,
    rawTokens
  };
}

async function callApi(db, path, {
  token,
  body = {},
  method = "POST"
} = {}) {
  const headers = {
    "Content-Type": "application/json"
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const request = new Request(`https://core.test${path}`, {
    method,
    headers,
    body: method === "GET" ? undefined : JSON.stringify(body)
  });

  return worker.fetch(request, {
    DB: db,
    SESSION_TOKEN_HMAC_SECRET: SECRET,
    ALLOWED_ORIGIN: "https://core.test",
    APP_ENV: "test"
  });
}

async function responseBody(response) {
  return response.json();
}

test("Unauthenticated caller cannot appoint an Admin", async () => {
  const fixture = await createFixture();

  try {
    const response = await callApi(
      fixture.db,
      "/admin/roles/admin",
      {
        body: {
          targetUserId: "target-1",
          countryCode: "MY"
        }
      }
    );

    assert.equal(response.status, 401);

    const body = await responseBody(response);
    assert.equal(body.error.code, "AUTHENTICATION_REQUIRED");
  } finally {
    fixture.sqlite.close();
  }
});

test("Country ADMIN cannot appoint another Admin", async () => {
  const fixture = await createFixture();

  try {
    const response = await callApi(
      fixture.db,
      "/admin/roles/admin",
      {
        token: fixture.rawTokens.admin,
        body: {
          targetUserId: "target-1",
          countryCode: "MY"
        }
      }
    );

    assert.equal(response.status, 403);

    const body = await responseBody(response);
    assert.equal(body.error.code, "SUPER_ADMIN_REQUIRED");

    const count = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM admin_role_assignments
      WHERE user_id = 'target-1'
    `).get();

    assert.equal(count.total, 0);
  } finally {
    fixture.sqlite.close();
  }
});

test("SUPER_ADMIN can appoint an ACTIVE user and audit is recorded", async () => {
  const fixture = await createFixture();

  try {
    const response = await callApi(
      fixture.db,
      "/admin/roles/admin",
      {
        token: fixture.rawTokens.super,
        body: {
          targetUserId: "target-1",
          countryCode: "my",
          reason: "Pelantikan pentadbiran negara"
        }
      }
    );

    assert.equal(response.status, 201);

    const body = await responseBody(response);
    assert.equal(body.success, true);
    assert.equal(body.assignment.role_code, "ADMIN");
    assert.equal(body.assignment.country_code, "MY");
    assert.equal(body.assignment.assignment_status, "ACTIVE");
    assert.equal(body.assignment.granted_by, "super-1");

    const audit = fixture.sqlite.prepare(`
      SELECT action, actor_type, actor_id, entity_id
      FROM audit_events
      WHERE action = 'COUNTRY_ADMIN_GRANTED'
    `).get();

    assert.equal(audit.actor_type, "SUPER_ADMIN");
    assert.equal(audit.actor_id, "super-1");
    assert.equal(audit.entity_id, body.assignment.assignment_id);
  } finally {
    fixture.sqlite.close();
  }
});

test("SUPER_ADMIN cannot appoint a DISABLED account", async () => {
  const fixture = await createFixture();

  try {
    const response = await callApi(
      fixture.db,
      "/admin/roles/admin",
      {
        token: fixture.rawTokens.super,
        body: {
          targetUserId: "disabled-1",
          countryCode: "MY"
        }
      }
    );

    assert.equal(response.status, 409);

    const body = await responseBody(response);
    assert.equal(body.error.code, "TARGET_ACCOUNT_NOT_ACTIVE");

    const count = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM admin_role_assignments
      WHERE user_id = 'disabled-1'
    `).get();

    assert.equal(count.total, 0);
  } finally {
    fixture.sqlite.close();
  }
});

test("SUPER_ADMIN revocation requires a reason", async () => {
  const fixture = await createFixture();

  try {
    const response = await callApi(
      fixture.db,
      "/admin/roles/country-role-1/revoke",
      {
        token: fixture.rawTokens.super,
        body: {
          reason: "   "
        }
      }
    );

    assert.equal(response.status, 400);

    const body = await responseBody(response);
    assert.equal(body.error.code, "REVOCATION_REASON_REQUIRED");

    const role = fixture.sqlite.prepare(`
      SELECT assignment_status
      FROM admin_role_assignments
      WHERE assignment_id = 'country-role-1'
    `).get();

    assert.equal(role.assignment_status, "ACTIVE");
  } finally {
    fixture.sqlite.close();
  }
});

test("SUPER_ADMIN can revoke an Admin and audit is recorded", async () => {
  const fixture = await createFixture();

  try {
    const response = await callApi(
      fixture.db,
      "/admin/roles/country-role-1/revoke",
      {
        token: fixture.rawTokens.super,
        body: {
          reason: "Pelantikan ditarik balik selepas semakan"
        }
      }
    );

    assert.equal(response.status, 200);

    const body = await responseBody(response);
    assert.equal(body.success, true);
    assert.equal(body.assignment.assignment_status, "REVOKED");
    assert.equal(body.assignment.revoked_by, "super-1");

    const audit = fixture.sqlite.prepare(`
      SELECT action, actor_type, actor_id, reason
      FROM audit_events
      WHERE action = 'COUNTRY_ADMIN_REVOKED'
    `).get();

    assert.equal(audit.actor_type, "SUPER_ADMIN");
    assert.equal(audit.actor_id, "super-1");
    assert.equal(
      audit.reason,
      "Pelantikan ditarik balik selepas semakan"
    );
  } finally {
    fixture.sqlite.close();
  }
});

test("Repeated revocation is rejected and history remains unchanged", async () => {
  const fixture = await createFixture();

  try {
    const first = await callApi(
      fixture.db,
      "/admin/roles/country-role-1/revoke",
      {
        token: fixture.rawTokens.super,
        body: {
          reason: "Penarikan balik pertama"
        }
      }
    );

    assert.equal(first.status, 200);

    const second = await callApi(
      fixture.db,
      "/admin/roles/country-role-1/revoke",
      {
        token: fixture.rawTokens.super,
        body: {
          reason: "Percubaan kedua"
        }
      }
    );

    assert.equal(second.status, 409);

    const role = fixture.sqlite.prepare(`
      SELECT assignment_status, reason, revoked_by
      FROM admin_role_assignments
      WHERE assignment_id = 'country-role-1'
    `).get();

    assert.equal(role.assignment_status, "REVOKED");
    assert.equal(role.revoked_by, "super-1");

    const auditCount = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM audit_events
      WHERE action = 'COUNTRY_ADMIN_REVOKED'
    `).get();

    assert.equal(auditCount.total, 1);
  } finally {
    fixture.sqlite.close();
  }
});
