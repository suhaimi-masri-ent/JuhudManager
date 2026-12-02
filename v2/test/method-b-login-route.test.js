
import test, { mock } from "node:test";
import assert from "node:assert/strict";

const calls = {
  enforce: [],
  check: [],
  emailLogin: [],
  methodBLogin: [],
  sessions: []
};

let authenticationError = null;

mock.module("../src/lib/rate-limit.js", {
  exports: {
    async enforceRateLimit(input) {
      calls.enforce.push(input);
      return {
        allowed: true,
        remaining: 9,
        retryAfterSeconds: 0
      };
    },

    async checkRateLimit(input) {
      calls.check.push(input);
      return {
        allowed: true,
        remaining: 5,
        retryAfterSeconds: 0
      };
    }
  }
});

mock.module("../src/auth/login.js", {
  exports: {
    async authenticatePasswordLogin(input) {
      calls.emailLogin.push(input);

      if (authenticationError) {
        throw authenticationError;
      }

      return {
        userId: "email-user",
        registrationStatus: "APPROVED",
        accountStatus: "ACTIVE",
        accessLevel: "LIMITED"
      };
    },

    async authenticateMethodBPasswordLogin(input) {
      calls.methodBLogin.push(input);

      if (authenticationError) {
        throw authenticationError;
      }

      return {
        userId: "method-b-user",
        registrationStatus: "APPROVED",
        accountStatus: "ACTIVE",
        accessLevel: "LIMITED"
      };
    }
  }
});

mock.module("../src/auth/sessions.js", {
  exports: {
    async createSession(input) {
      calls.sessions.push(input);

      return {
        userId: input.userId,
        sessionId: "session-test-1",
        token: "test-access-token",
        tokenType: "Bearer",
        expiresAt: "2026-12-01T00:00:00.000Z",
        inactivityMinutes: 30,
        registrationStatus: "APPROVED",
        accountStatus: "ACTIVE",
        accessLevel: "LIMITED"
      };
    }
  }
});

const { handleLoginRequest } = await import(
  "../src/routes/login.js"
);

const env = {
  HMAC_SECRET: "test-only-secret",
  DB: {
    prepare() {
      throw new Error("Unexpected direct database access in route test.");
    }
  }
};

const validMethodBBody = {
  registrationCountryId: "MY",
  countryCode: "MY",
  nationalId: "900101-10-1234",
  password: "A-Strong-Password-123!",
  deviceName: "Test device",
  deviceType: "MOBILE"
};

function makeRequest(path, body) {
  return new Request(`https://example.test${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "CF-Connecting-IP": "203.0.113.10",
      "User-Agent": "Method B route test"
    },
    body: JSON.stringify(body)
  });
}

async function send(path, body) {
  const request = makeRequest(path, body);

  return handleLoginRequest(
    request,
    env,
    new URL(request.url)
  );
}

function resetCalls() {
  for (const values of Object.values(calls)) {
    values.length = 0;
  }

  authenticationError = null;
}

test.beforeEach(resetCalls);

test("Method B login rejects missing required fields", async () => {
  const response = await send(
    "/auth/login/method-b",
    {
      registrationCountryId: "MY",
      password: "A-Strong-Password-123!"
    }
  );

  assert.equal(response.status, 400);
  assert.equal(calls.methodBLogin.length, 0);
  assert.equal(calls.sessions.length, 0);
});

test("Method B login rejects invalid country codes", async () => {
  const response = await send(
    "/auth/login/method-b",
    {
      ...validMethodBBody,
      registrationCountryId: "MYS"
    }
  );

  assert.equal(response.status, 400);
  assert.equal(calls.methodBLogin.length, 0);
});

test("Method B login delegates identity fields and creates a session", async () => {
  const response = await send(
    "/auth/login/method-b",
    validMethodBBody
  );

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.ok, true);
  assert.equal(body.userId, "method-b-user");
  assert.equal(body.accessLevel, "LIMITED");
  assert.equal(body.accessToken, "test-access-token");

  assert.equal(calls.methodBLogin.length, 1);
  assert.equal(
    calls.methodBLogin[0].registrationCountryId,
    "MY"
  );
  assert.equal(calls.methodBLogin[0].countryCode, "MY");
  assert.equal(
    calls.methodBLogin[0].nationalId,
    "900101-10-1234"
  );
  assert.equal(
    calls.methodBLogin[0].password,
    validMethodBBody.password
  );

  assert.equal(calls.sessions.length, 1);
  assert.equal(calls.sessions[0].userId, "method-b-user");
});

test("Method B login uses separate IP and identity rate limits", async () => {
  await send(
    "/auth/login/method-b",
    validMethodBBody
  );

  assert.equal(calls.enforce.length, 1);
  assert.equal(
    calls.enforce[0].scope,
    "METHOD_B_PASSWORD_LOGIN"
  );

  assert.equal(calls.check.length, 1);
  assert.equal(
    calls.check[0].scope,
    "METHOD_B_LOGIN_IDENTITY"
  );

  assert.match(
    calls.check[0].key,
    /^METHOD_B:MY:MY:900101-10-1234$/
  );
});

test("Method B failed authentication increments identity rate limit", async () => {
  authenticationError = Object.assign(
    new Error("Invalid login credentials."),
    { status: 401 }
  );

  const response = await send(
    "/auth/login/method-b",
    validMethodBBody
  );

  assert.equal(response.status, 401);
  assert.equal(calls.methodBLogin.length, 1);
  assert.equal(calls.sessions.length, 0);

  assert.equal(calls.enforce.length, 2);
  assert.equal(
    calls.enforce[1].scope,
    "METHOD_B_LOGIN_IDENTITY"
  );
});

test("email login continues to use the existing authentication flow", async () => {
  const response = await send(
    "/auth/login/password",
    {
      email: "user@example.com",
      password: "A-Strong-Password-123!"
    }
  );

  assert.equal(response.status, 200);
  assert.equal(calls.emailLogin.length, 1);
  assert.equal(calls.methodBLogin.length, 0);
  assert.equal(calls.sessions.length, 1);
  assert.equal(calls.sessions[0].userId, "email-user");
});

test("unmatched login route returns null", async () => {
  const request = makeRequest(
    "/auth/login/unknown",
    {}
  );

  const response = await handleLoginRequest(
    request,
    env,
    new URL(request.url)
  );

  assert.equal(response, null);
});
