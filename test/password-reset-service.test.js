import test from "node:test";
import assert from "node:assert/strict";

import {
  requestPasswordReset,
  passwordResetServiceConfiguration
} from "../src/security/password-reset-service.js";

import {
  digestResetToken
} from "../src/security/reset-token.js";

const IDENTITY_SECRET =
  "test-only-identity-secret-with-at-least-32-bytes";

const RESET_SECRET =
  "test-only-dedicated-reset-secret-at-least-32-bytes";

const KEY_RING = {
  V1: IDENTITY_SECRET
};

const ELIGIBLE_ACCOUNT = {
  user_id: "user-test-001",
  credential_version: 1
};

class FakeStatement {
  constructor(db, sql) {
    this.db = db;
    this.sql = sql;
    this.bindings = [];
  }

  bind(...values) {
    this.bindings = values;
    return this;
  }

  async all() {
    if (this.sql.includes("SELECT DISTINCT")) {
      return { results: this.db.accounts };
    }

    if (this.sql.includes("SELECT reset_token_id")) {
      return { results: this.db.outstandingTokens };
    }

    return { results: [] };
  }

  async run() {
    this.db.runStatements.push(this);
    return { success: true };
  }
}

class FakeD1 {
  constructor({
    accounts = [ELIGIBLE_ACCOUNT],
    outstandingTokens = []
  } = {}) {
    this.accounts = accounts;
    this.outstandingTokens = outstandingTokens;
    this.batches = [];
    this.runStatements = [];
    this.preparedStatements = [];
  }

  prepare(sql) {
    const statement = new FakeStatement(this, sql);
    this.preparedStatements.push(statement);
    return statement;
  }

  async batch(statements) {
    this.batches.push(statements);
    return statements.map(() => ({ success: true }));
  }
}

function createRequestOptions(overrides = {}) {
  return {
    db: new FakeD1(),
    email: " User@Example.com ",
    keyRing: KEY_RING,
    tokenHmacSecret: RESET_SECRET,
    baseUrl: "https://example.com/reset-password",
    sendEmail: async () => {},
    requestId: "request-test-001",
    now: new Date(),
    ...overrides
  };
}

test("Password reset returns a generic response", async () => {
  const result = await requestPasswordReset(
    createRequestOptions()
  );

  assert.deepEqual(
    result,
    passwordResetServiceConfiguration.genericResponse
  );
});

test("Password reset uses a dedicated token HMAC secret", async () => {
  const db = new FakeD1();
  let deliveredEmail;

  await requestPasswordReset(
    createRequestOptions({
      db,
      sendEmail: async message => {
        deliveredEmail = message;
      }
    })
  );

  const token = new URL(deliveredEmail.resetUrl)
    .searchParams.get("token");

  assert.ok(token);

  const expectedDigest = await digestResetToken(
    token,
    RESET_SECRET
  );

  const insertStatement = db.batches[0].find(
    statement =>
      statement.sql.includes(
        "INSERT INTO password_reset_tokens"
      )
  );

  assert.ok(insertStatement);
  assert.equal(insertStatement.bindings[2], expectedDigest);
  assert.notEqual(insertStatement.bindings[2], token);
});

test("Identity fingerprint secret is not used as reset-token secret", async () => {
  const db = new FakeD1();
  let deliveredEmail;

  await requestPasswordReset(
    createRequestOptions({
      db,
      sendEmail: async message => {
        deliveredEmail = message;
      }
    })
  );

  const token = new URL(deliveredEmail.resetUrl)
    .searchParams.get("token");

  const digestWithIdentitySecret = await digestResetToken(
    token,
    IDENTITY_SECRET
  );

  const insertStatement = db.batches[0].find(
    statement =>
      statement.sql.includes(
        "INSERT INTO password_reset_tokens"
      )
  );

  assert.notEqual(
    insertStatement.bindings[2],
    digestWithIdentitySecret
  );
});

test("No token is issued when no eligible account is found", async () => {
  const db = new FakeD1({ accounts: [] });
  let emailSent = false;

  const result = await requestPasswordReset(
    createRequestOptions({
      db,
      sendEmail: async () => {
        emailSent = true;
      }
    })
  );

  assert.deepEqual(
    result,
    passwordResetServiceConfiguration.genericResponse
  );

  assert.equal(emailSent, false);
  assert.equal(db.batches.length, 0);
});

test("No token is issued when identity resolves ambiguously", async () => {
  const db = new FakeD1({
    accounts: [
      ELIGIBLE_ACCOUNT,
      {
        user_id: "user-test-002",
        credential_version: 1
      }
    ]
  });

  let emailSent = false;

  await requestPasswordReset(
    createRequestOptions({
      db,
      sendEmail: async () => {
        emailSent = true;
      }
    })
  );

  assert.equal(emailSent, false);
  assert.equal(db.batches.length, 0);
});

test("Invalid email receives the generic response", async () => {
  const db = new FakeD1();
  let emailSent = false;

  const result = await requestPasswordReset(
    createRequestOptions({
      db,
      email: "not-an-email",
      sendEmail: async () => {
        emailSent = true;
      }
    })
  );

  assert.deepEqual(
    result,
    passwordResetServiceConfiguration.genericResponse
  );

  assert.equal(emailSent, false);
  assert.equal(db.batches.length, 0);
});

test("Previous outstanding tokens are revoked before a new token is issued", async () => {
  const db = new FakeD1({
    outstandingTokens: [
      { reset_token_id: "old-token-001" }
    ]
  });

  await requestPasswordReset(
    createRequestOptions({ db })
  );

  const firstBatch = db.batches[0];

  assert.ok(
    firstBatch.some(statement =>
      statement.sql.includes(
        "UPDATE password_reset_tokens"
      ) &&
      statement.sql.includes("revocation_reason")
    )
  );

  assert.ok(
    firstBatch.some(statement =>
      statement.sql.includes(
        "INSERT INTO password_reset_tokens"
      )
    )
  );

  assert.ok(
    firstBatch.some(statement =>
      statement.sql.includes(
        "RESET_TOKEN_REVOKED"
      )
    )
  );
});

test("Successful email delivery changes PENDING to SENT", async () => {
  const db = new FakeD1();

  await requestPasswordReset(
    createRequestOptions({ db })
  );

  assert.equal(db.batches.length, 1);
  assert.equal(db.runStatements.length, 1);

  assert.match(
    db.runStatements[0].sql,
    /SET delivery_status = 'SENT'/
  );
});

test("Successful email delivery does not create a duplicate recovery event", async () => {
  const db = new FakeD1();

  await requestPasswordReset(
    createRequestOptions({ db })
  );

  const secondBatch = db.batches[1] ?? [];

  assert.equal(secondBatch.length, 0);

  assert.equal(
    db.runStatements.length,
    1
  );
});

test("Email delivery failure marks the token FAILED and revoked", async () => {
  const db = new FakeD1();

  await requestPasswordReset(
    createRequestOptions({
      db,
      sendEmail: async () => {
        throw new Error("Simulated email delivery failure");
      }
    })
  );

  assert.equal(db.batches.length, 2);

  const failureStatements = db.batches[1];

  assert.ok(
    failureStatements.some(statement =>
      statement.sql.includes(
        "delivery_status = 'FAILED'"
      ) &&
      statement.sql.includes("revoked_at")
    )
  );

  assert.ok(
    failureStatements.some(statement =>
      statement.sql.includes(
        "EMAIL_DELIVERY_FAILED"
      )
    )
  );
});

test("Missing dedicated reset-token secret is rejected", async () => {
  await assert.rejects(
    () => requestPasswordReset(
      createRequestOptions({
        tokenHmacSecret: undefined
      })
    ),
    /at least 32 bytes/
  );
});

test("Short dedicated reset-token secret is rejected", async () => {
  await assert.rejects(
    () => requestPasswordReset(
      createRequestOptions({
        tokenHmacSecret: "short"
      })
    ),
    /at least 32 bytes/
  );
});

test("Insecure non-localhost reset URL is rejected", async () => {
  await assert.rejects(
    () => requestPasswordReset(
      createRequestOptions({
        baseUrl: "http://example.com/reset-password"
      })
    ),
    /HTTPS/
  );
});

test("Reset URL receives the raw token only for email delivery", async () => {
  const db = new FakeD1();
  let deliveredEmail;

  await requestPasswordReset(
    createRequestOptions({
      db,
      sendEmail: async message => {
        deliveredEmail = message;
      }
    })
  );

  const token = new URL(deliveredEmail.resetUrl)
    .searchParams.get("token");

  assert.ok(token);

  const allBindings = db.batches
    .flat()
    .flatMap(statement => statement.bindings);

  assert.equal(allBindings.includes(token), false);
});
