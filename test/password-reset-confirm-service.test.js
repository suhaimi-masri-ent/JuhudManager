
import test from "node:test";
import assert from "node:assert/strict";

import {
  confirmPasswordReset
} from "../src/security/password-reset-confirm-service.js";

import {
  digestResetToken
} from "../src/security/reset-token.js";

const TOKEN = "A".repeat(43);

const SECRET =
  "test-only-password-reset-secret-at-least-32-bytes";

const PASSWORD = "NewSecurePassword2026!";

const RESET_RECORD = {
  reset_token_id: "reset-test-001",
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

  async first() {
    this.db.firstCalls += 1;

    const index = this.db.firstCalls - 1;

    if (index < this.db.firstResults.length) {
      return this.db.firstResults[index];
    }

    return this.db.defaultFirstResult;
  }
}

class FakeD1 {
  constructor({
    firstResults = [RESET_RECORD],
    defaultFirstResult = null,
    batchError = null
  } = {}) {
    this.firstResults = firstResults;
    this.defaultFirstResult = defaultFirstResult;
    this.batchError = batchError;
    this.firstCalls = 0;
    this.preparedStatements = [];
    this.batches = [];
  }

  prepare(sql) {
    const statement = new FakeStatement(this, sql);
    this.preparedStatements.push(statement);
    return statement;
  }

  async batch(statements) {
    this.batches.push(statements);

    if (this.batchError) {
      throw this.batchError;
    }

    return statements.map(() => ({
      success: true,
      meta: { changes: 1 }
    }));
  }
}

function createOptions(overrides = {}) {
  return {
    db: new FakeD1(),
    token: TOKEN,
    newPassword: PASSWORD,
    tokenHmacSecret: SECRET,
    requestId: "request-test-001",
    ...overrides
  };
}

test("Rejects malformed token without database access", async () => {
  const db = new FakeD1();

  const result = await confirmPasswordReset(
    createOptions({
      db,
      token: "invalid-token"
    })
  );

  assert.deepEqual(result, { success: false });
  assert.equal(db.preparedStatements.length, 0);
  assert.equal(db.batches.length, 0);
});

test("Rejects token that is not eligible", async () => {
  const db = new FakeD1({
    firstResults: [null]
  });

  const result = await confirmPasswordReset(
    createOptions({ db })
  );

  assert.deepEqual(result, { success: false });
  assert.equal(db.batches.length, 0);
});

test("Rejects a password shorter than the established policy", async () => {
  const db = new FakeD1();

  await assert.rejects(
    () => confirmPasswordReset(
      createOptions({
        db,
        newPassword: "short"
      })
    ),
    /at least 12 characters/
  );

  assert.equal(db.batches.length, 0);
});

test("Successful confirmation builds one atomic batch", async () => {
  const db = new FakeD1();

  const result = await confirmPasswordReset(
    createOptions({ db })
  );

  assert.deepEqual(result, { success: true });
  assert.equal(db.batches.length, 1);
  assert.equal(db.batches[0].length, 7);
});

test("Token consumption guard aborts when no token row is changed", async () => {
  const db = new FakeD1();

  await confirmPasswordReset(
    createOptions({ db })
  );

  const guard = db.batches[0][1];

  assert.match(guard.sql, /changes\(\)\s*=\s*1/);
  assert.match(guard.sql, /ELSE 'INVALID'/);
  assert.match(guard.sql, /INSERT INTO password_recovery_events/);
});

test("Credential update guard aborts when no credential row is changed", async () => {
  const db = new FakeD1();

  await confirmPasswordReset(
    createOptions({ db })
  );

  const guard = db.batches[0][3];

  assert.match(guard.sql, /changes\(\)\s*=\s*1/);
  assert.match(guard.sql, /ELSE 'INVALID'/);
  assert.match(guard.sql, /INSERT INTO user_auth_events/);
});

test("Completion guard rejects missing token or credential update", async () => {
  const db = new FakeD1();

  await confirmPasswordReset(
    createOptions({ db })
  );

  const completion = db.batches[0][6];

  assert.match(completion.sql, /PASSWORD_RESET_COMPLETED/);
  assert.match(completion.sql, /ELSE 'INVALID'/);
  assert.match(completion.sql, /credential_version = \?/);
});

test("Session revocation is limited to active sessions", async () => {
  const db = new FakeD1();

  await confirmPasswordReset(
    createOptions({ db })
  );

  const revoke = db.batches[0][4];

  assert.match(revoke.sql, /revoked_at IS NULL/);
  assert.match(revoke.sql, /PASSWORD_RESET/);
});

test("Raw token and password are not stored in SQL bindings", async () => {
  const db = new FakeD1();

  await confirmPasswordReset(
    createOptions({ db })
  );

  const allBindings = db.batches[0]
    .flatMap(statement => statement.bindings);

  assert.equal(allBindings.includes(TOKEN), false);
  assert.equal(allBindings.includes(PASSWORD), false);

  const expectedDigest = await digestResetToken(
    TOKEN,
    SECRET
  );

  assert.ok(allBindings.includes(expectedDigest));
});

test("Concurrent token replay returns an ordinary failure", async () => {
  const db = new FakeD1({
    firstResults: [
      RESET_RECORD,
      null
    ],
    batchError: new Error("Simulated transaction rollback")
  });

  const result = await confirmPasswordReset(
    createOptions({ db })
  );

  assert.deepEqual(result, { success: false });
  assert.equal(db.batches.length, 1);
  assert.equal(db.firstCalls, 2);
});

test("Unexpected database failure is preserved when token remains eligible", async () => {
  const databaseError = new Error(
    "Simulated unexpected database failure"
  );

  const db = new FakeD1({
    firstResults: [
      RESET_RECORD,
      RESET_RECORD
    ],
    batchError: databaseError
  });

  await assert.rejects(
    () => confirmPasswordReset(
      createOptions({ db })
    ),
    error => error === databaseError
  );

  assert.equal(db.firstCalls, 2);
});

test("Token lookup checks delivery, expiry and account eligibility", async () => {
  const db = new FakeD1();

  await confirmPasswordReset(
    createOptions({ db })
  );

  const lookup = db.preparedStatements.find(
    statement => statement.sql.includes(
      "FROM password_reset_tokens t"
    )
  );

  assert.ok(lookup);
  assert.match(lookup.sql, /delivery_status = 'SENT'/);
  assert.match(lookup.sql, /consumed_at IS NULL/);
  assert.match(lookup.sql, /revoked_at IS NULL/);
  assert.match(lookup.sql, /expires_at > \?/);
  assert.match(lookup.sql, /account_status IN \('ACTIVE', 'LIMITED'\)/);
  assert.match(lookup.sql, /credential_version = t\.credential_version/);
});
