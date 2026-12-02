
import test, { mock } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";

const sessions = new Map();

const assistedCalls = {
  approve: 0,
  issueToken: 0
};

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
      assistedCalls.approve++;
      throw new Error("Assisted recovery helper must not be called.");
    },
    async issueAdminAssistedRecoveryToken() {
      assistedCalls.issueToken++;
      throw new Error("Recovery token helper must not be called.");
    }
  }
});

const { handleAdminRegistrationRequest } = await import(
  "../src/routes/admin-registrations.js"
);

const IDS = {
  superAdmin: "11111111-1111-4111-8111-111111111111",
  countryAdmin: "22222222-2222-4222-8222-222222222222",
  myMethodA: "33333333-3333-4333-8333-333333333333",
  sgMethodA: "44444444-4444-4444-8444-444444444444",
  myLegacy: "55555555-5555-4555-8555-555555555555",
  sgLegacy: "66666666-6666-4666-8666-666666666666"
};

const TOKENS = {
  superAdmin: "s".repeat(43),
  countryAdmin: "a".repeat(43)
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

function seedRegistration(userId, method, countryId) {
  sqlite.prepare(`
    INSERT INTO users (
      user_id,
      full_name,
      email,
      account_status,
      created_at,
      updated_at
    )
    VALUES (?, ?, ?, 'DISABLED', '2026-12-01', '2026-12-01')
  `).run(
    userId,
    `Test ${method} ${countryId}`,
    `${userId}@example.test`
  );

  sqlite.prepare(`
    INSERT INTO user_registration_reviews (
      user_id,
      registration_method,
      registration_country_id,
      registration_status,
      created_at,
      updated_at
    )
    VALUES (?, ?, ?, 'PENDING_REVIEW', '2026-12-01', '2026-12-01')
  `).run(userId, method, countryId);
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

    CREATE TABLE user_registration_identity_details (
      detail_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      identity_type TEXT,
      country_code TEXT,
      identity_status TEXT,
      created_at TEXT,
      updated_at TEXT,
      released_at TEXT,
      released_by TEXT,
      release_reason TEXT
    );

    INSERT INTO roles (role_id, role_code)
    VALUES
      ('role-super', 'SUPER_ADMIN'),
      ('role-admin', 'ADMIN');

    INSERT INTO user_roles (user_id, role_id)
    VALUES
      ('${IDS.superAdmin}', 'role-super'),
      ('${IDS.countryAdmin}', 'role-admin');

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
  `);

  seedRegistration(IDS.myMethodA, "METHOD_A", "MY");
  seedRegistration(IDS.sgMethodA, "METHOD_A", "SG");
  seedRegistration(IDS.myLegacy, "LEGACY", "MY");
  seedRegistration(IDS.sgLegacy, "LEGACY", "SG");

  env = {
    DB: createD1Adapter(sqlite),
    HMAC_SECRET: "integration-test-hmac-secret",
    ENCRYPTION_KEY: "integration-test-encryption-key"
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

  assistedCalls.approve = 0;
  assistedCalls.issueToken = 0;
}

function requestFor(path, token, method = "GET", body = undefined) {
  return new Request(`https://example.test${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body === undefined
        ? {}
        : { "Content-Type": "application/json" })
    },
    ...(body === undefined
      ? {}
      : { body: JSON.stringify(body) })
  });
}

async function send(path, token, method = "GET", body = undefined) {
  const request = requestFor(path, token, method, body);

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

test("Super Admin can list Method A and LEGACY registrations globally", async () => {
  const response = await send(
    "/admin/registrations",
    TOKENS.superAdmin
  );

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.count, 4);

  const methods = body.registrations.map(
    item => item.registrationMethod
  );

  assert.equal(
    methods.filter(method => method === "METHOD_A").length,
    2
  );

  assert.equal(
    methods.filter(method => method === "LEGACY").length,
    2
  );
});

test("Country Admin can list only assigned-country Method A registrations", async () => {
  const response = await send(
    "/admin/registrations",
    TOKENS.countryAdmin
  );

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.count, 1);
  assert.equal(body.registrations[0].userId, IDS.myMethodA);
  assert.equal(body.registrations[0].registrationMethod, "METHOD_A");
});

test("Country Admin cannot read another country's or LEGACY registration details", async () => {
  for (const userId of [
    IDS.sgMethodA,
    IDS.myLegacy,
    IDS.sgLegacy
  ]) {
    const response = await send(
      `/admin/registrations/${userId}`,
      TOKENS.countryAdmin
    );

    assert.equal(response.status, 404);
  }

  const allowed = await send(
    `/admin/registrations/${IDS.myMethodA}`,
    TOKENS.countryAdmin
  );

  assert.equal(allowed.status, 200);
});

test("Country Admin can approve own-country Method A but cannot approve another country", async () => {
  const denied = await send(
    `/admin/registrations/${IDS.sgMethodA}/approve`,
    TOKENS.countryAdmin,
    "POST"
  );

  assert.equal(denied.status, 409);

  const unchanged = sqlite.prepare(`
    SELECT registration_status
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.sgMethodA);

  assert.equal(unchanged.registration_status, "PENDING_REVIEW");

  const allowed = await send(
    `/admin/registrations/${IDS.myMethodA}/approve`,
    TOKENS.countryAdmin,
    "POST"
  );

  assert.equal(allowed.status, 200);

  const approved = sqlite.prepare(`
    SELECT registration_status, reviewed_by
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myMethodA);

  assert.equal(approved.registration_status, "APPROVED");
  assert.equal(approved.reviewed_by, IDS.countryAdmin);
});

test("Country Admin cannot approve LEGACY registrations", async () => {
  const response = await send(
    `/admin/registrations/${IDS.myLegacy}/approve`,
    TOKENS.countryAdmin,
    "POST"
  );

  assert.equal(response.status, 409);

  const registration = sqlite.prepare(`
    SELECT registration_status
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myLegacy);

  assert.equal(registration.registration_status, "PENDING_REVIEW");
});

test("Country Admin cannot approve assisted recovery or issue recovery tokens", async () => {
  const approval = await send(
    `/admin/registrations/${IDS.myMethodA}/approve-assisted-recovery`,
    TOKENS.countryAdmin,
    "POST",
    {
      ownerVerified: true,
      verificationMethod: "DIRECT_CONTACT",
      reason: "Test authorization boundary"
    }
  );

  assert.equal(approval.status, 403);

  const token = await send(
    `/admin/registrations/${IDS.myMethodA}/issue-recovery-token`,
    TOKENS.countryAdmin,
    "POST"
  );

  assert.equal(token.status, 403);

  assert.equal(assistedCalls.approve, 0);
  assert.equal(assistedCalls.issueToken, 0);
});

test("Country Admin loses access when the country assignment is inactive", async () => {
  sqlite.prepare(`
    UPDATE user_country_assignments
    SET assignment_status = 'INACTIVE'
    WHERE user_id = ? AND country_id = 'MY'
  `).run(IDS.countryAdmin);

  const list = await send(
    "/admin/registrations",
    TOKENS.countryAdmin
  );

  assert.equal(list.status, 200);
  assert.equal((await list.json()).count, 0);

  const detail = await send(
    `/admin/registrations/${IDS.myMethodA}`,
    TOKENS.countryAdmin
  );

  assert.equal(detail.status, 404);

  const approval = await send(
    `/admin/registrations/${IDS.myMethodA}/approve`,
    TOKENS.countryAdmin,
    "POST"
  );

  assert.equal(approval.status, 409);

  const unchanged = sqlite.prepare(`
    SELECT registration_status
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myMethodA);

  assert.equal(unchanged.registration_status, "PENDING_REVIEW");
});

test("Country Admin loses access when the assigned country is inactive", async () => {
  sqlite.prepare(`
    UPDATE countries
    SET country_status = 'INACTIVE'
    WHERE country_id = 'MY'
  `).run();

  const list = await send(
    "/admin/registrations",
    TOKENS.countryAdmin
  );

  assert.equal(list.status, 200);
  assert.equal((await list.json()).count, 0);

  const detail = await send(
    `/admin/registrations/${IDS.myMethodA}`,
    TOKENS.countryAdmin
  );

  assert.equal(detail.status, 404);

  const approval = await send(
    `/admin/registrations/${IDS.myMethodA}/approve`,
    TOKENS.countryAdmin,
    "POST"
  );

  assert.equal(approval.status, 409);
});

test("Country Admin cannot correct identities for another country's registration", async () => {
  sqlite.prepare(`
    UPDATE user_registration_reviews
    SET registration_status = 'AWAITING_EMAIL_VERIFICATION'
    WHERE user_id = ?
  `).run(IDS.sgMethodA);

  const response = await send(
    `/admin/registrations/${IDS.sgMethodA}/recover-identities`,
    TOKENS.countryAdmin,
    "POST",
    {
      whatsapp: "+60123456789",
      ownerVerified: true,
      verificationMethod: "DIRECT_CONTACT",
      reason: "Testing country authorization boundary"
    }
  );

  assert.equal(response.status, 409);

  const unchanged = sqlite.prepare(`
    SELECT registration_status
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.sgMethodA);

  assert.equal(
    unchanged.registration_status,
    "AWAITING_EMAIL_VERIFICATION"
  );
});

test("Country Admin cannot correct identities for LEGACY registrations", async () => {
  sqlite.prepare(`
    UPDATE user_registration_reviews
    SET registration_status = 'AWAITING_EMAIL_VERIFICATION'
    WHERE user_id = ?
  `).run(IDS.myLegacy);

  const response = await send(
    `/admin/registrations/${IDS.myLegacy}/recover-identities`,
    TOKENS.countryAdmin,
    "POST",
    {
      whatsapp: "+60123456789",
      ownerVerified: true,
      verificationMethod: "DIRECT_CONTACT",
      reason: "Testing legacy authorization boundary"
    }
  );

  assert.equal(response.status, 409);

  const unchanged = sqlite.prepare(`
    SELECT registration_status
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myLegacy);

  assert.equal(
    unchanged.registration_status,
    "AWAITING_EMAIL_VERIFICATION"
  );
});

test("Reject registration requires a non-empty reason", async () => {
  for (const reason of [undefined, "", "   "]) {
    const response = await send(
      `/admin/registrations/${IDS.myMethodA}/reject`,
      TOKENS.superAdmin,
      "POST",
      reason === undefined ? {} : { reason }
    );

    assert.equal(response.status, 400);
  }

  const registration = sqlite.prepare(`
    SELECT registration_status
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myMethodA);

  assert.equal(registration.registration_status, "PENDING_REVIEW");
});

test("Reject registration rejects a reason longer than 1000 characters", async () => {
  const response = await send(
    `/admin/registrations/${IDS.myMethodA}/reject`,
    TOKENS.superAdmin,
    "POST",
    { reason: "x".repeat(1001) }
  );

  assert.equal(response.status, 400);

  const registration = sqlite.prepare(`
    SELECT registration_status
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myMethodA);

  assert.equal(registration.registration_status, "PENDING_REVIEW");
});

test("Country Admin can reject METHOD_A registration in assigned country", async () => {
  const response = await send(
    `/admin/registrations/${IDS.myMethodA}/reject`,
    TOKENS.countryAdmin,
    "POST",
    { reason: "  Registration information could not be verified.  " }
  );

  assert.equal(response.status, 200);

  const registration = sqlite.prepare(`
    SELECT registration_status, rejection_reason, reviewed_by, reviewed_at
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myMethodA);

  assert.equal(registration.registration_status, "REJECTED");
  assert.equal(
    registration.rejection_reason,
    "Registration information could not be verified."
  );
  assert.equal(registration.reviewed_by, IDS.countryAdmin);
  assert.ok(registration.reviewed_at);

  const user = sqlite.prepare(`
    SELECT user_id, account_status
    FROM users
    WHERE user_id = ?
  `).get(IDS.myMethodA);

  assert.ok(user);
  assert.equal(user.account_status, "DISABLED");
});

test("Country Admin cannot reject METHOD_A registration in another country", async () => {
  const response = await send(
    `/admin/registrations/${IDS.sgMethodA}/reject`,
    TOKENS.countryAdmin,
    "POST",
    { reason: "Registration rejected." }
  );

  assert.equal(response.status, 409);

  const registration = sqlite.prepare(`
    SELECT registration_status
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.sgMethodA);

  assert.equal(registration.registration_status, "PENDING_REVIEW");
});

test("Country Admin cannot reject LEGACY registration in assigned country", async () => {
  const response = await send(
    `/admin/registrations/${IDS.myLegacy}/reject`,
    TOKENS.countryAdmin,
    "POST",
    { reason: "Registration rejected." }
  );

  assert.equal(response.status, 409);

  const registration = sqlite.prepare(`
    SELECT registration_status
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myLegacy);

  assert.equal(registration.registration_status, "PENDING_REVIEW");
});

test("Super Admin can reject a LEGACY registration globally", async () => {
  const response = await send(
    `/admin/registrations/${IDS.sgLegacy}/reject`,
    TOKENS.superAdmin,
    "POST",
    { reason: "Legacy registration failed verification." }
  );

  assert.equal(response.status, 200);

  const registration = sqlite.prepare(`
    SELECT registration_status, rejection_reason, reviewed_by, reviewed_at
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.sgLegacy);

  assert.equal(registration.registration_status, "REJECTED");
  assert.equal(
    registration.rejection_reason,
    "Legacy registration failed verification."
  );
  assert.equal(registration.reviewed_by, IDS.superAdmin);
  assert.ok(registration.reviewed_at);
});


test("Rejected registration cannot be approved or rejected again", async () => {
  const firstRejection = await send(
    `/admin/registrations/${IDS.myMethodA}/reject`,
    TOKENS.superAdmin,
    "POST",
    { reason: "Original rejection decision." }
  );

  assert.equal(firstRejection.status, 200);

  const original = sqlite.prepare(`
    SELECT
      registration_status,
      rejection_reason,
      reviewed_by,
      reviewed_at
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myMethodA);

  assert.equal(original.registration_status, "REJECTED");
  assert.equal(original.rejection_reason, "Original rejection decision.");

  const approveAgain = await send(
    `/admin/registrations/${IDS.myMethodA}/approve`,
    TOKENS.superAdmin,
    "POST"
  );

  assert.equal(approveAgain.status, 409);

  const rejectAgain = await send(
    `/admin/registrations/${IDS.myMethodA}/reject`,
    TOKENS.superAdmin,
    "POST",
    { reason: "Attempt to replace the original decision." }
  );

  assert.equal(rejectAgain.status, 409);

  const unchanged = sqlite.prepare(`
    SELECT
      registration_status,
      rejection_reason,
      reviewed_by,
      reviewed_at
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myMethodA);

  assert.deepEqual(unchanged, original);
});


test("Registration cannot be rejected when the user account is not DISABLED", async () => {
  sqlite.prepare(`
    UPDATE users
    SET account_status = 'ACTIVE'
    WHERE user_id = ?
  `).run(IDS.myMethodA);

  const response = await send(
    `/admin/registrations/${IDS.myMethodA}/reject`,
    TOKENS.superAdmin,
    "POST",
    { reason: "Testing account status protection." }
  );

  assert.equal(response.status, 409);

  const registration = sqlite.prepare(`
    SELECT
      registration_status,
      rejection_reason,
      reviewed_by,
      reviewed_at
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myMethodA);

  assert.equal(registration.registration_status, "PENDING_REVIEW");
  assert.equal(registration.rejection_reason, null);
  assert.equal(registration.reviewed_by, null);
  assert.equal(registration.reviewed_at, null);
});


test("Reject registration accepts exactly 1000 characters and rejects non-string reasons", async () => {
  for (const reason of [null, 123, {}, []]) {
    const invalid = await send(
      `/admin/registrations/${IDS.myMethodA}/reject`,
      TOKENS.superAdmin,
      "POST",
      { reason }
    );

    assert.equal(invalid.status, 400);
  }

  const validReason = "x".repeat(1000);

  const accepted = await send(
    `/admin/registrations/${IDS.myMethodA}/reject`,
    TOKENS.superAdmin,
    "POST",
    { reason: validReason }
  );

  assert.equal(accepted.status, 200);

  const registration = sqlite.prepare(`
    SELECT registration_status, rejection_reason
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myMethodA);

  assert.equal(registration.registration_status, "REJECTED");
  assert.equal(registration.rejection_reason, validReason);
});


test("Registration details expose the rejection decision and audit fields", async () => {
  const rejection = await send(
    `/admin/registrations/${IDS.myMethodA}/reject`,
    TOKENS.superAdmin,
    "POST",
    { reason: "Supporting information could not be verified." }
  );

  assert.equal(rejection.status, 200);

  const response = await send(
    `/admin/registrations/${IDS.myMethodA}`,
    TOKENS.superAdmin
  );

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.registration.registrationStatus, "REJECTED");
  assert.equal(
    body.registration.rejectionReason,
    "Supporting information could not be verified."
  );
  assert.equal(
    body.registration.reviewedBy,
    IDS.superAdmin
  );
  assert.ok(body.registration.reviewedAt);
});


test("Rejected registration moves from pending list to rejected list", async () => {
  const rejection = await send(
    `/admin/registrations/${IDS.myMethodA}/reject`,
    TOKENS.superAdmin,
    "POST",
    { reason: "Required information was not verified." }
  );

  assert.equal(rejection.status, 200);

  const pendingResponse = await send(
    "/admin/registrations",
    TOKENS.superAdmin
  );

  assert.equal(pendingResponse.status, 200);

  const pendingBody = await pendingResponse.json();

  assert.equal(
    pendingBody.registrations.some(
      item => item.userId === IDS.myMethodA
    ),
    false
  );

  const rejectedResponse = await send(
    "/admin/registrations?status=REJECTED",
    TOKENS.superAdmin
  );

  assert.equal(rejectedResponse.status, 200);

  const rejectedBody = await rejectedResponse.json();

  const rejected = rejectedBody.registrations.find(
    item => item.userId === IDS.myMethodA
  );

  assert.ok(rejected);
  assert.equal(rejected.registrationStatus, "REJECTED");
});


test("Rejected registration list respects Country Admin scope", async () => {
  for (const userId of [
    IDS.myMethodA,
    IDS.sgMethodA,
    IDS.myLegacy,
    IDS.sgLegacy
  ]) {
    const response = await send(
      `/admin/registrations/${userId}/reject`,
      TOKENS.superAdmin,
      "POST",
      { reason: "Testing rejected-list authorization scope." }
    );

    assert.equal(response.status, 200);
  }

  const countryResponse = await send(
    "/admin/registrations?status=REJECTED",
    TOKENS.countryAdmin
  );

  assert.equal(countryResponse.status, 200);

  const countryBody = await countryResponse.json();

  assert.equal(countryBody.count, 1);
  assert.equal(countryBody.registrations[0].userId, IDS.myMethodA);
  assert.equal(
    countryBody.registrations[0].registrationMethod,
    "METHOD_A"
  );

  const globalResponse = await send(
    "/admin/registrations?status=REJECTED",
    TOKENS.superAdmin
  );

  assert.equal(globalResponse.status, 200);

  const globalBody = await globalResponse.json();

  assert.equal(globalBody.count, 4);
});

test("Reject registration trims reason and rejects whitespace-only or over-limit reasons", async () => {
  for (const reason of [
    "   ",
    "\n\t ",
    "x".repeat(1001)
  ]) {
    const invalid = await send(
      `/admin/registrations/${IDS.myMethodA}/reject`,
      TOKENS.superAdmin,
      "POST",
      { reason }
    );

    assert.equal(invalid.status, 400);
  }

  const accepted = await send(
    `/admin/registrations/${IDS.myMethodA}/reject`,
    TOKENS.superAdmin,
    "POST",
    { reason: "  Documents could not be verified.  " }
  );

  assert.equal(accepted.status, 200);

  const registration = sqlite.prepare(`
    SELECT registration_status, rejection_reason
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myMethodA);

  assert.equal(registration.registration_status, "REJECTED");
  assert.equal(
    registration.rejection_reason,
    "Documents could not be verified."
  );
});


test("Reject registration requires a valid administrator session", async () => {
  const path = `/admin/registrations/${IDS.myMethodA}/reject`;
  const body = JSON.stringify({
    reason: "Testing authentication protection."
  });

  const missingTokenRequest = new Request(
    `https://example.test${path}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body
    }
  );

  const missingTokenResponse =
    await handleAdminRegistrationRequest(
      missingTokenRequest,
      env,
      new URL(missingTokenRequest.url)
    );

  assert.equal(missingTokenResponse.status, 401);

  const invalidTokenResponse = await send(
    path,
    "invalid-registration-admin-token",
    "POST",
    { reason: "Testing authentication protection." }
  );

  assert.equal(invalidTokenResponse.status, 401);

  const registration = sqlite.prepare(`
    SELECT registration_status, rejection_reason, reviewed_by, reviewed_at
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myMethodA);

  assert.equal(registration.registration_status, "PENDING_REVIEW");
  assert.equal(registration.rejection_reason, null);
  assert.equal(registration.reviewed_by, null);
  assert.equal(registration.reviewed_at, null);
});


test("Reject registration rejects malformed JSON without changing records", async () => {
  const path = `/admin/registrations/${IDS.myMethodA}/reject`;

  const request = new Request(
    `https://example.test${path}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKENS.superAdmin}`,
        "Content-Type": "application/json"
      },
      body: "{ invalid json"
    }
  );

  const response = await handleAdminRegistrationRequest(
    request,
    env,
    new URL(request.url)
  );

  assert.equal(response.status, 400);

  const registration = sqlite.prepare(`
    SELECT registration_status, rejection_reason, reviewed_by, reviewed_at
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myMethodA);

  assert.equal(registration.registration_status, "PENDING_REVIEW");
  assert.equal(registration.rejection_reason, null);
  assert.equal(registration.reviewed_by, null);
  assert.equal(registration.reviewed_at, null);
});


test("Reject registration refuses records with existing review metadata", async () => {
  sqlite.prepare(`
    UPDATE user_registration_reviews
    SET reviewed_by = ?
    WHERE user_id = ?
  `).run(IDS.superAdmin, IDS.myMethodA);

  const reviewerAlreadySet = await send(
    `/admin/registrations/${IDS.myMethodA}/reject`,
    TOKENS.superAdmin,
    "POST",
    { reason: "Testing existing reviewer protection." }
  );

  assert.equal(reviewerAlreadySet.status, 409);

  sqlite.prepare(`
    UPDATE user_registration_reviews
    SET reviewed_by = NULL, reviewed_at = '2026-12-01T10:00:00.000Z'
    WHERE user_id = ?
  `).run(IDS.myMethodA);

  const reviewTimeAlreadySet = await send(
    `/admin/registrations/${IDS.myMethodA}/reject`,
    TOKENS.superAdmin,
    "POST",
    { reason: "Testing existing review timestamp protection." }
  );

  assert.equal(reviewTimeAlreadySet.status, 409);

  const registration = sqlite.prepare(`
    SELECT registration_status, rejection_reason, reviewed_by, reviewed_at
    FROM user_registration_reviews
    WHERE user_id = ?
  `).get(IDS.myMethodA);

  assert.equal(registration.registration_status, "PENDING_REVIEW");
  assert.equal(registration.rejection_reason, null);
  assert.equal(registration.reviewed_by, null);
  assert.equal(
    registration.reviewed_at,
    "2026-12-01T10:00:00.000Z"
  );
});


test("Reject registration refuses an unknown registration ID", async () => {
  const unknownUserId = "77777777-7777-4777-8777-777777777777";

  const response = await send(
    `/admin/registrations/${unknownUserId}/reject`,
    TOKENS.superAdmin,
    "POST",
    { reason: "Testing unknown registration protection." }
  );

  assert.equal(response.status, 409);

  const totalRejected = sqlite.prepare(`
    SELECT COUNT(*) AS total
    FROM user_registration_reviews
    WHERE registration_status = 'REJECTED'
  `).get();

  assert.equal(totalRejected.total, 0);
});

