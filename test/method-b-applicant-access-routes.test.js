import test from "node:test";
import assert from "node:assert/strict";

import worker from "../src/index.js";

const SECRET =
  "method-b-applicant-access-secret-for-route-tests";

const INVALID_AAT =
  "aat_" + "a".repeat(64);

const env = {
  APP_ENV: "test",
  ALLOWED_ORIGIN: "https://example.test",
  APPLICANT_ACCESS_TOKEN_HMAC_SECRET: SECRET,
  REGISTRATION_EMAIL_OTP_HMAC_SECRET: SECRET,
  REGISTRATION_EMAIL_OTP_RATE_LIMIT_HMAC_SECRET: SECRET,
  REGISTRATION_JOURNEY_ACCESS_HMAC_SECRET: SECRET,
  ACCOUNT_ACTIVATION_HMAC_SECRET: SECRET,
  ACCOUNT_ACTIVATION_RATE_LIMIT_HMAC_SECRET: SECRET,
  DB: createDatabase()
};

function createDatabase() {
  return {
    prepare(sql) {
      return {
        bind() {
          return this;
        },

        async first() {
          if (sql.includes("FROM registration_cases")) {
            return {
              case_id: "method-b-route-test",
              individual_id: "method-b-individual",
              registration_status: "APPROVED",
              registration_method: "METHOD_B",
              workflow_stage: "APPROVED",
              expires_at: null
            };
          }

          if (
            sql.includes(
              "FROM registration_case_profiles"
            )
          ) {
            return {
              registration_method: "METHOD_B"
            };
          }

          if (
            sql.includes(
              "FROM method_b_applicant_access_tokens"
            )
          ) {
            return null;
          }

          throw new Error("Unexpected database query.");
        }
      };
    },

    async batch() {
      return [];
    }
  };
}

function post(url, body) {
  return worker.fetch(
    new Request(`https://example.test${url}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "CF-Connecting-IP": "203.0.113.10"
      },
      body: JSON.stringify(body)
    }),
    env
  );
}

async function expectError(response, status, code) {
  const body = await response.json();

  assert.equal(response.status, status);
  assert.equal(body.error.code, code);
}

test(
  "OTP request route rejects missing Method B AAT",
  async () => {
    const response = await post(
      "/registration/email-verification/request",
      {
        caseId: "method-b-route-test",
        email: "applicant@example.test"
      }
    );

    await expectError(
      response,
      401,
      "APPLICANT_ACCESS_TOKEN_REQUIRED"
    );
  }
);

test(
  "OTP request route rejects invalid Method B AAT",
  async () => {
    const response = await post(
      "/registration/email-verification/request",
      {
        caseId: "method-b-route-test",
        email: "applicant@example.test",
        applicantAccessToken: INVALID_AAT
      }
    );

    await expectError(
      response,
      401,
      "APPLICANT_ACCESS_TOKEN_INVALID"
    );
  }
);

test(
  "OTP confirmation route rejects missing Method B AAT",
  async () => {
    const response = await post(
      "/registration/email-verification/confirm",
      {
        caseId: "method-b-route-test",
        otp: "482731"
      }
    );

    await expectError(
      response,
      401,
      "APPLICANT_ACCESS_TOKEN_REQUIRED"
    );
  }
);

test(
  "OTP confirmation route rejects invalid Method B AAT",
  async () => {
    const response = await post(
      "/registration/email-verification/confirm",
      {
        caseId: "method-b-route-test",
        otp: "482731",
        applicantAccessToken: INVALID_AAT
      }
    );

    await expectError(
      response,
      401,
      "APPLICANT_ACCESS_TOKEN_INVALID"
    );
  }
);

test(
  "Activation request route rejects missing Method B AAT",
  async () => {
    const response = await post(
      "/account/activation/request",
      {
        caseId: "method-b-route-test",
        email: "applicant@example.test"
      }
    );

    await expectError(
      response,
      401,
      "APPLICANT_ACCESS_TOKEN_REQUIRED"
    );
  }
);

test(
  "Activation request route rejects invalid Method B AAT",
  async () => {
    const response = await post(
      "/account/activation/request",
      {
        caseId: "method-b-route-test",
        email: "applicant@example.test",
        applicantAccessToken: INVALID_AAT
      }
    );

    await expectError(
      response,
      401,
      "APPLICANT_ACCESS_TOKEN_INVALID"
    );
  }
);

test(
  "OTP request route rejects non-string AAT",
  async () => {
    const response = await post(
      "/registration/email-verification/request",
      {
        caseId: "method-b-route-test",
        email: "applicant@example.test",
        applicantAccessToken: 123
      }
    );

    await expectError(
      response,
      400,
      "INVALID_REGISTRATION_OTP_REQUEST"
    );
  }
);

test(
  "Activation request route rejects non-string AAT",
  async () => {
    const response = await post(
      "/account/activation/request",
      {
        caseId: "method-b-route-test",
        email: "applicant@example.test",
        applicantAccessToken: 123
      }
    );

    await expectError(
      response,
      400,
      "INVALID_ACCOUNT_ACTIVATION_REQUEST"
    );
  }
);
