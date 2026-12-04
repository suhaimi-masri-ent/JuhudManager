
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("GET /health confirms D1 connection", async () => {
  const request = new Request("https://jmc.bitsuhami.workers.dev/health");

  const response = await worker.fetch(request, {
    APP_ENV: "test",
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
  });

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.status, "ok");
  assert.equal(body.service, "jmc");
  assert.equal(body.environment, "test");
  assert.equal(body.database, "connected");
});

test("GET /health reports unavailable when D1 binding is missing", async () => {
  const request = new Request("https://jmc.bitsuhami.workers.dev/health");

  const response = await worker.fetch(request, {
    APP_ENV: "test"
  });

  assert.equal(response.status, 503);

  const body = await response.json();

  assert.equal(body.status, "degraded");
  assert.equal(body.database, "unavailable");
});

test("GET /health reports unavailable when D1 query fails", async () => {
  const request = new Request("https://jmc.bitsuhami.workers.dev/health");

  const response = await worker.fetch(request, {
    APP_ENV: "test",
    DB: {
      prepare() {
        return {
          async first() {
            throw new Error("Simulated database failure");
          }
        };
      }
    }
  });

  assert.equal(response.status, 503);

  const body = await response.json();

  assert.equal(body.status, "degraded");
  assert.equal(body.database, "unavailable");
});

test("Unknown route returns 404", async () => {
  const request = new Request("https://example.test/unknown");

  const response = await worker.fetch(request, {});

  assert.equal(response.status, 404);
});

test("Disallowed origin is rejected", async () => {
  const request = new Request("https://example.test/health", {
    headers: {
      Origin: "https://untrusted.example"
    }
  });

  const response = await worker.fetch(request, {
    ALLOWED_ORIGIN: "https://suhaimi-masri-ent.github.io"
  });

  assert.equal(response.status, 403);
});
