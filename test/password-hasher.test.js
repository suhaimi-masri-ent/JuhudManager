
import test from "node:test";
import assert from "node:assert/strict";

import {
  hashPassword,
  verifyPassword,
  passwordHashConfiguration
} from "../src/security/password-hasher.js";

test("Password hashing uses Argon2id", async () => {
  const result = await hashPassword(
    "CorrectHorseBattery12"
  );

  assert.equal(result.hashAlgorithm, "ARGON2ID");
  assert.match(
    result.passwordHash,
    /^\$argon2id\$v=19\$/
  );

  const parameters = JSON.parse(
    result.hashParametersJson
  );

  assert.equal(parameters.version, 19);
  assert.equal(parameters.memory_kib, 19456);
  assert.equal(parameters.iterations, 2);
  assert.equal(parameters.parallelism, 1);
  assert.equal(parameters.hash_length, 32);
});

test("Same password produces different hashes", async () => {
  const password = "CorrectHorseBattery12";

  const first = await hashPassword(password);
  const second = await hashPassword(password);

  assert.notEqual(
    first.passwordHash,
    second.passwordHash
  );
});

test("Correct password verifies successfully", async () => {
  const password = "CorrectHorseBattery12";
  const result = await hashPassword(password);

  assert.equal(
    await verifyPassword(password, result.passwordHash),
    true
  );
});

test("Incorrect password is rejected", async () => {
  const result = await hashPassword(
    "CorrectHorseBattery12"
  );

  assert.equal(
    await verifyPassword(
      "IncorrectHorseBattery12",
      result.passwordHash
    ),
    false
  );
});

test("Malformed hash is rejected", async () => {
  assert.equal(
    await verifyPassword(
      "CorrectHorseBattery12",
      "not-a-valid-argon2-hash"
    ),
    false
  );
});

test("Non-Argon2id hash is rejected", async () => {
  assert.equal(
    await verifyPassword(
      "CorrectHorseBattery12",
      "$argon2i$v=19$m=19456,t=2,p=1$invalid$invalid"
    ),
    false
  );
});

test("Password shorter than 12 characters is rejected", async () => {
  await assert.rejects(
    () => hashPassword("Short123"),
    /at least 12 characters/
  );
});

test("Password longer than maximum byte size is rejected", async () => {
  await assert.rejects(
    () => hashPassword("A".repeat(1025)),
    /maximum allowed size/
  );
});

test("Non-string password is rejected during hashing", async () => {
  await assert.rejects(
    () => hashPassword(null),
    /must be a string/
  );
});

test("Invalid password inputs fail verification", async () => {
  assert.equal(
    await verifyPassword(null, "invalid"),
    false
  );

  assert.equal(
    await verifyPassword("password", null),
    false
  );
});

test("Password hash configuration is consistent", () => {
  assert.equal(
    passwordHashConfiguration.algorithm,
    "ARGON2ID"
  );

  assert.equal(
    passwordHashConfiguration.parallelism,
    1
  );

  assert.equal(
    passwordHashConfiguration.hashLength,
    32
  );
});
