
import test from "node:test";
import assert from "node:assert/strict";

import worker from "../src/index.js";
import {
  jsonResponse,
  readJson,
  readJsonObject
} from "../src/core/http.js";
import { createRouter } from "../src/core/router.js";
import { AppError, assert as ensure } from "../src/core/errors.js";

const env = {
  APP_ENV: "test",
  ALLOWED_ORIGIN: "https://example.test",
  DB: {
    prepare(sql) {
      assert.equal(sql, "SELECT 1 AS connection_test");

      return {
        async first() {
          return { connection_test: 1 };
        }
      };
    }
  }
};

test("JSON response has standard security headers", async () => {
  const response = jsonResponse({ ok: true });

  assert.equal(response.status, 200);
  assert.match(
    response.headers.get("Content-Type"),
    /application\/json/
  );
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(
    response.headers.get("X-Content-Type-Options"),
    "nosniff"
  );
});

test("readJson parses valid JSON", async () => {
  const request = new Request("https://example.test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: "Test" })
  });

  assert.deepEqual(await readJson(request), { name: "Test" });
});

test("readJsonObject rejects arrays", async () => {
  const request = new Request("https://example.test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(["not", "an object"])
  });

  await assert.rejects(
    () => readJsonObject(request),
    error => error instanceof AppError &&
      error.code === "INVALID_BODY"
  );
});

test("readJson rejects malformed JSON", async () => {
  const request = new Request("https://example.test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{invalid"
  });

  await assert.rejects(
    () => readJson(request),
    error => error.code === "INVALID_JSON"
  );
});

test("readJson rejects oversized payload", async () => {
  const request = new Request("https://example.test", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ value: "123456789" })
  });

  await assert.rejects(
    () => readJson(request, { maxBytes: 5 }),
    error => error.code === "PAYLOAD_TOO_LARGE"
  );
});

test("assert throws structured AppError", () => {
  assert.throws(
    () => ensure(false, "INVALID_INPUT", "Invalid input."),
    error => error instanceof AppError &&
      error.code === "INVALID_INPUT"
  );
});

test("router matches route parameters", async () => {
  const router = createRouter();

  router.add("GET", "/items/:itemId", ({ params }) => {
    return jsonResponse({ itemId: params.itemId });
  });

  const response = await router.dispatch(
    new Request("https://example.test/items/abc"),
    {}
  );

  assert.deepEqual(await response.json(), { itemId: "abc" });
});

test("router identifies unsupported methods", async () => {
  const router = createRouter();

  router.add("GET", "/items", () => jsonResponse({}));

  const result = await router.dispatch(
    new Request("https://example.test/items", { method: "POST" }),
    {}
  );

  assert.equal(result.methodNotAllowed, true);
  assert.deepEqual(result.allow, ["GET"]);
});

test("GET /health remains operational", async () => {
  const response = await worker.fetch(
    new Request("https://example.test/health"),
    env
  );

  const body = await response.json();

  assert.equal(response.status, 200);
  assert.equal(body.status, "ok");
  assert.equal(body.environment, "test");
  assert.equal(body.database, "connected");
  assert.ok(response.headers.get("X-Request-Id"));
});

test("unknown route returns standard 404", async () => {
  const response = await worker.fetch(
    new Request("https://example.test/missing"),
    env
  );

  const body = await response.json();

  assert.equal(response.status, 404);
  assert.equal(body.error.code, "NOT_FOUND");
});

test("wrong method returns 405 and Allow header", async () => {
  const response = await worker.fetch(
    new Request("https://example.test/health", { method: "POST" }),
    env
  );

  const body = await response.json();

  assert.equal(response.status, 405);
  assert.equal(body.error.code, "METHOD_NOT_ALLOWED");
  assert.equal(response.headers.get("Allow"), "GET");
});

test("allowed CORS origin receives CORS headers", async () => {
  const response = await worker.fetch(
    new Request("https://example.test/health", {
      headers: { Origin: "https://example.test" }
    }),
    env
  );

  assert.equal(
    response.headers.get("Access-Control-Allow-Origin"),
    "https://example.test"
  );
});

test("disallowed CORS origin is rejected", async () => {
  const response = await worker.fetch(
    new Request("https://example.test/health", {
      headers: { Origin: "https://untrusted.test" }
    }),
    env
  );

  assert.equal(response.status, 403);
});

test("valid CORS preflight returns 204", async () => {
  const response = await worker.fetch(
    new Request("https://example.test/health", {
      method: "OPTIONS",
      headers: {
        Origin: "https://example.test",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type"
      }
    }),
    env
  );

  assert.equal(response.status, 204);
  assert.match(
    response.headers.get("Access-Control-Allow-Methods"),
    /POST/
  );
});

test("CORS preflight rejects unsupported headers", async () => {
  const response = await worker.fetch(
    new Request("https://example.test/health", {
      method: "OPTIONS",
      headers: {
        Origin: "https://example.test",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "x-unknown-header"
      }
    }),
    env
  );

  assert.equal(response.status, 403);
});
