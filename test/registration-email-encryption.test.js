
import test from "node:test";
import assert from "node:assert/strict";

import {
  encryptRegistrationEmail,
  decryptRegistrationEmail
} from "../src/security/registration-email-encryption.js";

const KEY = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

test("Registration email can be encrypted and decrypted", async () => {
  const encrypted = await encryptRegistrationEmail({
    email: "applicant@example.com",
    caseId: "case-1",
    claimId: "claim-1",
    key: KEY
  });

  assert.equal(encrypted.encryptionAlgorithm, "AES-256-GCM");
  assert.equal(encrypted.keyVersion, "V1");
  assert.equal(encrypted.nonce.length, 16);
  assert.notEqual(encrypted.ciphertext, "applicant@example.com");

  const email = await decryptRegistrationEmail({
    ...encrypted,
    caseId: "case-1",
    claimId: "claim-1",
    key: KEY
  });

  assert.equal(email, "applicant@example.com");
});

test("Different encryption calls use different nonces", async () => {
  const input = {
    email: "applicant@example.com",
    caseId: "case-1",
    claimId: "claim-1",
    key: KEY
  };

  const first = await encryptRegistrationEmail(input);
  const second = await encryptRegistrationEmail(input);

  assert.notEqual(first.nonce, second.nonce);
  assert.notEqual(first.ciphertext, second.ciphertext);
});

test("Encrypted email cannot be decrypted for another case", async () => {
  const encrypted = await encryptRegistrationEmail({
    email: "applicant@example.com",
    caseId: "case-1",
    claimId: "claim-1",
    key: KEY
  });

  await assert.rejects(
    decryptRegistrationEmail({
      ...encrypted,
      caseId: "case-2",
      claimId: "claim-1",
      key: KEY
    })
  );
});

test("Encrypted email cannot be decrypted with another key", async () => {
  const encrypted = await encryptRegistrationEmail({
    email: "applicant@example.com",
    caseId: "case-1",
    claimId: "claim-1",
    key: KEY
  });

  const anotherKey = "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB";

  await assert.rejects(
    decryptRegistrationEmail({
      ...encrypted,
      caseId: "case-1",
      claimId: "claim-1",
      key: anotherKey
    })
  );
});

test("Invalid encryption key is rejected", async () => {
  await assert.rejects(
    encryptRegistrationEmail({
      email: "applicant@example.com",
      caseId: "case-1",
      claimId: "claim-1",
      key: "invalid"
    }),
    /32-byte base64url key/
  );
});
