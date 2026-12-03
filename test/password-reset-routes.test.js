
import test from "node:test";
import assert from "node:assert/strict";

import worker from "../src/index.js";

const env = {
  APP_ENV: "test",
  ALLOWED_ORIGIN: "https://example.test"
};

const requestEndpoint =
  "https://example.test/auth/password-reset/request";

const confirmationEndpoint =
  "https://example.test/auth/password-reset/confirm";

function jsonRequest(endpoint, body, headers = {}) {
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
    jsonRequest(requestEndpoint, {
      email: "person@example.test"
    }),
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
    jsonRequest(requestEndpoint, {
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
      requestEndpoint,
      { email: 123 },
      { "CF-Connecting-IP": "203.0.113.20" }
    ),
    env
  );

  assert.equal(response.status, 400);
});

test("rejects non-JSON requests", async () => {
  const response = await worker.fetch(
    new Request(requestEndpoint, {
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
    new Request(requestEndpoint, {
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

test("rejects unsupported password reset request methods", async () => {
  const response = await worker.fetch(
    new Request(requestEndpoint, { method: "GET" }),
    env
  );

  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "POST");
});

test("fails closed when D1 is unavailable", async () => {
  const response = await worker.fetch(
    jsonRequest(
      requestEndpoint,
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
      requestEndpoint,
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
    jsonRequest(requestEndpoint, {
      email: "person@example.test"
    }),
    env
  );

  assert.equal(
    response.headers.get("Cache-Control"),
    "no-store"
  );
});

// Password reset confirmation route tests

test("confirmation rejects missing token and password", async () => {
  const response = await worker.fetch(
    jsonRequest(confirmationEndpoint, {}),
    env
  );

  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(
    body.error.code,
    "INVALID_PASSWORD_RESET_CONFIRMATION"
  );
});

test("confirmation rejects unexpected request fields", async () => {
  const response = await worker.fetch(
    jsonRequest(confirmationEndpoint, {
      token: "A".repeat(43),
      newPassword: "NewSecurePassword2026!",
      extra: "not-allowed"
    }),
    env
  );

  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(
    body.error.code,
    "INVALID_PASSWORD_RESET_CONFIRMATION"
  );
});

test("confirmation rejects non-string token", async () => {
  const response = await worker.fetch(
    jsonRequest(confirmationEndpoint, {
      token: 123,
      newPassword: "NewSecurePassword2026!"
    }),
    env
  );

  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(
    body.error.code,
    "INVALID_PASSWORD_RESET_CONFIRMATION"
  );
});

test("confirmation rejects password shorter than 12 characters", async () => {
  const response = await worker.fetch(
    jsonRequest(confirmationEndpoint, {
      token: "A".repeat(43),
      newPassword: "Short123!"
    }),
    env
  );

  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(
    body.error.code,
    "INVALID_NEW_PASSWORD"
  );
});

test("confirmation rejects password exceeding 1024 UTF-8 bytes", async () => {
  const response = await worker.fetch(
    jsonRequest(confirmationEndpoint, {
      token: "A".repeat(43),
      newPassword: "é".repeat(513)
    }),
    env
  );

  const body = await response.json();

  assert.equal(response.status, 400);
  assert.equal(
    body.error.code,
    "INVALID_NEW_PASSWORD"
  );
});

test("confirmation rejects requests without Cloudflare client IP", async () => {
  const response = await worker.fetch(
    jsonRequest(confirmationEndpoint, {
      token: "A".repeat(43),
      newPassword: "NewSecurePassword2026!"
    }),
    env
  );

  const body = await response.json();

  assert.equal(response.status, 503);
  assert.equal(
    body.error.code,
    "TRUSTED_CLIENT_IP_UNAVAILABLE"
  );
});

test("confirmation route rejects unsupported HTTP methods", async () => {
  const response = await worker.fetch(
    new Request(confirmationEndpoint, {
      method: "GET"
    }),
    env
  );

  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "POST");
});


test("confirmation fails closed when D1 is unavailable", async () => {
  let batchCalled = false;

  const unavailableDb = {
    prepare(sql) {
      return {
        bind(...values) {
          return { sql, values };
        }
      };
    },

    async batch() {
      batchCalled = true;
      throw new Error("D1 unavailable");
    }
  };

  const testEnv = {
    ...env,
    DB: unavailableDb,
    PASSWORD_RESET_RATE_LIMIT_HMAC_SECRET: "R".repeat(32)
  };

  const token = "A".repeat(43);
  const newPassword = "NewSecurePassword2026!";

  const response = await worker.fetch(
    jsonRequest(
      confirmationEndpoint,
      { token, newPassword },
      { "CF-Connecting-IP": "203.0.113.20" }
    ),
    testEnv
  );

  const body = await response.json();

  assert.equal(batchCalled, true);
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
    JSON.stringify(body).includes(token),
    false
  );

  assert.equal(
    JSON.stringify(body).includes(newPassword),
    false
  );
});

