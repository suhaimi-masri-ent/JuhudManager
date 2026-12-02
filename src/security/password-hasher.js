
import {
  argon2id,
  argon2Verify
} from "hash-wasm";

const ARGON2_PARAMETERS = Object.freeze({
  version: 19,
  memorySize: 19456,
  iterations: 2,
  parallelism: 1,
  hashLength: 32,
  saltLength: 16
});

const MIN_PASSWORD_LENGTH = 12;
const MAX_PASSWORD_BYTES = 1024;

function validatePassword(password) {
  if (typeof password !== "string") {
    throw new TypeError("Password must be a string.");
  }

  const characterLength = Array.from(password).length;
  const byteLength = new TextEncoder().encode(password).length;

  if (characterLength < MIN_PASSWORD_LENGTH) {
    throw new RangeError(
      "Password must contain at least 12 characters."
    );
  }

  if (byteLength > MAX_PASSWORD_BYTES) {
    throw new RangeError(
      "Password exceeds the maximum allowed size."
    );
  }
}

function generateSalt() {
  const salt = new Uint8Array(
    ARGON2_PARAMETERS.saltLength
  );

  crypto.getRandomValues(salt);

  return salt;
}

export async function hashPassword(password) {
  validatePassword(password);

  const salt = generateSalt();

  const passwordHash = await argon2id({
    password,
    salt,
    parallelism: ARGON2_PARAMETERS.parallelism,
    iterations: ARGON2_PARAMETERS.iterations,
    memorySize: ARGON2_PARAMETERS.memorySize,
    hashLength: ARGON2_PARAMETERS.hashLength,
    outputType: "encoded"
  });

  return {
    passwordHash,
    hashAlgorithm: "ARGON2ID",
    hashParametersJson: JSON.stringify({
      version: ARGON2_PARAMETERS.version,
      memory_kib: ARGON2_PARAMETERS.memorySize,
      iterations: ARGON2_PARAMETERS.iterations,
      parallelism: ARGON2_PARAMETERS.parallelism,
      hash_length: ARGON2_PARAMETERS.hashLength,
      salt_length: ARGON2_PARAMETERS.saltLength
    })
  };
}

export async function verifyPassword(password, passwordHash) {
  if (
    typeof password !== "string" ||
    typeof passwordHash !== "string" ||
    password.length === 0 ||
    passwordHash.length > 1024
  ) {
    return false;
  }

  const match = passwordHash.match(
    /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$/
  );

  if (!match) {
    return false;
  }

  const memorySize = Number(match[1]);
  const iterations = Number(match[2]);
  const parallelism = Number(match[3]);

  // Reject malformed or unexpectedly expensive stored hashes.
  if (
    memorySize !== ARGON2_PARAMETERS.memorySize ||
    iterations !== ARGON2_PARAMETERS.iterations ||
    parallelism !== ARGON2_PARAMETERS.parallelism
  ) {
    return false;
  }

  try {
    return await argon2Verify({
      password,
      hash: passwordHash
    });
  } catch {
    return false;
  }
}

export const passwordHashConfiguration = Object.freeze({
  algorithm: "ARGON2ID",
  ...ARGON2_PARAMETERS,
  minimumPasswordLength: MIN_PASSWORD_LENGTH,
  maximumPasswordBytes: MAX_PASSWORD_BYTES
});
