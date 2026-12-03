import test from "node:test";
import assert from "node:assert/strict";
import { createRouter } from "../src/core/router.js";
import { registerAuthRoutes } from "../src/routes/auth-routes.js";

function makeRouter() {
  const router = createRouter();
  registerAuthRoutes(router);
  return router;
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
  const router = makeRouter();
  const result = await router.dispatch(new Request("https://example.test/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.4" },
    body: JSON.stringify({ email: "a@example.com", password: "password", admin: true })
  }), { env: {}, requestId: "test-request" });
  assert.equal(result.status, 400);
});

test("login route rejects non-string email", async () => {
  const router = makeRouter();
  const result = await router.dispatch(new Request("https://example.test/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.4" },
    body: JSON.stringify({ email: 123, password: "password" })
  }), { env: {}, requestId: "test-request" });
  assert.equal(result.status, 400);
});

test("login route rejects non-string password", async () => {
  const router = makeRouter();
  const result = await router.dispatch(new Request("https://example.test/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.4" },
    body: JSON.stringify({ email: "a@example.com", password: 123 })
  }), { env: {}, requestId: "test-request" });
  assert.equal(result.status, 400);
});

test("login route requires trusted Cloudflare client IP", async () => {
  const router = makeRouter();
  const result = await router.dispatch(new Request("https://example.test/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "a@example.com", password: "long-enough-password" })
  }), { env: {}, requestId: "test-request" });
  assert.equal(result.status, 503);
});

test("login route accepts only POST", async () => {
  const result = await makeRouter().dispatch(
    new Request("https://example.test/auth/login", { method: "GET" }),
    { env: {}, requestId: "test-request" }
  );
  assert.equal(result.methodNotAllowed, true);
  assert.deepEqual(result.allow, ["POST"]);
});

test("session validation route is GET only", async () => {
  const result = await makeRouter().dispatch(
    new Request("https://example.test/auth/session", { method: "POST" }),
    { env: {}, requestId: "test-request" }
  );
  assert.equal(result.methodNotAllowed, true);
});

test("logout route is POST only", async () => {
  const result = await makeRouter().dispatch(
    new Request("https://example.test/auth/logout", { method: "GET" }),
    { env: {}, requestId: "test-request" }
  );
  assert.equal(result.methodNotAllowed, true);
});
