import test from "node:test";
import assert from "node:assert/strict";

import {
  createRegistrationProfile,
  beginMethodA,
  beginMethodB,
  confirmMethodAEmail,
  confirmMethodBIdentity,
  expireRegistration,
  isActiveRegistrationStatus
} from "../src/registration/registration-lifecycle.js";

test("Method A profile requires no issuing country", () => {
  const profile = createRegistrationProfile({
    registrationMethod: "METHOD_A"
  });

  assert.equal(profile.registrationMethod, "METHOD_A");
  assert.equal(profile.issuingCountryCode, null);
  assert.equal(profile.workflowStage, "DRAFT");
});

test("Method B profile requires a valid issuing country", () => {
  const profile = createRegistrationProfile({
    registrationMethod: "METHOD_B",
    issuingCountryCode: "my"
  });

  assert.equal(profile.registrationMethod, "METHOD_B");
  assert.equal(profile.issuingCountryCode, "MY");
});

test("Method B rejects a missing issuing country", () => {
  assert.throws(
    () => createRegistrationProfile({
      registrationMethod: "METHOD_B"
    }),
    error => error.code === "ISSUING_COUNTRY_REQUIRED"
  );
});

test("Method A rejects an issuing country", () => {
  assert.throws(
    () => createRegistrationProfile({
      registrationMethod: "METHOD_A",
      issuingCountryCode: "MY"
    }),
    error => error.code === "UNEXPECTED_ISSUING_COUNTRY"
  );
});

test("Method A begins with email verification pending", () => {
  const profile = createRegistrationProfile({
    registrationMethod: "METHOD_A"
  });

  const result = beginMethodA(profile);

  assert.equal(
    result.workflowStage,
    "AWAITING_EMAIL_VERIFICATION"
  );
  assert.equal(
    result.registrationStatus,
    "EMAIL_VERIFICATION_PENDING"
  );
});

test("Method A moves to review only after email verification", () => {
  const profile = createRegistrationProfile({
    registrationMethod: "METHOD_A"
  });

  const pending = beginMethodA(profile);
  const result = confirmMethodAEmail({
    ...profile,
    ...pending
  });

  assert.equal(result.workflowStage, "PENDING_REVIEW");
  assert.equal(result.registrationStatus, "SUBMITTED");
});

test("Method B begins awaiting Admin identity verification", () => {
  const profile = createRegistrationProfile({
    registrationMethod: "METHOD_B",
    issuingCountryCode: "MY"
  });

  const result = beginMethodB(profile);

  assert.equal(
    result.workflowStage,
    "AWAITING_ADMIN_VERIFICATION"
  );
  assert.equal(result.registrationStatus, "SUBMITTED");
});

test("Method B identity verification requires an actor", () => {
  const profile = createRegistrationProfile({
    registrationMethod: "METHOD_B",
    issuingCountryCode: "MY"
  });

  const pending = beginMethodB(profile);

  assert.throws(
    () => confirmMethodBIdentity({
      ...profile,
      ...pending
    }, ""),
    error => error.code === "VERIFIER_REQUIRED"
  );
});

test("Method B identity verification does not approve registration", () => {
  const profile = createRegistrationProfile({
    registrationMethod: "METHOD_B",
    issuingCountryCode: "MY"
  });

  const pending = beginMethodB(profile);
  const result = confirmMethodBIdentity({
    ...profile,
    ...pending
  }, "admin-1");

  assert.equal(result.workflowStage, "PENDING_REVIEW");
  assert.equal(result.registrationStatus, "UNDER_REVIEW");
  assert.equal(result.verifiedBy, "admin-1");
  assert.notEqual(result.workflowStage, "APPROVED");
});

test("A registration cannot skip email verification", () => {
  const profile = createRegistrationProfile({
    registrationMethod: "METHOD_A"
  });

  assert.throws(
    () => confirmMethodAEmail(profile),
    error => error.code === "INVALID_REGISTRATION_TRANSITION"
  );
});

test("An active registration can be marked expired", () => {
  const profile = createRegistrationProfile({
    registrationMethod: "METHOD_A"
  });

  const result = expireRegistration(
    {
      ...profile,
      workflowStage: "PENDING_REVIEW"
    },
    "SUBMITTED"
  );

  assert.equal(result.workflowStage, "EXPIRED");
  assert.equal(result.registrationStatus, "CLOSED");
  assert.equal(result.closedReason, "EXPIRED");
});

test("Completed registration cannot expire", () => {
  const profile = createRegistrationProfile({
    registrationMethod: "METHOD_A"
  });

  assert.throws(
    () => expireRegistration(
      {
        ...profile,
        workflowStage: "COMPLETED"
      },
      "COMPLETED"
    ),
    error => error.code === "REGISTRATION_NOT_ACTIVE"
  );
});

test("Active status helper recognises only active lifecycle statuses", () => {
  assert.equal(isActiveRegistrationStatus("DRAFT"), true);
  assert.equal(isActiveRegistrationStatus("APPROVED"), true);
  assert.equal(isActiveRegistrationStatus("REJECTED"), false);
  assert.equal(isActiveRegistrationStatus("CLOSED"), false);
});
