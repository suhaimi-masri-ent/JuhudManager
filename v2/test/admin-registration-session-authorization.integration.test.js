
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

const sessions = new Map();

mock.module("../src/auth/sessions.js", {
  exports: {
    async authenticateSession({ token }) {
      return sessions.get(token) ?? null;
    }
  }
});

mock.module("../src/auth/admin-assisted-recovery.js", {
  exports: {
    async approveAdminAssistedRecovery() {
      throw new Error("Must not be called.");
    },
    async issueAdminAssistedRecoveryToken() {
      throw new Error("Must not be called.");
    }
  }
});

const { handleAdminRegistrationRequest } = await import(
  "../src/routes/admin-registrations.js"
);

const IDS = {
  superAdmin: "11111111-1111-4111-8111-111111111111",
  countryAdmin: "22222222-2222-4222-8222-222222222222",
  ordinaryUser: "33333333-3333-4333-8333-333333333333",
  myRegistration: "44444444-4444-4444-8444-444444444444",
  sgRegistration: "55555555-5555-4555-8555-555555555555"
};

const TOKENS = {
  superAdmin: "s".repeat(43),
  countryAdmin: "a".repeat(43),
  ordinaryUser: "u".repeat(43),
  limitedAdmin: "l".repeat(43),
  invalid: "x".repeat(43)
};

let sqlite;
let env;

function createD1Adapter(database) {
  return {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async all() {
              return {
                results: database.prepare(sql).all(...values)
              };
            },

            async first() {
              return database.prepare(sql).get(...values) ?? null;
            },

            async run() {
              const result = database.prepare(sql).run(...values);

              return {
                meta: {
                  changes: Number(result.changes)
                }
              };
            }
          };
        }
      };
    }
  };
}

function setupDatabase() {
  sqlite = new DatabaseSync(":memory:");

  sqlite.exec(`
    CREATE TABLE roles (
      role_id TEXT PRIMARY KEY,
      role_code TEXT NOT NULL
    );

    CREATE TABLE user_roles (
      user_id TEXT NOT NULL,
      role_id TEXT NOT NULL
    );

    CREATE TABLE countries (
      country_id TEXT PRIMARY KEY,
      country_status TEXT NOT NULL
    );

    CREATE TABLE user_country_assignments (
      user_id TEXT NOT NULL,
      country_id TEXT NOT NULL,
      assignment_role_code TEXT NOT NULL,
      assignment_status TEXT NOT NULL
    );

    CREATE TABLE users (
      user_id TEXT PRIMARY KEY,
      full_name TEXT,
      email TEXT,
      account_status TEXT NOT NULL,
      created_at TEXT,
      updated_at TEXT
    );

    CREATE TABLE user_registration_reviews (
      user_id TEXT PRIMARY KEY,
      registration_method TEXT NOT NULL,
      registration_country_id TEXT NOT NULL,
      registration_status TEXT NOT NULL,
      created_at TEXT,
      updated_at TEXT,
      reviewed_by TEXT,
      reviewed_at TEXT,
      rejection_reason TEXT,
      cancellation_reason TEXT,
      admin_assisted_recovery_at TEXT,
      admin_assisted_recovery_by TEXT,
      admin_assisted_recovery_method TEXT
    );

    INSERT INTO roles (role_id, role_code)
    VALUES
      ('role-super', 'SUPER_ADMIN'),
      ('role-admin', 'ADMIN');

    INSERT INTO user_roles (user_id, role_id)
    VALUES
      ('${IDS.superAdmin}', 'role-super'),
      ('${IDS.countryAdmin}', 'role-admin'),
      ('${IDS.ordinaryUser}', 'role-admin'),
      ('${IDS.superAdmin}', 'role-admin');

    INSERT INTO countries (country_id, country_status)
    VALUES
      ('MY', 'ACTIVE'),
      ('SG', 'ACTIVE');

    INSERT INTO user_country_assignments (
      user_id,
      country_id,
      assignment_role_code,
      assignment_status
    )
    VALUES (
      '${IDS.countryAdmin}',
      'MY',
      'ADMIN',
      'ACTIVE'
    );

    INSERT INTO users (
      user_id, full_name, email, account_status, created_at, updated_at
    )
    VALUES
      ('${IDS.myRegistration}', 'MY Applicant', 'my@example.test',
       'DISABLED', '2026-12-02', '2026-12-02'),
      ('${IDS.sgRegistration}', 'SG Applicant', 'sg@example.test',
       'DISABLED', '2026-12-02', '2026-12-02');

    INSERT INTO user_registration_reviews (
      user_id, registration_method, registration_country_id,
      registration_status, created_at, updated_at
    )
    VALUES
      ('${IDS.myRegistration}', 'METHOD_A', 'MY',
       'PENDING_REVIEW', '2026-12-02', '2026-12-02'),
      ('${IDS.sgRegistration}', 'METHOD_A', 'SG',
       'PENDING_REVIEW', '2026-12-02', '2026-12-02');
  `);

  env = {
    DB: createD1Adapter(sqlite)
  };

  sessions.clear();

  sessions.set(TOKENS.superAdmin, {
    userId: IDS.superAdmin,
    authenticated: true,
    accessLevel: "FULL"
  });

  sessions.set(TOKENS.countryAdmin, {
    userId: IDS.countryAdmin,
    authenticated: true,
    accessLevel: "FULL"
  });

  sessions.set(TOKENS.ordinaryUser, {
    userId: IDS.ordinaryUser,
    authenticated: true,
    accessLevel: "FULL"
  });

  sessions.set(TOKENS.limitedAdmin, {
    userId: IDS.countryAdmin,
    authenticated: true,
    accessLevel: "LIMITED"
  });
}

function makeRequest(token, includeAuthorization = true) {
  return new Request("https://example.test/admin/registrations", {
    method: "GET",
    headers: includeAuthorization
      ? { Authorization: `Bearer ${token}` }
      : {}
  });
}

async function send(token, includeAuthorization = true) {
  const request = makeRequest(token, includeAuthorization);

  return handleAdminRegistrationRequest(
    request,
    env,
    new URL(request.url)
  );
}

test.beforeEach(() => {
  if (sqlite) {
    sqlite.close();
  }

  setupDatabase();
});

test.after(() => {
  if (sqlite) {
    sqlite.close();
  }
});

test("Request without an Authorization header is rejected", async () => {
  const response = await send("", false);

  assert.equal(response.status, 401);
});

test("Invalid or expired session token is rejected", async () => {
  const response = await send(TOKENS.invalid);

  assert.equal(response.status, 401);
});

test("FULL access without an actual administrator role is rejected", async () => {
  const response = await send(TOKENS.invalid);

  assert.equal(response.status, 401);

  sessions.set(TOKENS.ordinaryUser, {
    userId: IDS.ordinaryUser,
    authenticated: true,
    accessLevel: "FULL"
  });

  // Remove the user's ADMIN role to model an ordinary FULL-access user.
  sqlite.prepare(`
    DELETE FROM user_roles
    WHERE user_id = ?
  `).run(IDS.ordinaryUser);

  const ordinary = await send(TOKENS.ordinaryUser);

  assert.equal(ordinary.status, 403);
});

test("LIMITED-access administrator is rejected", async () => {
  const response = await send(TOKENS.limitedAdmin);

  assert.equal(response.status, 403);
});

test("ADMIN without an active country assignment sees no registrations", async () => {
  sqlite.prepare(`
    DELETE FROM user_country_assignments
    WHERE user_id = ?
  `).run(IDS.countryAdmin);

  const response = await send(TOKENS.countryAdmin);

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.count, 0);
  assert.deepEqual(body.registrations, []);
});

test("User with both ADMIN and SUPER_ADMIN roles receives global scope", async () => {
  const response = await send(TOKENS.superAdmin);

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.count, 2);

  const countries = body.registrations.map(
    item => item.registrationMethod
  );

  assert.equal(countries.length, 2);
});
