
import test from "node:test";
import assert from "node:assert/strict";

import worker from "../src/index.js";

const env = {
  APP_ENV: "test",
  ALLOWED_ORIGIN: "https://example.test"
};

const endpoint =
  "https://example.test/auth/password-reset/request";

function jsonRequest(body, headers = {}) {
  return new Request(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...headers
    },
    body: JSON.stringify(body)
  });
}

test("rejects requests without Cloudflare client IP", async () => {
  const response = await worker.fetch(
    jsonRequest({ email: "person@example.test" }),
    env
  );

  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(
    body.error.code,
    "TRUSTED_CLIENT_IP_UNAVAILABLE"
  );
});

test("rejects caller-supplied IP fields", async () => {
  const response = await worker.fetch(
    jsonRequest({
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

test("rejects non-string email", async () => {
  const response = await worker.fetch(
    jsonRequest(
      { email: 123 },
      { "CF-Connecting-IP": "203.0.113.20" }
    ),
    env
  );

  assert.equal(response.status, 400);
});

test("rejects non-JSON requests", async () => {
  const response = await worker.fetch(
    new Request(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        "CF-Connecting-IP": "203.0.113.20"
      },
      body: "person@example.test"
    }),
    env
  );

  assert.equal(response.status, 415);
});

test("rejects malformed JSON", async () => {
  const response = await worker.fetch(
    new Request(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "203.0.113.20"
      },
      body: "{invalid"
    }),
    env
  );

  assert.equal(response.status, 400);
});

test("rejects unsupported HTTP methods", async () => {
  const response = await worker.fetch(
    new Request(endpoint, { method: "GET" }),
    env
  );

  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "POST");
});

test("fails closed when D1 is unavailable", async () => {
  const response = await worker.fetch(
    jsonRequest(
      { email: "person@example.test" },
      { "CF-Connecting-IP": "203.0.113.20" }
    ),
    env
  );

  const body = await response.json();

  assert.equal(response.status, 500);
  assert.equal(
    body.error.code,
    "INTERNAL_SERVER_ERROR"
  );
  assert.equal(
    body.error.message,
    "Internal server error."
  );

  assert.equal(
    JSON.stringify(body).includes("password-reset-service"),
    false
  );
});

test("rejects an unapproved CORS origin", async () => {
  const response = await worker.fetch(
    jsonRequest(
      { email: "person@example.test" },
      {
        Origin: "https://attacker.example",
        "CF-Connecting-IP": "203.0.113.20"
      }
    ),
    env
  );

  assert.equal(response.status, 403);
});

test("all JSON responses disable caching", async () => {
  const response = await worker.fetch(
    jsonRequest({ email: "person@example.test" }),
    env
  );

  assert.equal(
    response.headers.get("Cache-Control"),
    "no-store"
  );
});
