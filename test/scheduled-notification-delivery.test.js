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

test("scheduled notification delivery does not require an HTTP service secret", async () => {
  const originalError = console.error;
  const logged = [];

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
        REGISTRATION_NOTIFICATION_SERVICE_SECRET: undefined
      }
    );

    assert.equal(logged.length, 1);
    assert.equal(
      logged[0][0],
      "Scheduled notification delivery failed"
    );

    assert.notEqual(
      logged[0][1]?.message,
      "Konfigurasi perkhidmatan notifikasi tidak tersedia."
    );
  } finally {
    console.error = originalError;
  }
});
