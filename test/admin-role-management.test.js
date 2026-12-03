import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeCountryCode,
  normalizeRevocationReason
} from "../src/security/admin-role-management.js";

test("Country code is normalized to uppercase", () => {
  assert.equal(normalizeCountryCode("my"), "MY");
  assert.equal(normalizeCountryCode("SG"), "SG");
});

test("Invalid country codes are rejected", () => {
  for (const value of [
    "",
    "M",
    "MYS",
    "123",
    "M1",
    "MY-SG",
    null,
    undefined
  ]) {
    assert.throws(
      () => normalizeCountryCode(value),
      error => error.code === "COUNTRY_CODE_REQUIRED" ||
        error.code === "INVALID_COUNTRY_CODE"
    );
  }
});

test("Revocation reason is mandatory", () => {
  for (const value of ["", "   ", null, undefined]) {
    assert.throws(
      () => normalizeRevocationReason(value),
      error => error.code === "REVOCATION_REASON_REQUIRED"
    );
  }
});

test("Revocation reason is trimmed", () => {
  assert.equal(
    normalizeRevocationReason("  Pelantikan tamat  "),
    "Pelantikan tamat"
  );
});

test("Revocation reason cannot exceed 1000 characters", () => {
  assert.throws(
    () => normalizeRevocationReason("x".repeat(1001)),
    error => error.code === "REVOCATION_REASON_TOO_LONG"
  );
});
