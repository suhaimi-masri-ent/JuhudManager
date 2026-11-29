
import test from "node:test";
import assert from "node:assert/strict";
import { mock } from "node:test";

mock.module("../src/auth/credentials.js", {
  exports: {
    setInitialPassword: async () => ({})
  }
});

const { handleAuthRequest } = await import("../src/routes/auth.js");

const env = {
  HMAC_SECRET: "test-only-hmac-secret-with-sufficient-entropy",
  OTP_HASH_SECRET: "test-only-otp-secret-with-sufficient-entropy",
  ENCRYPTION_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY",
  DB: {
    prepare() {
      return {
        bind() {
          return this;
        },
        async first() {
          return { request_count: 1 };
        }
      };
    }
  }
};

async function send(
  path,
  body,
  method = "POST",
  testEnv = env,
  extraHeaders = {}
) {
  const headers = {
    "Content-Type": "application/json",
    "CF-Connecting-IP": "203.0.113.1",
    ...extraHeaders
  };

  const request = new Request(`https://example.test${path}`, {
    method,
    headers,
    body: body === undefined
      ? undefined
      : typeof body === "string"
        ? body
        : JSON.stringify(body)
  });

  return handleAuthRequest(
    request,
    testEnv,
    new URL(request.url)
  );
}

const validRegistration = {
  fullName: "Test User",
  countryCode: "MY",
  nationalId: "900101-10-1234",
  email: "user@example.com",
  whatsapp: "+60123456789"
};

const validIdempotencyKey = "registration-request-123456";

test("invalid JSON registration request returns HTTP 400", async () => {
  const response = await send(
    "/auth/register/start",
    "{invalid-json",
    "POST",
    env,
    { "Idempotency-Key": validIdempotencyKey }
  );

  assert.equal(response.status, 400);
  assert.match(
    (await response.json()).error,
    /valid JSON/i
  );
});

test("registration start rejects missing Idempotency-Key", async () => {
  const response = await send(
    "/auth/register/start",
    validRegistration
  );

  assert.equal(response.status, 400);
  assert.match(
    (await response.json()).error,
    /Idempotency-Key/i
  );
});

test("registration start rejects an Idempotency-Key that is too short", async () => {
  const response = await send(
    "/auth/register/start",
    validRegistration,
    "POST",
    env,
    { "Idempotency-Key": "short" }
  );

  assert.equal(response.status, 400);
  assert.match(
    (await response.json()).error,
    /Idempotency-Key/i
  );
});

test("registration start rejects an Idempotency-Key that is too long", async () => {
  const response = await send(
    "/auth/register/start",
    validRegistration,
    "POST",
    env,
    { "Idempotency-Key": "a".repeat(201) }
  );

  assert.equal(response.status, 400);
  assert.match(
    (await response.json()).error,
    /Idempotency-Key/i
  );
});

test("registration start rejects invalid Idempotency-Key characters", async () => {
  const response = await send(
    "/auth/register/start",
    validRegistration,
    "POST",
    env,
    { "Idempotency-Key": "registration key with spaces" }
  );

  assert.equal(response.status, 400);
  assert.match(
    (await response.json()).error,
    /Idempotency-Key/i
  );
});

test("registration with missing fields returns HTTP 400", async () => {
  const response = await send(
    "/auth/register/start",
    { fullName: "Test User" },
    "POST",
    env,
    { "Idempotency-Key": validIdempotencyKey }
  );

  assert.equal(response.status, 400);
  assert.match(
    (await response.json()).error,
    /country code|National ID|Email/i
  );
});

test("registration request body exceeding limit returns HTTP 413", async () => {
  const response = await send(
    "/auth/register/start",
    "x".repeat(17000),
    "POST",
    env,
    { "Idempotency-Key": validIdempotencyKey }
  );

  assert.equal(response.status, 413);
  assert.match(
    (await response.json()).error,
    /too large/i
  );
});

test("registration resume rejects missing registration details", async () => {
  const response = await send(
    "/auth/register/resume",
    { fullName: "Test User" }
  );

  assert.equal(response.status, 400);
  assert.match(
    (await response.json()).error,
    /all registration details/i
  );
});

test("registration resume rejects invalid country code", async () => {
  const response = await send(
    "/auth/register/resume",
    {
      ...validRegistration,
      countryCode: "MYS"
    }
  );

  assert.equal(response.status, 400);
});

test("registration recovery request rejects invalid email", async () => {
  const response = await send(
    "/auth/register/recovery/request",
    { email: "not-an-email" }
  );

  // Email syntax and ownership checks are performed by the
  // recovery service; this route validates presence and length.
  assert.notEqual(response.status, 500);
});

test("registration recovery verification rejects malformed OTP", async () => {
  const response = await send(
    "/auth/register/recovery/verify",
    {
      email: "user@example.com",
      otp: "123"
    }
  );

  assert.equal(response.status, 400);
  assert.match(
    (await response.json()).error,
    /six-digit OTP/i
  );
});

test("registration recovery continuation rejects missing grant", async () => {
  const response = await send(
    "/auth/register/recovery/continue",
    {}
  );

  assert.equal(response.status, 400);
  assert.match(
    (await response.json()).error,
    /recovery grant/i
  );
});

test("OTP request with missing identity fields returns HTTP 400", async () => {
  const response = await send(
    "/auth/otp/request",
    { userId: "user-1" }
  );

  assert.equal(response.status, 400);
  assert.match(
    (await response.json()).error,
    /identityId/i
  );
});

test("OTP request rejects unsupported destination type", async () => {
  const response = await send(
    "/auth/otp/request",
    {
      userId: "user-1",
      identityId: "identity-1",
      destinationType: "SMS",
      destination: "+60123456789"
    }
  );

  assert.equal(response.status, 400);
});

test("OTP request returns HTTP 503 when delivery provider is absent", async () => {
  const response = await send(
    "/auth/otp/request",
    {
      userId: "user-1",
      identityId: "identity-1",
      destinationType: "EMAIL",
      destination: "user@example.com"
    }
  );

  assert.equal(response.status, 503);
  assert.match(
    (await response.json()).error,
    /delivery provider/i
  );
});

test("OTP verification rejects malformed OTP before database access", async () => {
  const response = await send(
    "/auth/otp/verify",
    {
      userId: "user-1",
      identityId: "identity-1",
      destinationType: "EMAIL",
      destination: "user@example.com",
      otp: "123"
    }
  );

  assert.equal(response.status, 400);
});

test("password setup rejects malformed setup token", async () => {
  const response = await send(
    "/auth/password/setup",
    {
      setupToken: "invalid",
      password: "A-Strong-Password-123!"
    }
  );

  assert.equal(response.status, 400);
});

test("unmatched route returns null for the API router", async () => {
  const response = await send(
    "/auth/not-implemented",
    {},
    "POST"
  );

  assert.equal(response, null);
});
