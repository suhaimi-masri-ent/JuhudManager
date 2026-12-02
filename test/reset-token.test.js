
import test from "node:test";
import assert from "node:assert/strict";

import {
  generateResetToken,
  digestResetToken,
  isValidResetTokenFormat
} from "../src/security/reset-token.js";

const TEST_SECRET =
  "test-only-reset-secret-with-at-least-32-bytes";

test("Generated reset token has the correct format", () => {
  const token = generateResetToken();

  assert.equal(token.length, 43);
  assert.equal(isValidResetTokenFormat(token), true);
});

test("Generated reset tokens are unique", () => {
  const first = generateResetToken();
  const second = generateResetToken();

  assert.notEqual(first, second);
});

test("Token format rejects malformed values", () => {
  assert.equal(isValidResetTokenFormat(""), false);
  assert.equal(isValidResetTokenFormat("invalid-token"), false);
  assert.equal(isValidResetTokenFormat(null), false);
  assert.equal(isValidResetTokenFormat(123), false);
});

test("HMAC digest is 64 hexadecimal characters", async () => {
  const token = generateResetToken();

  const digest = await digestResetToken(
    token,
    TEST_SECRET
  );

  assert.equal(digest.length, 64);
  assert.match(digest, /^[a-f0-9]{64}$/);
});

test("Same token and secret produce the same digest", async () => {
  const token = generateResetToken();

  const first = await digestResetToken(
    token,
    TEST_SECRET
  );

  const second = await digestResetToken(
    token,
    TEST_SECRET
  );

  assert.equal(first, second);
});

test("Different secrets produce different digests", async () => {
  const token = generateResetToken();

  const first = await digestResetToken(
    token,
    TEST_SECRET
  );

  const second = await digestResetToken(
    token,
    "another-test-secret-with-at-least-32-bytes"
  );

  assert.notEqual(first, second);
});

test("Different tokens produce different digests", async () => {
  const firstToken = generateResetToken();
  const secondToken = generateResetToken();

  const firstDigest = await digestResetToken(
    firstToken,
    TEST_SECRET
  );

  const secondDigest = await digestResetToken(
    secondToken,
    TEST_SECRET
  );

  assert.notEqual(firstDigest, secondDigest);
});

test("Malformed token is rejected before hashing", async () => {
  await assert.rejects(
    () => digestResetToken("invalid", TEST_SECRET),
    /Invalid reset token format/
  );
});

test("Short HMAC secret is rejected", async () => {
  const token = generateResetToken();

  await assert.rejects(
    () => digestResetToken(token, "short"),
    /at least 32 bytes/
  );
});

test("Missing HMAC secret is rejected", async () => {
  const token = generateResetToken();

  await assert.rejects(
    () => digestResetToken(token, ""),
    /at least 32 bytes/
  );
});
