import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import {
  processRegistrationNotificationBatch
} from "../src/security/registration-notification-delivery.js";

import {
  encryptRegistrationEmail
} from "../src/security/registration-email-encryption.js";

const NOW = "2099-01-01T12:00:00.000Z";
const KEY = "A".repeat(43);

const migrationNames = [
  "0002_core_entities.sql",
  "0003_registration_cases.sql",
  "0004_identity_registry.sql",
  "0005_case_identity_links.sql",
  "0008_audit_and_idempotency.sql",
  "0015_registration_lifecycle_foundation.sql",
  "0018_registration_notification_outbox.sql",
  "0023_registration_email_contacts.sql",
  "0024_registration_notification_delivery.sql"
];

class D1Statement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.values = [];
  }

  bind(...values) {
    this.values = values;
    return this;
  }

  async first() {
    return this.db.prepare(this.sql).get(...this.values) ?? null;
  }

  async all() {
    return {
      results: this.db.prepare(this.sql).all(...this.values)
    };
  }

  async run() {
    const result = this.db.prepare(this.sql).run(...this.values);
    return { meta: { changes: Number(result.changes) } };
  }
}

class SQLiteD1 {
  constructor(sqlite) {
    this.sqlite = sqlite;
  }

  prepare(sql) {
    return new D1Statement(this.sqlite, sql);
  }

  async batch(statements) {
    this.sqlite.exec("BEGIN IMMEDIATE");

    try {
      const results = statements.map(statement =>
        this.sqlite.prepare(statement.sql).run(...statement.values)
      );

      this.sqlite.exec("COMMIT");

      return results.map(result => ({
        meta: { changes: Number(result.changes) }
      }));
    } catch (error) {
      this.sqlite.exec("ROLLBACK");
      throw error;
    }
  }
}


async function createFixture({
  verified = true,
  notificationType = "REGISTRATION_APPROVED",
  registrationMethod = "METHOD_A"
} = {}) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON");

  for (const name of migrationNames) {
    sqlite.exec(readFileSync(
      new URL(`../migrations/${name}`, import.meta.url),
      "utf8"
    ));
  }

  sqlite.prepare(`
    INSERT INTO individuals (
      individual_id, created_by, updated_by
    )
    VALUES ('individual-1', 'test', 'test')
  `).run();

  sqlite.prepare(`
    INSERT INTO registration_cases (
      case_id, individual_id, registration_status,
      created_by, updated_by
    )
    VALUES (
      'case-1', 'individual-1', 'APPROVED', 'test', 'test'
    )
  `).run();

  sqlite.prepare(`
    INSERT INTO registration_case_profiles (
      case_id,
      registration_method,
      issuing_country_code,
      workflow_stage
    )
    VALUES (
      'case-1',
      ?,
      ?,
      'APPROVED'
    )
  `).run(
    registrationMethod,
    registrationMethod === "METHOD_B" ? "MY" : null
  );

  
  sqlite.prepare(`
    INSERT INTO case_reviews (
      review_id, case_id, review_round, review_outcome,
      reason, reviewed_by, created_at
    )
    VALUES (
      'review-1', 'case-1', 1, 'APPROVED',
      NULL, 'admin-1', ?
    )
  `).run(NOW);

  sqlite.prepare(`
    INSERT INTO identity_claims (
      claim_id, individual_id, identity_type,
      issuer_scope, claim_status, reserved_at,
      expires_at, verified_at, created_by, updated_by
    )
    VALUES (
      'claim-1', 'individual-1', 'LOGIN_EMAIL',
      'GLOBAL', ?, ?, ?, ?, 'test', 'test'
    )
  `).run(
    verified ? "VERIFIED" : "RESERVED",
    NOW,
    new Date(Date.parse(NOW) + 15 * 60_000).toISOString(),
    verified ? NOW : null
  );


  const linkPurpose =
    registrationMethod === "METHOD_B"
      ? "CONTACT"
      : "PRIMARY_IDENTITY";

  sqlite.prepare(`
    INSERT INTO case_identity_claims (
      link_id, case_id, claim_id, individual_id,
      link_purpose, link_status, created_by, updated_by
    )
    VALUES (
      'link-1', 'case-1', 'claim-1', 'individual-1',
      ?, 'ACTIVE', 'test', 'test'
    )
  `).run(linkPurpose);

  
  if (verified) {
    sqlite.prepare(`
      INSERT INTO identity_verifications (
        verification_id, claim_id, verification_method,
        verification_status, attempt_count, verified_by,
        created_at, completed_at
      )
      VALUES (
        'verification-1', 'claim-1', 'EMAIL_OTP',
        'SUCCESS', 0, 'test', ?, ?
      )
    `).run(NOW, NOW);
  }

  const encrypted = await encryptRegistrationEmail({
    email: "applicant@example.com",
    caseId: "case-1",
    claimId: "claim-1",
    key: KEY
  });

  sqlite.prepare(`
    INSERT INTO registration_email_contacts (
      contact_id, case_id, claim_id,
      encryption_algorithm, key_version, nonce, ciphertext
    )
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    "contact-1",
    "case-1",
    "claim-1",
    encrypted.encryptionAlgorithm,
    encrypted.keyVersion,
    encrypted.nonce,
    encrypted.ciphertext
  );

  const payload = JSON.stringify({
    caseId: "case-1",
    decision: "APPROVED",
    reason: null,
    permittedNextActions: ["SELF_SERVICE_ACCOUNT_ACTIVATION"]
  });

  sqlite.prepare(`
    INSERT INTO registration_notification_outbox (
      notification_id, review_id, case_id, individual_id,
      notification_type, template_key, payload_json,
      created_at, updated_at
    )
    VALUES (
      'notification-1', 'review-1', 'case-1', 'individual-1',
      ?, ?, ?, ?, ?
    )
  `).run(
    notificationType,
    notificationType,
    payload,
    NOW,
    NOW
  );

  return {
    sqlite,
    db: new SQLiteD1(sqlite)
  };
}

test("Verified EMAIL_OTP recipient receives registration decision", async () => {
  const fixture = await createFixture();
  const delivered = [];

  try {
    const result = await processRegistrationNotificationBatch({
      db: fixture.db,
      encryptionKey: KEY,
      now: NOW,
      sendEmail: async message => delivered.push(message)
    });

    assert.equal(result.claimed, 1);
    assert.equal(result.sent, 1);
    assert.equal(result.failed, 0);
    assert.equal(delivered.length, 1);
    assert.equal(delivered[0].to, "applicant@example.com");
    assert.equal(
      delivered[0].notificationType,
      "REGISTRATION_APPROVED"
    );

    const saved = fixture.sqlite.prepare(`
      SELECT delivery_status, attempt_count, sent_at
      FROM registration_notification_outbox
      WHERE notification_id = 'notification-1'
    `).get();

    assert.equal(saved.delivery_status, "SENT");
    assert.equal(saved.attempt_count, 1);
    assert.ok(saved.sent_at);
  } finally {
    fixture.sqlite.close();
  }
});


test("Verified Method B CONTACT email receives registration decision", async () => {
  const fixture = await createFixture({
    registrationMethod: "METHOD_B"
  });
  const delivered = [];

  try {
    const result = await processRegistrationNotificationBatch({
      db: fixture.db,
      encryptionKey: KEY,
      now: NOW,
      sendEmail: async message => delivered.push(message)
    });

    assert.equal(result.claimed, 1);
    assert.equal(result.sent, 1);
    assert.equal(result.cancelled, 0);
    assert.equal(delivered.length, 1);
    assert.equal(delivered[0].to, "applicant@example.com");
  } finally {
    fixture.sqlite.close();
  }
});


test("Unverified email identity is never sent a decision email", async () => {
  const fixture = await createFixture({ verified: false });
  let sendCount = 0;

  try {
    const result = await processRegistrationNotificationBatch({
      db: fixture.db,
      encryptionKey: KEY,
      now: NOW,
      sendEmail: async () => {
        sendCount += 1;
      }
    });

    assert.equal(result.cancelled, 1);
    assert.equal(result.failed, 0);
    assert.equal(sendCount, 0);

    const saved = fixture.sqlite.prepare(`
      SELECT delivery_status, last_error, next_attempt_at
      FROM registration_notification_outbox
      WHERE notification_id = 'notification-1'
    `).get();

    assert.equal(saved.delivery_status, "CANCELLED");
    assert.equal(
      saved.last_error,
      "VERIFIED_EMAIL_RECIPIENT_UNAVAILABLE"
    );
    assert.equal(saved.next_attempt_at, null);
  } finally {
    fixture.sqlite.close();
  }
});

test("Provider failure is recorded and retried after its delay", async () => {
  const fixture = await createFixture();
  let sendCount = 0;

  try {
    const first = await processRegistrationNotificationBatch({
      db: fixture.db,
      encryptionKey: KEY,
      now: NOW,
      sendEmail: async () => {
        sendCount += 1;
        throw new Error("Provider unavailable");
      }
    });

    assert.equal(first.failed, 1);

    const failed = fixture.sqlite.prepare(`
      SELECT delivery_status, attempt_count, next_attempt_at
      FROM registration_notification_outbox
      WHERE notification_id = 'notification-1'
    `).get();

    assert.equal(failed.delivery_status, "FAILED");
    assert.equal(failed.attempt_count, 1);
    assert.ok(failed.next_attempt_at);

    const tooEarly = await processRegistrationNotificationBatch({
      db: fixture.db,
      encryptionKey: KEY,
      now: new Date(
        new Date(NOW).getTime() + 30_000
      ),
      sendEmail: async () => {
        sendCount += 1;
      }
    });

    assert.equal(tooEarly.claimed, 0);

    const retry = await processRegistrationNotificationBatch({
      db: fixture.db,
      encryptionKey: KEY,
      now: new Date(
        new Date(NOW).getTime() + 61_000
      ),
      sendEmail: async () => {
        sendCount += 1;
      }
    });

    assert.equal(retry.sent, 1);
    assert.equal(sendCount, 2);

    const saved = fixture.sqlite.prepare(`
      SELECT delivery_status, attempt_count
      FROM registration_notification_outbox
      WHERE notification_id = 'notification-1'
    `).get();

    assert.equal(saved.delivery_status, "SENT");
    assert.equal(saved.attempt_count, 2);
  } finally {
    fixture.sqlite.close();
  }
});

test("A sent notification is not sent a second time", async () => {
  const fixture = await createFixture();
  let sendCount = 0;

  try {
    const sendEmail = async () => {
      sendCount += 1;
    };

    await processRegistrationNotificationBatch({
      db: fixture.db,
      encryptionKey: KEY,
      now: NOW,
      sendEmail
    });

    const second = await processRegistrationNotificationBatch({
      db: fixture.db,
      encryptionKey: KEY,
      now: new Date(
        new Date(NOW).getTime() + 60_000
      ),
      sendEmail
    });

    assert.equal(second.claimed, 0);
    assert.equal(sendCount, 1);
  } finally {
    fixture.sqlite.close();
  }
});


test("Unverified recipient is cancelled without retry", async () => {
  const fixture = await createFixture({ verified: false });
  let sendCount = 0;

  try {
    const result = await processRegistrationNotificationBatch({
      db: fixture.db,
      encryptionKey: KEY,
      now: NOW,
      sendEmail: async () => {
        sendCount += 1;
      }
    });

    assert.equal(result.cancelled, 1);
    assert.equal(result.failed, 0);
    assert.equal(sendCount, 0);

    const saved = fixture.sqlite.prepare(`
      SELECT delivery_status, next_attempt_at, lease_token
      FROM registration_notification_outbox
      WHERE notification_id = 'notification-1'
    `).get();

    assert.equal(saved.delivery_status, "CANCELLED");
    assert.equal(saved.next_attempt_at, null);
    assert.equal(saved.lease_token, null);
  } finally {
    fixture.sqlite.close();
  }
});

test("Expired fifth attempt is finalized and audited", async () => {
  const fixture = await createFixture();

  try {
    fixture.sqlite.prepare(`
      UPDATE registration_notification_outbox
      SET
        delivery_status = 'PROCESSING',
        attempt_count = 5,
        lease_token = 'expired-lease',
        lease_expires_at = '2099-01-01T11:59:00.000Z',
        updated_at = '2099-01-01T11:59:00.000Z'
      WHERE notification_id = 'notification-1'
    `).run();

    const result = await processRegistrationNotificationBatch({
      db: fixture.db,
      encryptionKey: KEY,
      now: NOW,
      sendEmail: async () => {
        assert.fail("An exhausted notification must not be sent.");
      }
    });

    assert.equal(result.recovered, 1);
    assert.equal(result.claimed, 0);

    const saved = fixture.sqlite.prepare(`
      SELECT
        delivery_status,
        attempt_count,
        lease_token,
        lease_expires_at,
        next_attempt_at,
        last_error
      FROM registration_notification_outbox
      WHERE notification_id = 'notification-1'
    `).get();

    assert.equal(saved.delivery_status, "FAILED");
    assert.equal(saved.attempt_count, 5);
    assert.equal(saved.lease_token, null);
    assert.equal(saved.lease_expires_at, null);
    assert.equal(saved.next_attempt_at, null);
    assert.equal(
      saved.last_error,
      "MAX_ATTEMPTS_EXHAUSTED_AFTER_EXPIRED_LEASE"
    );

    const audit = fixture.sqlite.prepare(`
      SELECT action, outcome
      FROM audit_events
      WHERE entity_id = 'notification-1'
        AND action = 'REGISTRATION_NOTIFICATION_EXHAUSTED'
    `).get();

    assert.equal(
      audit.action,
      "REGISTRATION_NOTIFICATION_EXHAUSTED"
    );
    assert.equal(audit.outcome, "FAILED");
  } finally {
    fixture.sqlite.close();
  }
});


test("Expired exhausted lease remains unchanged if audit insertion fails", async () => {
  const fixture = await createFixture();

  try {
    fixture.sqlite.exec(`
      CREATE TRIGGER test_fail_notification_audit
      BEFORE INSERT ON audit_events
      WHEN NEW.action = 'REGISTRATION_NOTIFICATION_EXHAUSTED'
      BEGIN
        SELECT RAISE(ABORT, 'Simulated audit insertion failure');
      END;
    `);

    fixture.sqlite.prepare(`
      UPDATE registration_notification_outbox
      SET
        delivery_status = 'PROCESSING',
        attempt_count = 5,
        lease_token = 'expired-lease',
        lease_expires_at = '2099-01-01T11:59:00.000Z',
        updated_at = '2099-01-01T11:59:00.000Z'
      WHERE notification_id = 'notification-1'
    `).run();

    await assert.rejects(
      processRegistrationNotificationBatch({
        db: fixture.db,
        encryptionKey: KEY,
        now: NOW,
        sendEmail: async () => {
          assert.fail("An exhausted notification must not be sent.");
        }
      }),
      /Simulated audit insertion failure/
    );

    const saved = fixture.sqlite.prepare(`
      SELECT
        delivery_status,
        attempt_count,
        lease_token,
        lease_expires_at
      FROM registration_notification_outbox
      WHERE notification_id = 'notification-1'
    `).get();

    assert.equal(saved.delivery_status, "PROCESSING");
    assert.equal(saved.attempt_count, 5);
    assert.equal(saved.lease_token, "expired-lease");
    assert.equal(
      saved.lease_expires_at,
      "2099-01-01T11:59:00.000Z"
    );

    const audit = fixture.sqlite.prepare(`
      SELECT COUNT(*) AS total
      FROM audit_events
      WHERE action = 'REGISTRATION_NOTIFICATION_EXHAUSTED'
    `).get();

    assert.equal(audit.total, 0);
  } finally {
    fixture.sqlite.close();
  }
});


test("Database SENT persistence failure is not treated as provider failure", async () => {
  const fixture = await createFixture();
  let sendCount = 0;

  const originalBatch = fixture.db.batch.bind(fixture.db);

  fixture.db.batch = async statements => {
    if (
      statements.some(statement =>
        statement.sql.includes("UPDATE registration_notification_outbox")
      )
    ) {
      throw new Error("Simulated database persistence failure");
    }

    return originalBatch(statements);
  };

  try {
    await assert.rejects(
      processRegistrationNotificationBatch({
        db: fixture.db,
        encryptionKey: KEY,
        now: NOW,
        sendEmail: async () => {
          sendCount += 1;
        }
      }),
      /Simulated database persistence failure/
    );

    assert.equal(sendCount, 1);

    const saved = fixture.sqlite.prepare(`
      SELECT delivery_status, attempt_count
      FROM registration_notification_outbox
      WHERE notification_id = 'notification-1'
    `).get();

    assert.equal(saved.delivery_status, "PROCESSING");
    assert.equal(saved.attempt_count, 1);
  } finally {
    fixture.sqlite.close();
  }
});


test("Concurrent workers cannot both claim and send the same notification", async () => {
  const fixture = await createFixture();
  let sendCount = 0;

  try {
    const sendEmail = async () => {
      sendCount += 1;
    };

    const results = await Promise.all([
      processRegistrationNotificationBatch({
        db: fixture.db,
        encryptionKey: KEY,
        now: NOW,
        sendEmail
      }),
      processRegistrationNotificationBatch({
        db: fixture.db,
        encryptionKey: KEY,
        now: NOW,
        sendEmail
      })
    ]);

    assert.equal(sendCount, 1);
    assert.equal(
      results.reduce((total, result) => total + result.sent, 0),
      1
    );
    assert.equal(
      results.reduce((total, result) => total + result.claimed, 0),
      1
    );

    const saved = fixture.sqlite.prepare(`
      SELECT delivery_status, attempt_count
      FROM registration_notification_outbox
      WHERE notification_id = 'notification-1'
    `).get();

    assert.equal(saved.delivery_status, "SENT");
    assert.equal(saved.attempt_count, 1);
  } finally {
    fixture.sqlite.close();
  }
});

test("Provider timeout is recorded as failure and scheduled for retry", async () => {
  const fixture = await createFixture();

  try {
    const result = await processRegistrationNotificationBatch({
      db: fixture.db,
      encryptionKey: KEY,
      now: NOW,
      sendEmail: async () => {
        const error = new Error("Simulated provider timeout");
        error.name = "AbortError";
        throw error;
      }
    });

    assert.equal(result.claimed, 1);
    assert.equal(result.failed, 1);

    const saved = fixture.sqlite.prepare(`
      SELECT
        delivery_status,
        attempt_count,
        next_attempt_at,
        lease_token,
        lease_expires_at
      FROM registration_notification_outbox
      WHERE notification_id = 'notification-1'
    `).get();

    assert.equal(saved.delivery_status, "FAILED");
    assert.equal(saved.attempt_count, 1);
    assert.equal(
      saved.next_attempt_at,
      new Date(Date.parse(NOW) + 60_000).toISOString()
    );
    assert.equal(saved.lease_token, null);
    assert.equal(saved.lease_expires_at, null);
  } finally {
    fixture.sqlite.close();
  }
});

test("Fifth provider failure exhausts attempts without another retry", async () => {
  const fixture = await createFixture();

  try {
    fixture.sqlite.prepare(`
      UPDATE registration_notification_outbox
      SET
        delivery_status = 'FAILED',
        attempt_count = 4,
        next_attempt_at = '2099-01-01T11:59:00.000Z',
        updated_at = '2099-01-01T11:59:00.000Z'
      WHERE notification_id = 'notification-1'
    `).run();

    const result = await processRegistrationNotificationBatch({
      db: fixture.db,
      encryptionKey: KEY,
      now: NOW,
      sendEmail: async () => {
        throw new Error("Simulated fifth provider failure");
      }
    });

    assert.equal(result.claimed, 1);
    assert.equal(result.failed, 1);

    const saved = fixture.sqlite.prepare(`
      SELECT
        delivery_status,
        attempt_count,
        next_attempt_at,
        lease_token,
        lease_expires_at
      FROM registration_notification_outbox
      WHERE notification_id = 'notification-1'
    `).get();

    assert.equal(saved.delivery_status, "FAILED");
    assert.equal(saved.attempt_count, 5);
    assert.equal(saved.next_attempt_at, null);
    assert.equal(saved.lease_token, null);
    assert.equal(saved.lease_expires_at, null);
  } finally {
    fixture.sqlite.close();
  }
});


test("Expired lease during active send allows takeover but rejects stale completion", async () => {
  const fixture = await createFixture();
  let sendCount = 0;
  let signalFirstSendStarted;
  let releaseFirstSend;

  const firstSendStarted = new Promise(resolve => {
    signalFirstSendStarted = resolve;
  });

  const firstSendGate = new Promise(resolve => {
    releaseFirstSend = resolve;
  });

  try {
    const firstWorker = processRegistrationNotificationBatch({
      db: fixture.db,
      encryptionKey: KEY,
      now: NOW,
      sendEmail: async () => {
        sendCount += 1;
        signalFirstSendStarted();
        await firstSendGate;
      }
    });

    await firstSendStarted;

    const secondWorker = await processRegistrationNotificationBatch({
      db: fixture.db,
      encryptionKey: KEY,
      now: new Date(Date.parse(NOW) + 2 * 60_000 + 1),
      sendEmail: async () => {
        sendCount += 1;
      }
    });

    assert.equal(secondWorker.claimed, 1);
    assert.equal(secondWorker.sent, 1);
    assert.equal(sendCount, 2);

    const savedAfterTakeover = fixture.sqlite.prepare(`
      SELECT delivery_status, attempt_count
      FROM registration_notification_outbox
      WHERE notification_id = 'notification-1'
    `).get();

    assert.equal(savedAfterTakeover.delivery_status, "SENT");
    assert.equal(savedAfterTakeover.attempt_count, 2);

    releaseFirstSend();

    await assert.rejects(
      firstWorker,
      error => error?.code === "NOTIFICATION_LEASE_LOST"
    );

    const savedAfterStaleCompletion = fixture.sqlite.prepare(`
      SELECT delivery_status, attempt_count, lease_token
      FROM registration_notification_outbox
      WHERE notification_id = 'notification-1'
    `).get();

    assert.equal(savedAfterStaleCompletion.delivery_status, "SENT");
    assert.equal(savedAfterStaleCompletion.attempt_count, 2);
    assert.equal(savedAfterStaleCompletion.lease_token, null);
  } finally {
    releaseFirstSend?.();
    fixture.sqlite.close();
  }
});

