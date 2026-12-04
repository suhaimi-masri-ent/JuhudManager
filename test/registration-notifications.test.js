import test from "node:test";
import assert from "node:assert/strict";

import {
  sendRegistrationDecisionEmail
} from "../src/email/registration-notifications.js";

const notificationId = "123e4567-e89b-42d3-a456-426614174000";

function validInput() {
  return {
    apiKey: "test-api-key",
    fromEmail: "noreply@example.com",
    to: "applicant@example.com",
    notificationId,
    notificationType: "REGISTRATION_APPROVED",
    reason: null,
    permittedNextActions: ["SELF_SERVICE_ACCOUNT_ACTIVATION"]
  };
}

test("Brevo request includes stable notification idempotency key", async () => {
  const originalFetch = globalThis.fetch;
  let capturedRequest;

  try {
    globalThis.fetch = async (url, options) => {
      capturedRequest = { url, options };

      return {
        ok: true,
        status: 201
      };
    };

    const result = await sendRegistrationDecisionEmail(validInput());

    assert.equal(result.accepted, true);
    assert.equal(result.duplicate, false);
    assert.equal(
      capturedRequest.url,
      "https://api.brevo.com/v3/smtp/email"
    );

    const body = JSON.parse(capturedRequest.options.body);

    assert.equal(
      body.headers.idempotencyKey,
      notificationId
    );
    assert.equal(body.to[0].email, "applicant@example.com");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Brevo duplicate_parameter is treated as already accepted", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = async () => ({
      ok: false,
      status: 400,
      json: async () => ({
        code: "duplicate_parameter",
        message: "Email for the idempotency key has already been processed"
      })
    });

    const result = await sendRegistrationDecisionEmail(validInput());

    assert.deepEqual(result, {
      accepted: true,
      duplicate: true
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Other Brevo errors remain delivery failures", async () => {
  const originalFetch = globalThis.fetch;

  try {
    globalThis.fetch = async () => ({
      ok: false,
      status: 401,
      json: async () => ({
        code: "unauthorized",
        message: "Invalid API key"
      })
    });

    await assert.rejects(
      sendRegistrationDecisionEmail(validInput()),
      /Registration notification delivery failed/
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Invalid notification idempotency key is rejected before sending", async () => {
  const originalFetch = globalThis.fetch;
  let sendCount = 0;

  try {
    globalThis.fetch = async () => {
      sendCount += 1;
      return { ok: true, status: 201 };
    };

    await assert.rejects(
      sendRegistrationDecisionEmail({
        ...validInput(),
        notificationId: "not-a-uuid"
      }),
      /configuration is invalid/
    );

    assert.equal(sendCount, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
