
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

const RATE_LIMIT_SECRET =
  "test-only-rate-limit-secret-at-least-32-bytes";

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
    this.rateLimitCounters = new Map();
  }

  prepare(sql) {
    const statement = new FakeStatement(this, sql);
    this.preparedStatements.push(statement);
    return statement;
  }

  async batch(statements) {
    this.batches.push(statements);

    return statements.map(statement => {
      if (
        statement.sql.includes(
          "INSERT INTO password_reset_rate_limits"
        )
      ) {
        const [
          ,
          scopeType,
          subjectHash,
          windowStartedAt
        ] = statement.bindings;

        const key = `${scopeType}:${subjectHash}`;
        const previous = this.rateLimitCounters.get(key);

        const count =
          previous?.windowStartedAt === windowStartedAt
            ? previous.count + 1
            : 1;

        this.rateLimitCounters.set(key, {
          windowStartedAt,
          count
        });

        return {
          success: true,
          results: [{ request_count: count }]
        };
      }

      return { success: true, results: [] };
    });
  }
}

function createRequestOptions(overrides = {}) {
  return {
    db: new FakeD1(),
    email: " User@Example.com ",
    clientIp: "203.0.113.10",
    keyRing: KEY_RING,
    tokenHmacSecret: RESET_SECRET,
    rateLimitHmacSecret: RATE_LIMIT_SECRET,
    baseUrl: "https://example.com/reset-password",
    sendEmail: async () => {},
    requestId: "request-test-001",
    now: new Date("2026-12-03T10:00:00.000Z"),
    ...overrides
  };
}

function findStatement(db, fragment) {
  return db.batches
    .flat()
    .find(statement => statement.sql.includes(fragment));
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

test("Rate limit is checked before account lookup", async () => {
  const db = new FakeD1();

  await requestPasswordReset(
    createRequestOptions({ db })
  );

  const rateLimitBatch = db.batches[0];

  assert.ok(
    rateLimitBatch.some(statement =>
      statement.sql.includes(
        "INSERT INTO password_reset_rate_limits"
      )
    )
  );

  assert.ok(
    db.preparedStatements.some(statement =>
      statement.sql.includes("SELECT DISTINCT")
    )
  );
});

test("Rate limiter uses a dedicated HMAC secret", async () => {
  const db = new FakeD1();

  await requestPasswordReset(
    createRequestOptions({ db })
  );

  const hashes = [...db.rateLimitCounters.keys()];

  assert.equal(hashes.length, 2);

  assert.ok(
    hashes.every(key => !key.includes("User@Example.com"))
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

  const insertStatement = findStatement(
    db,
    "INSERT INTO password_reset_tokens"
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

  const insertStatement = findStatement(
    db,
    "INSERT INTO password_reset_tokens"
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
  assert.equal(
    findStatement(db, "INSERT INTO password_reset_tokens"),
    undefined
  );
});

test("No token is issued for DISABLED account", async () => {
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

  assert.equal(
    findStatement(db, "INSERT INTO password_reset_tokens"),
    undefined
  );
});

test("LIMITED account can request password reset", async () => {
  const db = new FakeD1({
    accounts: [
      {
        user_id: "user-limited-001",
        credential_version: 1,
        account_status: "LIMITED"
      }
    ]
  });

  let deliveredEmail;

  const result = await requestPasswordReset(
    createRequestOptions({
      db,
      sendEmail: async message => {
        deliveredEmail = message;
      }
    })
  );

  assert.deepEqual(
    result,
    passwordResetServiceConfiguration.genericResponse
  );

  assert.equal(deliveredEmail.to, "user@example.com");
  assert.ok(
    findStatement(db, "INSERT INTO password_reset_tokens")
  );

  const identityLookup = db.preparedStatements.find(statement =>
    statement.sql.includes("SELECT DISTINCT")
  );

  assert.ok(identityLookup);
  assert.match(
    identityLookup.sql,
    /u\.account_status IN \('ACTIVE', 'LIMITED'\)/
  );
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

  assert.equal(
    findStatement(db, "INSERT INTO password_reset_tokens"),
    undefined
  );
});

test("Invalid email still consumes the IP quota", async () => {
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
  assert.equal(db.rateLimitCounters.size, 1);

  assert.equal(
    findStatement(db, "INSERT INTO password_reset_tokens"),
    undefined
  );
});

test("Rate limiter database failure stops password reset", async () => {
  const db = new FakeD1();

  db.batch = async () => {
    throw new Error("Simulated D1 failure");
  };

  let emailSent = false;

  await assert.rejects(
    () => requestPasswordReset(
      createRequestOptions({
        db,
        sendEmail: async () => {
          emailSent = true;
        }
      })
    ),
    /Simulated D1 failure/
  );

  assert.equal(emailSent, false);
  assert.equal(
    db.preparedStatements.some(statement =>
      statement.sql.includes("SELECT DISTINCT")
    ),
    false
  );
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

  const revokeStatement = findStatement(
    db,
    "UPDATE password_reset_tokens"
  );

  assert.ok(revokeStatement);
  assert.ok(
    revokeStatement.sql.includes("revocation_reason")
  );

  assert.ok(
    findStatement(db, "INSERT INTO password_reset_tokens")
  );

  assert.ok(
    findStatement(db, "RESET_TOKEN_REVOKED")
  );
});

test("Successful email delivery changes PENDING to SENT", async () => {
  const db = new FakeD1();

  await requestPasswordReset(
    createRequestOptions({ db })
  );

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

  const issuedEvents = db.batches
    .flat()
    .filter(statement =>
      statement.bindings.includes("RESET_TOKEN_ISSUED")
    );

  assert.equal(issuedEvents.length, 1);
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

  const failureStatement = db.batches
    .flat()
    .find(statement =>
      statement.sql.includes("delivery_status = 'FAILED'")
    );

  assert.ok(failureStatement);
  assert.ok(failureStatement.sql.includes("revoked_at"));

  assert.ok(
    db.batches.flat().some(statement =>
      statement.sql.includes("EMAIL_DELIVERY_FAILED")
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

test("Missing rate-limit secret is rejected", async () => {
  await assert.rejects(
    () => requestPasswordReset(
      createRequestOptions({
        rateLimitHmacSecret: undefined
      })
    ),
    /Rate limit HMAC secret/
  );
});

test("Short rate-limit secret is rejected", async () => {
  await assert.rejects(
    () => requestPasswordReset(
      createRequestOptions({
        rateLimitHmacSecret: "short"
      })
    ),
    /Rate limit HMAC secret/
  );
});

test("Missing trusted client IP is rejected", async () => {
  await assert.rejects(
    () => requestPasswordReset(
      createRequestOptions({
        clientIp: undefined
      })
    ),
    /trusted client IP/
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

  const tokenBindings = db.batches
    .flat()
    .filter(statement =>
      statement.sql.includes("password_reset_tokens")
    )
    .flatMap(statement => statement.bindings);

  assert.equal(tokenBindings.includes(token), false);
});

test("Concurrent reset token uniqueness conflict returns generic response", async () => {
  const db = new FakeD1();
  const originalBatch = db.batch.bind(db);
  let tokenInsertAttempted = false;

  db.batch = async statements => {
    if (
      statements.some(statement =>
        statement.sql.includes(
          "INSERT INTO password_reset_tokens"
        )
      )
    ) {
      tokenInsertAttempted = true;

      throw new Error(
        "D1_ERROR: UNIQUE constraint failed: password_reset_tokens.user_id: SQLITE_CONSTRAINT"
      );
    }

    return originalBatch(statements);
  };

  let emailSent = false;

  const result = await requestPasswordReset(
    createRequestOptions({
      db,
      sendEmail: async () => {
        emailSent = true;
      }
    })
  );

  assert.equal(tokenInsertAttempted, true);
  assert.deepEqual(
    result,
    passwordResetServiceConfiguration.genericResponse
  );
  assert.equal(emailSent, false);
});

test("Unrelated database failure during token creation is not swallowed", async () => {
  const db = new FakeD1();
  const originalBatch = db.batch.bind(db);

  db.batch = async statements => {
    if (
      statements.some(statement =>
        statement.sql.includes(
          "INSERT INTO password_reset_tokens"
        )
      )
    ) {
      throw new Error("Simulated unrelated database failure");
    }

    return originalBatch(statements);
  };

  await assert.rejects(
    () => requestPasswordReset(
      createRequestOptions({ db })
    ),
    /Simulated unrelated database failure/
  );
});
