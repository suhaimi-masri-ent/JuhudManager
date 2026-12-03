
import test from "node:test";
import assert from "node:assert/strict";

import worker from "../src/index.js";

const env = {
  APP_ENV: "test",
  ALLOWED_ORIGIN: "https://example.test"
};

function createRequest(body, headers = {}) {
  return new Request(
    "https://example.test/auth/password-reset/request",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...headers
      },
      body: JSON.stringify(body)
    }
  );
}

test("password reset endpoint rejects missing trusted Cloudflare IP", async () => {
  const response = await worker.fetch(
    createRequest({ email: "person@example.test" }),
    env
  );

  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(
    body.error.code,
    "TRUSTED_CLIENT_IP_UNAVAILABLE"
  );
});

test("password reset endpoint rejects caller supplied IP fields", async () => {
  const response = await worker.fetch(
    createRequest({
      email: "person@example.test",
      clientIp: "203.0.113.10"
    }, {
      "CF-Connecting-IP": "203.0.113.20"
    }),
    env
  );

  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(
    body.error.code,
    "INVALID_PASSWORD_RESET_REQUEST"
  );
});

test("password reset endpoint rejects non-string email", async () => {
  const response = await worker.fetch(
    createRequest({ email: 123 }, {
      "CF-Connecting-IP": "203.0.113.20"
    }),
    env
  );

  assert.equal(response.status, 400);
});

test("password reset endpoint rejects non-JSON requests", async () => {
  const response = await worker.fetch(
    new Request(
      "https://example.test/auth/password-reset/request",
      {
        method: "POST",
        headers: {
          "Content-Type": "text/plain",
          "CF-Connecting-IP": "203.0.113.20"
        },
        body: "person@example.test"
      }
    ),
    env
  );

  assert.equal(response.status, 415);
});

test("password reset endpoint returns no-store response headers", async () => {
  const response = await worker.fetch(
    createRequest({ email: "person@example.test" }),
    env
  );

  assert.equal(response.headers.get("Cache-Control"), "no-store");
});
