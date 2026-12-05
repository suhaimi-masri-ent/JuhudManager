import { AppError } from "../core/errors.js";

const NORMALIZATION_VERSION = "DOCUMENT_V1";
const KEY_VERSION = "DOC_HMAC_V1";

export function normalizeIdentityDocument(value) {
  if (typeof value !== "string") {
    throw new AppError(
      "IDENTITY_DOCUMENT_INVALID",
      "Nombor dokumen pengenalan diperlukan.",
      400
    );
  }

  const normalized = value
    .normalize("NFKC")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "");

  if (
    normalized.length < 4 ||
    normalized.length > 64 ||
    !/^[A-Z0-9./]+$/.test(normalized)
  ) {
    throw new AppError(
      "IDENTITY_DOCUMENT_INVALID",
      "Format nombor dokumen pengenalan tidak sah.",
      400
    );
  }

  return normalized;
}

export async function createIdentityDocumentFingerprint({
  identityType,
  documentNumber,
  issuerScope,
  secret
}) {
  if (!["NATIONAL_ID", "PASSPORT"].includes(identityType)) {
    throw new AppError(
      "IDENTITY_TYPE_INVALID",
      "Jenis dokumen mestilah NATIONAL_ID atau PASSPORT.",
      400
    );
  }

  if (
    typeof issuerScope !== "string" ||
    !/^[A-Z]{2}$/.test(issuerScope)
  ) {
    throw new AppError(
      "INVALID_ISSUING_COUNTRY",
      "Kod negara pengeluar tidak sah.",
      409
    );
  }

  if (
    typeof secret !== "string" ||
    new TextEncoder().encode(secret).byteLength < 32
  ) {
    throw new AppError(
      "IDENTITY_FINGERPRINT_CONFIGURATION_INVALID",
      "Konfigurasi fingerprint identiti tidak tersedia.",
      503
    );
  }

  const normalized = normalizeIdentityDocument(documentNumber);

  const message = [
    "JUHUDMANAGER",
    "IDENTITY",
    identityType,
    issuerScope,
    NORMALIZATION_VERSION,
    normalized
  ].join(":");

  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(message)
  );

  return {
    fingerprint: Array.from(new Uint8Array(signature))
      .map(byte => byte.toString(16).padStart(2, "0"))
      .join(""),
    keyVersion: KEY_VERSION,
    normalizationVersion: NORMALIZATION_VERSION,
    identityType,
    issuerScope
  };
}
