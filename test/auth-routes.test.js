
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { createRouter } from "../src/core/router.js";
import { registerAuthRoutes } from "../src/routes/auth-routes.js";

function makeRouter() {
  const router = createRouter();
  registerAuthRoutes(router);
  return router;
}

async function send(request, env = {}) {
  return worker.fetch(request, env);
}

test("auth routes register login, session, renewal and logout endpoints", async () => {
  const router = makeRouter();
  const checks = [
    ["/auth/login", "GET", ["POST"]],
    ["/auth/session", "POST", ["GET"]],
    ["/auth/session/renew", "GET", ["POST"]],
    ["/auth/logout", "GET", ["POST"]]
  ];

  for (const [path, method, allowed] of checks) {
    const result = await router.dispatch(
      new Request(`https://example.test${path}`, { method }),
      { env: {}, requestId: "test-request" }
    );

    assert.equal(result.methodNotAllowed, true);
    assert.deepEqual(result.allow, allowed);
  }
});

test("login route rejects unexpected body properties", async () => {
  const response = await send(new Request(
    "https://example.test/auth/login",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "203.0.113.4"
      },
      body: JSON.stringify({
        email: "a@example.com",
        password: "password",
        admin: true
      })
    }
  ));

  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.error.code, "INVALID_LOGIN_REQUEST");
});

test("login route rejects non-string email", async () => {
  const response = await send(new Request(
    "https://example.test/auth/login",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "203.0.113.4"
      },
      body: JSON.stringify({
        email: 123,
        password: "password"
      })
    }
  ));

  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.error.code, "INVALID_LOGIN_REQUEST");
});

test("login route rejects non-string password", async () => {
  const response = await send(new Request(
    "https://example.test/auth/login",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "203.0.113.4"
      },
      body: JSON.stringify({
        email: "a@example.com",
        password: 123
      })
    }
  ));

  assert.equal(response.status, 400);
  const body = await response.json();
  assert.equal(body.error.code, "INVALID_LOGIN_REQUEST");
});

test("login route requires trusted Cloudflare client IP", async () => {
  const response = await send(new Request(
    "https://example.test/auth/login",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        email: "a@example.com",
        password: "long-enough-password"
      })
    }
  ));

  assert.equal(response.status, 503);
  const body = await response.json();
  assert.equal(body.error.code, "TRUSTED_CLIENT_IP_UNAVAILABLE");
});

test("login route accepts only POST", async () => {
  const response = await send(new Request(
    "https://example.test/auth/login",
    { method: "GET" }
  ));

  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "POST");
});

test("session validation route is GET only", async () => {
  const response = await send(new Request(
    "https://example.test/auth/session",
    { method: "POST" }
  ));

  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "GET");
});

test("logout route is POST only", async () => {
  const response = await send(new Request(
    "https://example.test/auth/logout",
    { method: "GET" }
  ));

  assert.equal(response.status, 405);
  assert.equal(response.headers.get("Allow"), "POST");
});
