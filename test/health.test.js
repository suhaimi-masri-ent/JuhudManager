import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

test("GET /health returns New Core service status", async () => {
  const request = new Request("https://example.test/health");

  const response = await worker.fetch(request, {
    APP_ENV: "test"
  });

  assert.equal(response.status, 200);

  const body = await response.json();

  assert.equal(body.status, "ok");
  assert.equal(body.service, "juhudmanager-new-core-api");
  assert.equal(body.environment, "test");
  assert.equal(body.database, "not_configured");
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
