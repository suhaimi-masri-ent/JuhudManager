
const KEY_VERSION = "V1";
const ALGORITHM = "AES-256-GCM";

function decodeKey(value) {
  if (
    typeof value !== "string" ||
    !/^[A-Za-z0-9_-]{43}$/.test(value)
  ) {
    throw new TypeError(
      "Registration email encryption key must be a 32-byte base64url key."
    );
  }

  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/") + "=";

  const binary = atob(base64);
  const bytes = Uint8Array.from(
    binary,
    character => character.charCodeAt(0)
  );

  if (bytes.length !== 32) {
    throw new TypeError("Invalid AES-256 encryption key.");
  }

  return bytes;
}

function encodeBase64Url(bytes) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function decodeBase64Url(value) {
  if (
    typeof value !== "string" ||
    !/^[A-Za-z0-9_-]+$/.test(value)
  ) {
    throw new TypeError("Invalid encrypted email data.");
  }

  const base64 = value
    .replace(/-/g, "+")
    .replace(/_/g, "/");

  const padded = base64.padEnd(
    Math.ceil(base64.length / 4) * 4,
    "="
  );

  const binary = atob(padded);

  return Uint8Array.from(
    binary,
    character => character.charCodeAt(0)
  );
}

function additionalData(caseId, claimId) {
  if (
    typeof caseId !== "string" ||
    !caseId.trim() ||
    typeof claimId !== "string" ||
    !claimId.trim()
  ) {
    throw new TypeError("Case and identity claim are required.");
  }

  return new TextEncoder().encode(
    `JUHUDMANAGER:REGISTRATION_EMAIL:${KEY_VERSION}:${caseId}:${claimId}`
  );
}

async function importEncryptionKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    decodeKey(secret),
    { name: "AES-GCM" },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptRegistrationEmail({
  email,
  caseId,
  claimId,
  key
}) {
  if (
    typeof email !== "string" ||
    !email.trim() ||
    email.length > 320
  ) {
    throw new TypeError("Invalid registration email address.");
  }

  const cryptoKey = await importEncryptionKey(key);
  const nonce = crypto.getRandomValues(new Uint8Array(12));

  const encrypted = await crypto.subtle.encrypt(
    {
      name: "AES-GCM",
      iv: nonce,
      additionalData: additionalData(caseId, claimId),
      tagLength: 128
    },
    cryptoKey,
    new TextEncoder().encode(email)
  );

  return {
    encryptionAlgorithm: ALGORITHM,
    keyVersion: KEY_VERSION,
    nonce: encodeBase64Url(nonce),
    ciphertext: encodeBase64Url(
      new Uint8Array(encrypted)
    )
  };
}

export async function decryptRegistrationEmail({
  nonce,
  ciphertext,
  caseId,
  claimId,
  key
}) {
  const cryptoKey = await importEncryptionKey(key);

  const decrypted = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: decodeBase64Url(nonce),
      additionalData: additionalData(caseId, claimId),
      tagLength: 128
    },
    cryptoKey,
    decodeBase64Url(ciphertext)
  );

  return new TextDecoder().decode(decrypted);
}
