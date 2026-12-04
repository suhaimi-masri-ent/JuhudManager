
import test from "node:test";
import assert from "node:assert/strict";

import worker from "../src/index.js";

test("scheduled notification delivery handles configuration failure safely", async () => {
  const originalError = console.error;
  const logged = [];

  console.error = (...args) => {
    logged.push(args);
  };

  try {
    await assert.doesNotReject(
      worker.scheduled(
        {
          cron: "* * * * *",
          scheduledTime: Date.parse("2026-12-04T00:00:00.000Z")
        },
        {}
      )
    );

    assert.equal(logged.length, 1);
    assert.equal(
      logged[0][0],
      "Scheduled notification delivery failed"
    );
  } finally {
    console.error = originalError;
  }
});

test("scheduled notification delivery reaches D1 without HTTP service secret", async () => {
  const originalError = console.error;
  const logged = [];

  const dbReached = new Error("SCHEDULED_D1_REACHED");

  const fakeDb = {
    prepare() {
      return {
        bind() {
          return this;
        },
        async all() {
          throw dbReached;
        }
      };
    },
    async batch() {
      throw new Error("Unexpected batch call");
    }
  };

  console.error = (...args) => {
    logged.push(args);
  };

  try {
    await worker.scheduled(
      {
        cron: "* * * * *",
        scheduledTime: Date.parse("2026-12-04T00:00:00.000Z")
      },
      {
        DB: fakeDb,
        BREVO_API_KEY: "test-api-key",
        BREVO_FROM_EMAIL: "noreply@example.com",
        REGISTRATION_EMAIL_ENCRYPTION_KEY_V1: "A".repeat(43)
      }
    );

    assert.equal(logged.length, 1);
    assert.equal(
      logged[0][0],
      "Scheduled notification delivery failed"
    );

    assert.equal(
      logged[0][1]?.message,
      "SCHEDULED_D1_REACHED"
    );
  } finally {
    console.error = originalError;
  }
});
