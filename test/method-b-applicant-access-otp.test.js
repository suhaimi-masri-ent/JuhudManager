
import test from "node:test";
import assert from "node:assert/strict";

import {
  requestRegistrationEmailOtp,
  confirmRegistrationEmailOtp
} from "../src/security/registration-email-otp.js";

const AAT_SECRET =
  "method-b-applicant-access-secret-for-otp-tests";

const INVALID_AAT =
  "aat_" + "a".repeat(64);

function createMethodBDatabase() {
  const registration = {
    case_id: "method-b-otp-test-case",
    individual_id: "method-b-otp-test-individual",
    registration_status: "APPROVED",
    registration_method: "METHOD_B",
    workflow_stage: "APPROVED",
    expires_at: null
  };

  return {
    prepare(sql) {
      return {
        values: [],

        bind(...values) {
          this.values = values;
          return this;
        },

        async first() {
          if (sql.includes("FROM registration_cases")) {
            return registration;
          }

          if (
            sql.includes(
              "FROM method_b_applicant_access_tokens"
            )
          ) {
            return null;
          }

          throw new Error(
            "Unexpected database query in AAT test."
          );
        }
      };
    },

    async batch() {
      return [];
    }
  };
}

async function requestOtp(applicantAccessToken) {
  return requestRegistrationEmailOtp({
    db: createMethodBDatabase(),
    caseId: "method-b-otp-test-case",
    email: "applicant@example.test",
    clientIp: "203.0.113.10",
    keyRing: {},
    otpHmacSecret: AAT_SECRET,
    rateLimitHmacSecret: AAT_SECRET,
    applicantAccessToken,
    applicantAccessTokenHmacSecret: AAT_SECRET,
    sendEmail: async () => ({ success: true }),
    requestId: "method-b-otp-request-test"
  });
}

async function confirmOtp(applicantAccessToken) {
  return confirmRegistrationEmailOtp({
    db: createMethodBDatabase(),
    caseId: "method-b-otp-test-case",
    otp: "482731",
    clientIp: "203.0.113.10",
    otpHmacSecret: AAT_SECRET,
    rateLimitHmacSecret: AAT_SECRET,
    applicantAccessToken,
    applicantAccessTokenHmacSecret: AAT_SECRET,
    requestId: "method-b-otp-confirm-test"
  });
}

test(
  "Method B OTP request rejects missing applicant access token",
  async () => {
    await assert.rejects(
      () => requestOtp(null),
      error =>
        error.code === "APPLICANT_ACCESS_TOKEN_REQUIRED"
    );
  }
);

test(
  "Method B OTP request rejects invalid applicant access token",
  async () => {
    await assert.rejects(
      () => requestOtp(INVALID_AAT),
      error =>
        error.code === "APPLICANT_ACCESS_TOKEN_INVALID"
    );
  }
);

test(
  "Method B OTP confirmation rejects missing applicant access token",
  async () => {
    await assert.rejects(
      () => confirmOtp(null),
      error =>
        error.code === "APPLICANT_ACCESS_TOKEN_REQUIRED"
    );
  }
);

test(
  "Method B OTP confirmation rejects invalid applicant access token",
  async () => {
    await assert.rejects(
      () => confirmOtp(INVALID_AAT),
      error =>
        error.code === "APPLICANT_ACCESS_TOKEN_INVALID"
    );
  }
);
