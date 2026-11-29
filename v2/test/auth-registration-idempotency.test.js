
import test from "node:test";
import assert from "node:assert/strict";

import {
  createRegistrationDraft
} from "../src/auth/registrations.js";

import {
  calculateRegistrationHashes
} from "../src/auth/registration/shared/shared.js";

import {
  hashValue
} from "../src/auth/crypto.js";

const env = {
  HMAC_SECRET: "test-only-hmac-secret-with-sufficient-entropy",
  ENCRYPTION_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY"
};

const idempotencyKey = "registration-test-key-0001";

function validInput(overrides = {}) {
  return {
    fullName: "Test User",
    countryCode: "MY",
    nationalId: "900101-10-1234",
    email: "test@example.com",
    whatsapp: "+60 12-345 6789",
    ...overrides
  };
}

async function createHashes(input) {
  const hashes = await calculateRegistrationHashes({
    env,
    ...input
  });

  const canonical = [
    hashes.normalizedName,
    hashes.normalizedCountry,
    hashes.nationalIdHash,
    hashes.emailHash,
    hashes.whatsappHash
  ].join("|");

  return {
    keyHash: await hashValue(
      env.HMAC_SECRET,
      `REGISTRATION_IDEMPOTENCY:v1:${idempotencyKey}`
    ),
    fingerprintHash: await hashValue(
      env.HMAC_SECRET,
      `REGISTRATION_START:v1:${canonical}`
    )
  };
}

class ReplayStatement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.args = [];
  }

  bind(...args) {
    this.args = args;
    return this;
  }

  async first() {
    const { db, sql, args } = this;

    if (sql.includes("FROM registration_start_idempotency")) {
      const [keyHash, now] = args;

      return db.idempotency.find(record =>
        record.idempotency_key_hash === keyHash &&
        record.expires_at > now
      ) ?? null;
    }

    if (
      sql.includes("FROM users u") &&
      sql.includes("WHERE u.user_id = ?1")
    ) {
      if (!db.draft) {
        return null;
      }

      if (db.draft.user_id !== args[0]) {
        return null;
      }

      return db.draft;
    }

    throw new Error("Unexpected SELECT: " + sql);
  }

  async run() {
    const { db, sql, args } = this;

    if (sql.includes("DELETE FROM registration_start_idempotency")) {
      const [keyHash, now] = args;

      db.idempotency = db.idempotency.filter(record =>
        !(
          record.idempotency_key_hash === keyHash &&
          record.expires_at <= now
        )
      );

      return { meta: { changes: 1 } };
    }

    throw new Error("Unexpected SQL: " + sql);
  }
}

class ReplayDatabase {
  constructor({ idempotency, draft }) {
    this.idempotency = idempotency;
    this.draft = draft;
  }

  prepare(sql) {
    return new ReplayStatement(this, sql);
  }
}

async function seededDatabase(input, options = {}) {
  const { keyHash, fingerprintHash } = await createHashes(input);

  const userId = "existing-registration-user";
  const identityId = "existing-email-identity";

  const db = new ReplayDatabase({
    idempotency: [{
      idempotency_id: "existing-idempotency-record",
      idempotency_key_hash: keyHash,
      request_fingerprint_hash: fingerprintHash,
      user_id: userId,
      created_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 60 * 60 * 1000).toISOString()
    }],
    draft: options.withDraft === false
      ? null
      : {
          user_id: userId,
          identity_id: identityId,
          email_status: "PENDING",
          email_expires_at: new Date(
            Date.now() + 10 * 60 * 1000
          ).toISOString(),
          national_id_detail_id: "existing-national-detail",
          whatsapp_detail_id: "existing-whatsapp-detail"
        }
  });

  return db;
}

async function create(db, input = validInput()) {
  return createRegistrationDraft({
    db,
    env,
    ...input,
    idempotencyKey
  });
}

test(
  "same idempotency key and same details replay the original draft",
  async () => {
    const input = validInput();
    const db = await seededDatabase(input);

    const result = await create(db, input);

    assert.equal(result.userId, "existing-registration-user");
    assert.equal(
      result.identities.email.identityId,
      "existing-email-identity"
    );
    assert.equal(result.resumed, true);
    assert.equal(result.nextStep, "REQUEST_EMAIL_OTP");

    // Replay must not create or replace the original record.
    assert.equal(db.idempotency.length, 1);
    assert.equal(db.idempotency[0].user_id, result.userId);
  }
);

test(
  "same idempotency key with different details is rejected with 409",
  async () => {
    const originalInput = validInput();
    const db = await seededDatabase(originalInput);

    const changedInput = validInput({
      whatsapp: "+60 19-876 5432"
    });

    await assert.rejects(
      create(db, changedInput),
      error => {
        assert.equal(error.status, 409);
        assert.match(
          error.message,
          /already used for different registration details/i
        );
        return true;
      }
    );

    assert.equal(db.idempotency.length, 1);
  }
);

test(
  "idempotency replay is rejected when the original draft no longer exists",
  async () => {
    const input = validInput();
    const db = await seededDatabase(input, {
      withDraft: false
    });

    await assert.rejects(
      create(db, input),
      error => {
        assert.equal(error.status, 409);
        assert.match(
          error.message,
          /original registration can no longer be resumed/i
        );
        return true;
      }
    );

    assert.equal(db.idempotency.length, 1);
  }
);
