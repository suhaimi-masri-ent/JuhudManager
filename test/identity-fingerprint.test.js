import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeLoginEmail,
  createLoginEmailFingerprint,
  createLoginEmailFingerprints,
  identityFingerprintConfiguration
} from "../src/security/identity-fingerprint.js";

const TEST_SECRET_V1 =
  "test-only-identity-secret-version-one-32-bytes";

const TEST_SECRET_V2 =
  "test-only-identity-secret-version-two-32-bytes";

test("Email normalization trims spaces and converts to lowercase", () => {
  assert.equal(
    normalizeLoginEmail("  User@Example.COM  "),
    "user@example.com"
  );
});

test("Email normalization rejects invalid values", () => {
  const invalidValues = [
    "",
    "   ",
    null,
    undefined,
    123,
    "missing-at-symbol",
    "@example.com",
    "user@",
    "user@@example.com",
    "user name@example.com"
  ];

  for (const value of invalidValues) {
    assert.throws(
      () => normalizeLoginEmail(value),
      /Email|email/
    );
  }
});

test("Email normalization rejects excessively long addresses", () => {
  const email = `${"a".repeat(250)}@example.com`;

  assert.throws(
    () => normalizeLoginEmail(email),
    /Invalid email/
  );
});

test("Fingerprint has the correct SHA-256 hexadecimal format", async () => {
  const result = await createLoginEmailFingerprint(
    "user@example.com",
    {
      secret: TEST_SECRET_V1,
      keyVersion: "V1"
    }
  );

  assert.equal(result.fingerprint.length, 64);
  assert.match(result.fingerprint, /^[a-f0-9]{64}$/);
});

test("Fingerprint is deterministic for the same identity and key", async () => {
  const options = {
    secret: TEST_SECRET_V1,
    keyVersion: "V1"
  };

  const first = await createLoginEmailFingerprint(
    "user@example.com",
    options
  );

  const second = await createLoginEmailFingerprint(
    "USER@example.com",
    options
  );

  assert.equal(first.fingerprint, second.fingerprint);
});

test("Different email identities produce different fingerprints", async () => {
  const options = {
    secret: TEST_SECRET_V1,
    keyVersion: "V1"
  };

  const first = await createLoginEmailFingerprint(
    "first@example.com",
    options
  );

  const second = await createLoginEmailFingerprint(
    "second@example.com",
    options
  );

  assert.notEqual(first.fingerprint, second.fingerprint);
});

test("Different HMAC secrets produce different fingerprints", async () => {
  const first = await createLoginEmailFingerprint(
    "user@example.com",
    {
      secret: TEST_SECRET_V1,
      keyVersion: "V1"
    }
  );

  const second = await createLoginEmailFingerprint(
    "user@example.com",
    {
      secret: TEST_SECRET_V2,
      keyVersion: "V2"
    }
  );

  assert.notEqual(first.fingerprint, second.fingerprint);
});

test("Different key versions are recorded in the result", async () => {
  const result = await createLoginEmailFingerprint(
    "user@example.com",
    {
      secret: TEST_SECRET_V1,
      keyVersion: "EMAIL_KEY_2026_01"
    }
  );

  assert.equal(result.keyVersion, "EMAIL_KEY_2026_01");
  assert.equal(result.identityType, "LOGIN_EMAIL");
  assert.equal(result.issuerScope, "GLOBAL");
  assert.equal(result.normalizationVersion, "EMAIL_V1");
});

test("Different issuer scopes produce different fingerprints", async () => {
  const globalFingerprint = await createLoginEmailFingerprint(
    "user@example.com",
    {
      secret: TEST_SECRET_V1,
      keyVersion: "V1",
      issuerScope: "GLOBAL"
    }
  );

  const otherFingerprint = await createLoginEmailFingerprint(
    "user@example.com",
    {
      secret: TEST_SECRET_V1,
      keyVersion: "V1",
      issuerScope: "OTHER_SCOPE"
    }
  );

  assert.notEqual(
    globalFingerprint.fingerprint,
    otherFingerprint.fingerprint
  );
});

test("Short or missing HMAC secrets are rejected", async () => {
  await assert.rejects(
    () => createLoginEmailFingerprint("user@example.com", {
      secret: "short",
      keyVersion: "V1"
    }),
    /at least 32 bytes/
  );

  await assert.rejects(
    () => createLoginEmailFingerprint("user@example.com", {
      secret: "",
      keyVersion: "V1"
    }),
    /at least 32 bytes/
  );
});

test("Missing or invalid key versions are rejected", async () => {
  await assert.rejects(
    () => createLoginEmailFingerprint("user@example.com", {
      secret: TEST_SECRET_V1,
      keyVersion: ""
    }),
    /key version/
  );

  await assert.rejects(
    () => createLoginEmailFingerprint("user@example.com", {
      secret: TEST_SECRET_V1,
      keyVersion: "INVALID VERSION"
    }),
    /key version/
  );
});

test("Multiple active keys produce one fingerprint per key version", async () => {
  const results = await createLoginEmailFingerprints(
    "user@example.com",
    {
      V1: TEST_SECRET_V1,
      V2: TEST_SECRET_V2
    }
  );

  assert.equal(results.length, 2);
  assert.deepEqual(
    results.map(item => item.keyVersion),
    ["V1", "V2"]
  );

  assert.notEqual(
    results[0].fingerprint,
    results[1].fingerprint
  );
});

test("Empty or invalid key rings are rejected", async () => {
  await assert.rejects(
    () => createLoginEmailFingerprints(
      "user@example.com",
      {}
    ),
    /empty/
  );

  await assert.rejects(
    () => createLoginEmailFingerprints(
      "user@example.com",
      null
    ),
    /key ring/
  );
});

test("Fingerprint configuration is explicit", () => {
  assert.equal(
    identityFingerprintConfiguration.identityType,
    "LOGIN_EMAIL"
  );

  assert.equal(
    identityFingerprintConfiguration.normalizationVersion,
    "EMAIL_V1"
  );

  assert.equal(
    identityFingerprintConfiguration.algorithm,
    "HMAC-SHA-256"
  );
});
