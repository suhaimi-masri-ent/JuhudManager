
import test from "node:test";
import assert from "node:assert/strict";

import {
  createOtpDigest,
  constantTimeEqual,
  registrationEmailOtpConfiguration
} from "../src/security/registration-email-otp.js";

const secret =
  "registration-email-otp-test-secret-12345678901234567890";

test("OTP digest is deterministic for the same OTP and secret", async () => {
  const first = await createOtpDigest("123456", secret);
  const second = await createOtpDigest("123456", secret);

  assert.equal(first, second);
  assert.equal(first.length, 64);
});

test("OTP digest changes when the OTP changes", async () => {
  const first = await createOtpDigest("123456", secret);
  const second = await createOtpDigest("123457", secret);

  assert.notEqual(first, second);
});

test("OTP digest changes when the HMAC secret changes", async () => {
  const first = await createOtpDigest("123456", secret);
  const second = await createOtpDigest(
    "123456",
    "different-registration-email-otp-secret-123456789"
  );

  assert.notEqual(first, second);
});

test("Constant-time comparison accepts equal strings", () => {
  assert.equal(constantTimeEqual("abcdef", "abcdef"), true);
});

test("Constant-time comparison rejects different strings", () => {
  assert.equal(constantTimeEqual("abcdef", "abcdeg"), false);
  assert.equal(constantTimeEqual("abcdef", "abcdefg"), false);
});

test("OTP policy has the approved security limits", () => {
  assert.equal(registrationEmailOtpConfiguration.otpLength, 6);
  assert.equal(registrationEmailOtpConfiguration.ttlMinutes, 5);
  assert.equal(registrationEmailOtpConfiguration.resendDelaySeconds, 60);
  assert.equal(registrationEmailOtpConfiguration.maxAttempts, 5);

  assert.equal(
    registrationEmailOtpConfiguration.requestRateLimit.email,
    3
  );

  assert.equal(
    registrationEmailOtpConfiguration.requestRateLimit.ip,
    10
  );
});
