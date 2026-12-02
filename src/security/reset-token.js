
const TOKEN_BYTES = 32;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function bytesToBase64Url(bytes) {
  let binary = "";

  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }

  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

function validateToken(token) {
  if (
    typeof token !== "string" ||
    !TOKEN_PATTERN.test(token)
  ) {
    throw new TypeError("Invalid reset token format.");
  }
}

function validateSecret(secret) {
  if (
    typeof secret !== "string" ||
    new TextEncoder().encode(secret).byteLength < 32
  ) {
    throw new TypeError(
      "Reset token HMAC secret must contain at least 32 bytes."
    );
  }
}

export function generateResetToken() {
  const bytes = new Uint8Array(TOKEN_BYTES);

  crypto.getRandomValues(bytes);

  return bytesToBase64Url(bytes);
}

export async function digestResetToken(token, secret) {
  validateToken(token);
  validateSecret(secret);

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
    encoder.encode(token)
  );

  return bytesToHex(new Uint8Array(signature));
}

export function isValidResetTokenFormat(token) {
  return (
    typeof token === "string" &&
    TOKEN_PATTERN.test(token)
  );
}
