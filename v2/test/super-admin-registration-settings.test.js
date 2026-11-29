
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const authCalls = {
  authenticate: 0,
  authorize: 0
};

let authenticatedSession = {
  userId: "super-admin-1"
};

let authorizationError = null;
let settingRow = {
  setting_value: "30",
  updated_by: null,
  updated_at: "2026-11-01T00:00:00.000Z"
};

let batchResults = [
  { meta: { changes: 1 } },
  { meta: { changes: 1 } }
];

let batchStatements = [];

mock.module("../src/auth/sessions.js", {
  exports: {
    async authenticateSession(input) {
      authCalls.authenticate += 1;
      assert.equal(input.token, "A".repeat(43));
      return authenticatedSession;
    }
  }
});

mock.module("../src/auth/authorization.js", {
  exports: {
    async requireSuperAdminRole(input) {
      authCalls.authorize += 1;
      assert.equal(input.session, authenticatedSession);

      if (authorizationError) {
        throw authorizationError;
      }

      return true;
    }
  }
});

const {
  handleSuperAdminRegistrationSettingsRequest
} = await import("../src/routes/super-admin-registration-settings.js");

function makeDb() {
  return {
    prepare(sql) {
      return {
        sql,
        values: [],

        bind(...values) {
          this.values = values;
          return this;
        },

        async first() {
          return settingRow;
        }
      };
    },

    async batch(statements) {
      batchStatements = statements;
      return batchResults;
    }
  };
}

function makeRequest(
  method = "GET",
  body,
  authorization = `Bearer ${"A".repeat(43)}`
) {
  const headers = new Headers();

  if (authorization) {
    headers.set("Authorization", authorization);
  }

  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  return new Request(
    "https://example.test/super-admin/registration-lifecycle-settings",
    {
      method,
      headers,
      body: body === undefined
        ? undefined
        : typeof body === "string"
          ? body
          : JSON.stringify(body)
    }
  );
}

async function send(method = "GET", body, authorization) {
  const request = makeRequest(method, body, authorization);

  return handleSuperAdminRegistrationSettingsRequest(
    request,
    { DB: makeDb() },
    new URL(request.url)
  );
}

function resetState() {
  authCalls.authenticate = 0;
  authCalls.authorize = 0;

  authenticatedSession = {
    userId: "super-admin-1"
  };

  authorizationError = null;

  settingRow = {
    setting_value: "30",
    updated_by: null,
    updated_at: "2026-11-01T00:00:00.000Z"
  };

  batchResults = [
    { meta: { changes: 1 } },
    { meta: { changes: 1 } }
  ];

  batchStatements = [];
}

test.beforeEach(resetState);

test("unmatched route returns null", async () => {
  const request = new Request(
    "https://example.test/super-admin/other",
    { method: "GET" }
  );

  const response = await handleSuperAdminRegistrationSettingsRequest(
    request,
    { DB: makeDb() },
    new URL(request.url)
  );

  assert.equal(response, null);
});

test("unsupported method returns null", async () => {
  const request = makeRequest("POST");

  const response = await handleSuperAdminRegistrationSettingsRequest(
    request,
    { DB: makeDb() },
    new URL(request.url)
  );

  assert.equal(response, null);
});

test("GET rejects missing Bearer token", async () => {
  const response = await send("GET", undefined, null);

  assert.equal(response.status, 401);
  assert.equal(authCalls.authenticate, 0);
});

test("GET rejects invalid session", async () => {
  authenticatedSession = null;

  const response = await send("GET");

  assert.equal(response.status, 401);
  assert.equal(authCalls.authenticate, 1);
  assert.equal(authCalls.authorize, 0);
});

test("GET requires Super Admin role", async () => {
  authorizationError = Object.assign(
    new Error("Super Admin role required."),
    { status: 403 }
  );

  const response = await send("GET");

  assert.equal(response.status, 403);
  assert.equal(authCalls.authorize, 1);
});

test("GET returns current retention setting", async () => {
  const response = await send("GET");

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.ok, true);
  assert.equal(body.settings.retentionDays, 30);
  assert.equal(body.settings.minimumDays, 1);
  assert.equal(body.settings.maximumDays, 365);
  assert.equal(
    body.settings.appliesTo,
    "NEW_REGISTRATION_DRAFTS_ONLY"
  );
});

test("GET returns 503 when migration setting is missing", async () => {
  settingRow = null;

  const response = await send("GET");

  assert.equal(response.status, 503);
});

test("PATCH rejects missing JSON body", async () => {
  const response = await send("PATCH");

  assert.equal(response.status, 400);
  assert.equal(batchStatements.length, 0);
});

test("PATCH rejects malformed JSON", async () => {
  const response = await send("PATCH", "{invalid");

  assert.equal(response.status, 400);
  assert.equal(batchStatements.length, 0);
});

test("PATCH rejects a non-object JSON body", async () => {
  const response = await send("PATCH", []);

  assert.equal(response.status, 400);
  assert.equal(batchStatements.length, 0);
});

for (const invalidValue of [
  0,
  366,
  -1,
  1.5,
  "30",
  null,
  true
]) {
  test(`PATCH rejects invalid retention value: ${String(invalidValue)}`, async () => {
    const response = await send("PATCH", {
      retentionDays: invalidValue
    });

    assert.equal(response.status, 400);
    assert.equal(batchStatements.length, 0);
  });
}

test("PATCH updates retention and records audit in one batch", async () => {
  const response = await send("PATCH", {
    retentionDays: 45
  });

  assert.equal(response.status, 200);
  assert.equal(batchStatements.length, 2);

  const body = await response.json();

  assert.equal(body.ok, true);
  assert.equal(body.settings.retentionDays, 45);
  assert.equal(body.settings.previousRetentionDays, 30);
  assert.equal(body.settings.auditRecorded, true);
  assert.equal(
    body.settings.appliesTo,
    "NEW_REGISTRATION_DRAFTS_ONLY"
  );

  assert.match(
    batchStatements[0].sql,
    /UPDATE registration_lifecycle_settings/
  );

  assert.match(
    batchStatements[1].sql,
    /INSERT INTO audit_logs/
  );

  assert.equal(batchStatements[0].values[0], "45");
  assert.equal(batchStatements[0].values[1], "super-admin-1");
});

test("PATCH returns conflict when setting update is not recorded", async () => {
  batchResults = [
    { meta: { changes: 0 } },
    { meta: { changes: 0 } }
  ];

  const response = await send("PATCH", {
    retentionDays: 45
  });

  assert.equal(response.status, 409);
});

test("PATCH accepts minimum retention of one day", async () => {
  const response = await send("PATCH", {
    retentionDays: 1
  });

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.settings.retentionDays, 1);
});

test("PATCH accepts maximum retention of 365 days", async () => {
  const response = await send("PATCH", {
    retentionDays: 365
  });

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.settings.retentionDays, 365);
});
