import { AppError, assert } from "./errors.js";

export function jsonResponse(data, status = 200, headers = {}) {
  const responseHeaders = new Headers(headers);

  responseHeaders.set(
    "Content-Type",
    "application/json; charset=utf-8"
  );
  responseHeaders.set("Cache-Control", "no-store");
  responseHeaders.set("X-Content-Type-Options", "nosniff");
  responseHeaders.set("Referrer-Policy", "no-referrer");
  responseHeaders.set("X-Frame-Options", "DENY");

  return new Response(JSON.stringify(data), {
    status,
    headers: responseHeaders
  });
}

export async function readJson(request, options = {}) {
  const maxBytes = options.maxBytes ?? 65536;
  const contentType = request.headers.get("Content-Type") || "";

  assert(
    contentType.split(";")[0].trim().toLowerCase() === "application/json",
    "UNSUPPORTED_MEDIA_TYPE",
    "Content-Type must be application/json.",
    415
  );

  const contentLength = Number(
    request.headers.get("Content-Length") || 0
  );

  assert(
    !contentLength || contentLength <= maxBytes,
    "PAYLOAD_TOO_LARGE",
    "Request payload is too large.",
    413
  );

  const raw = await request.text();
  const actualBytes = new TextEncoder().encode(raw).byteLength;

  assert(
    actualBytes <= maxBytes,
    "PAYLOAD_TOO_LARGE",
    "Request payload is too large.",
    413
  );

  assert(
    raw.length > 0,
    "EMPTY_BODY",
    "Request body is required.",
    400
  );

  try {
    return JSON.parse(raw);
  } catch {
    throw new AppError(
      "INVALID_JSON",
      "Request body contains invalid JSON.",
      400
    );
  }
}

export async function readJsonObject(request, options = {}) {
  const value = await readJson(request, options);

  assert(
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value),
    "INVALID_BODY",
    "Request body must be a JSON object.",
    400
  );

  return value;
}
