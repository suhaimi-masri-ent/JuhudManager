const NORMALIZATION_VERSION = "EMAIL_V1";
const DEFAULT_ISSUER_SCOPE = "GLOBAL";
const MAX_EMAIL_BYTES = 254;
const MAX_KEY_VERSION_LENGTH = 64;

function validateEmail(email) {
  if (typeof email !== "string") {
    throw new TypeError("Email must be a string.");
  }

  const normalized = email.trim().toLowerCase();
  const byteLength = new TextEncoder().encode(normalized).length;

  if (
    normalized.length === 0 ||
    byteLength > MAX_EMAIL_BYTES ||
    /\s/.test(normalized) ||
    /[\u0000-\u001F\u007F]/.test(normalized)
  ) {
    throw new TypeError("Invalid email identity.");
  }

  const atPosition = normalized.indexOf("@");

  if (
    atPosition <= 0 ||
    atPosition !== normalized.lastIndexOf("@") ||
    atPosition === normalized.length - 1
  ) {
    throw new TypeError("Invalid email identity.");
  }

  return normalized;
}

function validateSecret(secret) {
  if (
    typeof secret !== "string" ||
    new TextEncoder().encode(secret).byteLength < 32
  ) {
    throw new TypeError(
      "Identity fingerprint HMAC secret must contain at least 32 bytes."
    );
  }
}

function validateKeyVersion(keyVersion) {
  if (
    typeof keyVersion !== "string" ||
    keyVersion.length === 0 ||
    keyVersion.length > MAX_KEY_VERSION_LENGTH ||
    !/^[A-Za-z0-9._-]+$/.test(keyVersion)
  ) {
    throw new TypeError("Invalid identity fingerprint key version.");
  }
}

function validateIssuerScope(issuerScope) {
  if (
    typeof issuerScope !== "string" ||
    issuerScope.trim().length === 0 ||
    issuerScope.length > 100
  ) {
    throw new TypeError("Invalid identity issuer scope.");
  }
}

export function normalizeLoginEmail(email) {
  return validateEmail(email);
}

export async function createLoginEmailFingerprint(
  email,
  options = {}
) {
  const {
    secret,
    keyVersion,
    issuerScope = DEFAULT_ISSUER_SCOPE
  } = options;

  const normalizedEmail = normalizeLoginEmail(email);

  validateSecret(secret);
  validateKeyVersion(keyVersion);
  validateIssuerScope(issuerScope);

  const message = [
    "JUHUDMANAGER",
    "IDENTITY",
    "LOGIN_EMAIL",
    issuerScope,
    NORMALIZATION_VERSION,
    normalizedEmail
  ].join(":");

  const encoder = new TextEncoder();

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256"
    },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(message)
  );

  const fingerprint = Array.from(
    new Uint8Array(signature)
  )
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");

  return {
    fingerprint,
    keyVersion,
    normalizationVersion: NORMALIZATION_VERSION,
    identityType: "LOGIN_EMAIL",
    issuerScope
  };
}

export async function createLoginEmailFingerprints(
  email,
  keyRing,
  options = {}
) {
  if (
    keyRing === null ||
    typeof keyRing !== "object" ||
    Array.isArray(keyRing)
  ) {
    throw new TypeError("Identity fingerprint key ring is required.");
  }

  const versions = Object.keys(keyRing);

  if (versions.length === 0) {
    throw new TypeError("Identity fingerprint key ring is empty.");
  }

  const results = [];

  for (const keyVersion of versions) {
    results.push(
      await createLoginEmailFingerprint(email, {
        secret: keyRing[keyVersion],
        keyVersion,
        issuerScope: options.issuerScope ?? DEFAULT_ISSUER_SCOPE
      })
    );
  }

  return results;
}

export const identityFingerprintConfiguration = Object.freeze({
  identityType: "LOGIN_EMAIL",
  normalizationVersion: NORMALIZATION_VERSION,
  defaultIssuerScope: DEFAULT_ISSUER_SCOPE,
  algorithm: "HMAC-SHA-256"
});
