
import test from "node:test";
import assert from "node:assert/strict";

import {
  sendPasswordResetEmail
} from "../src/email/brevo.js";

const validOptions = {
  apiKey: "test-brevo-api-key",
  fromEmail: "noreply@example.test",
  fromName: "JuhudManager",
  to: "person@example.test",
  resetUrl: "https://example.test/reset-password?token=test-token",
  expiresInMinutes: 15
};

async function withMockFetch(mock, callback) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = mock;

  try {
    await callback();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("sends a password reset email through Brevo", async () => {
  await withMockFetch(async (url, options) => {
    assert.equal(
      url,
      "https://api.brevo.com/v3/smtp/email"
    );

    assert.equal(options.method, "POST");
    assert.equal(
      options.headers["api-key"],
      "test-brevo-api-key"
    );

    const payload = JSON.parse(options.body);

    assert.equal(payload.sender.email, validOptions.fromEmail);
    assert.equal(payload.to[0].email, validOptions.to);
    assert.match(payload.subject, /Tetapan Semula Kata Laluan/);
    assert.match(payload.htmlContent, /reset-password/);

    return new Response(null, { status: 201 });
  }, async () => {
    const result = await sendPasswordResetEmail(validOptions);

    assert.deepEqual(result, { accepted: true });
  });
});

test("rejects incomplete Brevo configuration", async () => {
  await assert.rejects(
    () => sendPasswordResetEmail({
      ...validOptions,
      apiKey: ""
    }),
    /configuration is incomplete/
  );
});

test("rejects a non-HTTPS reset URL", async () => {
  await assert.rejects(
    () => sendPasswordResetEmail({
      ...validOptions,
      resetUrl: "http://example.test/reset-password"
    }),
    /HTTPS/
  );
});

test("does not expose Brevo provider errors", async () => {
  await withMockFetch(
    async () => new Response("Sensitive provider details", {
      status: 500
    }),
    async () => {
      await assert.rejects(
        () => sendPasswordResetEmail(validOptions),
        error => {
          assert.equal(
            error.message,
            "Password reset email delivery failed."
          );

          assert.equal(
            error.message.includes("Sensitive"),
            false
          );

          return true;
        }
      );
    }
  );
});
