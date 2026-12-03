import { AppError, assert } from "../core/errors.js";

export const REGISTRATION_METHODS = Object.freeze([
  "METHOD_A",
  "METHOD_B"
]);

export const REGISTRATION_STAGES = Object.freeze({
  DRAFT: "DRAFT",
  AWAITING_EMAIL_VERIFICATION: "AWAITING_EMAIL_VERIFICATION",
  AWAITING_ADMIN_VERIFICATION: "AWAITING_ADMIN_VERIFICATION",
  PENDING_REVIEW: "PENDING_REVIEW",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
  EXPIRED: "EXPIRED",
  COMPLETED: "COMPLETED"
});

const ACTIVE_CASE_STATUSES = new Set([
  "DRAFT",
  "SUBMITTED",
  "EMAIL_VERIFICATION_PENDING",
  "UNDER_REVIEW",
  "PENDING_INFORMATION",
  "APPROVED"
]);

function requireText(value, code, message) {
  assert(
    typeof value === "string" && value.trim().length > 0,
    code,
    message,
    400
  );

  return value.trim();
}

export function createRegistrationProfile(input) {
  assert(
    input !== null &&
      typeof input === "object" &&
      !Array.isArray(input),
    "INVALID_REGISTRATION_PROFILE",
    "Registration profile must be an object."
  );

  const method = requireText(
    input.registrationMethod,
    "INVALID_REGISTRATION_METHOD",
    "Registration method is required."
  ).toUpperCase();

  assert(
    REGISTRATION_METHODS.includes(method),
    "INVALID_REGISTRATION_METHOD",
    "Registration method is not supported."
  );

  let countryCode = null;

  if (method === "METHOD_B") {
    countryCode = requireText(
      input.issuingCountryCode,
      "ISSUING_COUNTRY_REQUIRED",
      "Issuing country is required for Method B."
    ).toUpperCase();

    assert(
      /^[A-Z]{2}$/.test(countryCode),
      "INVALID_ISSUING_COUNTRY",
      "Issuing country must be a two-letter country code."
    );
  }

  if (method === "METHOD_A") {
    assert(
      input.issuingCountryCode === undefined ||
        input.issuingCountryCode === null ||
        input.issuingCountryCode === "",
      "UNEXPECTED_ISSUING_COUNTRY",
      "Method A does not use an issuing country."
    );
  }

  let expiresAt = null;

  if (input.expiresAt !== undefined && input.expiresAt !== null) {
    expiresAt = requireText(
      input.expiresAt,
      "INVALID_EXPIRY",
      "Expiry must be a valid ISO date-time."
    );

    assert(
      !Number.isNaN(Date.parse(expiresAt)),
      "INVALID_EXPIRY",
      "Expiry must be a valid ISO date-time."
    );
  }

  return Object.freeze({
    registrationMethod: method,
    issuingCountryCode: countryCode,
    workflowStage: REGISTRATION_STAGES.DRAFT,
    expiresAt
  });
}

function transition(
  currentStage,
  expectedStage,
  nextStage,
  registrationStatus,
  extra = {}
) {
  assert(
    currentStage === expectedStage,
    "INVALID_REGISTRATION_TRANSITION",
    `Cannot move registration from ${currentStage} to ${nextStage}.`,
    409
  );

  return Object.freeze({
    workflowStage: nextStage,
    registrationStatus,
    ...extra
  });
}

export function beginMethodA(profile) {
  assert(
    profile?.registrationMethod === "METHOD_A",
    "REGISTRATION_METHOD_MISMATCH",
    "This operation is only available for Method A.",
    409
  );

  return transition(
    profile.workflowStage,
    REGISTRATION_STAGES.DRAFT,
    REGISTRATION_STAGES.AWAITING_EMAIL_VERIFICATION,
    "EMAIL_VERIFICATION_PENDING"
  );
}

export function beginMethodB(profile) {
  assert(
    profile?.registrationMethod === "METHOD_B",
    "REGISTRATION_METHOD_MISMATCH",
    "This operation is only available for Method B.",
    409
  );

  return transition(
    profile.workflowStage,
    REGISTRATION_STAGES.DRAFT,
    REGISTRATION_STAGES.AWAITING_ADMIN_VERIFICATION,
    "SUBMITTED"
  );
}

export function confirmMethodAEmail(profile) {
  assert(
    profile?.registrationMethod === "METHOD_A",
    "REGISTRATION_METHOD_MISMATCH",
    "Email verification is only available for Method A.",
    409
  );

  return transition(
    profile.workflowStage,
    REGISTRATION_STAGES.AWAITING_EMAIL_VERIFICATION,
    REGISTRATION_STAGES.PENDING_REVIEW,
    "SUBMITTED"
  );
}

export function confirmMethodBIdentity(profile, actorId) {
  assert(
    profile?.registrationMethod === "METHOD_B",
    "REGISTRATION_METHOD_MISMATCH",
    "Identity verification is only available for Method B.",
    409
  );

  requireText(
    actorId,
    "VERIFIER_REQUIRED",
    "A verified Admin or appointed officer is required."
  );

  return transition(
    profile.workflowStage,
    REGISTRATION_STAGES.AWAITING_ADMIN_VERIFICATION,
    REGISTRATION_STAGES.PENDING_REVIEW,
    "UNDER_REVIEW",
    { verifiedBy: actorId.trim() }
  );
}

export function expireRegistration(profile, currentStatus) {
  assert(
    profile &&
      ACTIVE_CASE_STATUSES.has(currentStatus),
    "REGISTRATION_NOT_ACTIVE",
    "Only an active registration can expire.",
    409
  );

  assert(
    ![
      REGISTRATION_STAGES.APPROVED,
      REGISTRATION_STAGES.REJECTED,
      REGISTRATION_STAGES.CANCELLED,
      REGISTRATION_STAGES.EXPIRED,
      REGISTRATION_STAGES.COMPLETED
    ].includes(profile.workflowStage),
    "REGISTRATION_NOT_EXPIRABLE",
    "This registration is already in a terminal stage.",
    409
  );

  return Object.freeze({
    workflowStage: REGISTRATION_STAGES.EXPIRED,
    registrationStatus: "CLOSED",
    closedReason: "EXPIRED"
  });
}

export function isActiveRegistrationStatus(status) {
  return ACTIVE_CASE_STATUSES.has(status);
}
