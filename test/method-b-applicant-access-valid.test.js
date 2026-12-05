import test from "node:test";
import assert from "node:assert/strict";

import {
  deriveMethodBApplicantAccessToken,
  digestMethodBApplicantAccessToken,
  requireMethodBApplicantAccess
} from "../src/security/method-b-applicant-access.js";

const SECRET =
  "method-b-applicant-access-secret-for-valid-token-tests";

const CASE_ID = "method-b-valid-token-test-case";
const IDEMPOTENCY_KEY = "method-b-valid-token-test-key";

test(
  "Valid Method B applicant access token is accepted",
  async () => {
    const token = await deriveMethodBApplicantAccessToken({
      caseId: CASE_ID,
      idempotencyKey: IDEMPOTENCY_KEY,
      secret: SECRET
    });

    const digest = await digestMethodBApplicantAccessToken({
      token,
      secret: SECRET
    });

    const db = {
      prepare(sql) {
        return {
          bind() {
            return this;
          },

          async first() {
            assert.match(
              sql,
              /FROM method_b_applicant_access_tokens/
            );

            return {
              case_id: CASE_ID,
              token_digest: digest
            };
          }
        };
      }
    };

    const result = await requireMethodBApplicantAccess({
      db,
      caseId: CASE_ID,
      token,
      secret: SECRET
    });

    assert.equal(result, true);
  }
);

test(
  "Revoked or mismatched Method B applicant access token is rejected",
  async () => {
    const token = await deriveMethodBApplicantAccessToken({
      caseId: CASE_ID,
      idempotencyKey: IDEMPOTENCY_KEY,
      secret: SECRET
    });

    const db = {
      prepare() {
        return {
          bind() {
            return this;
          },

          async first() {
            return null;
          }
        };
      }
    };

    await assert.rejects(
      () => requireMethodBApplicantAccess({
        db,
        caseId: CASE_ID,
        token,
        secret: SECRET
      }),
      error =>
        error.code === "APPLICANT_ACCESS_TOKEN_INVALID"
    );
  }
);
