
import { json } from "../lib/http.js";

import {
  checkRateLimit as checkRateLimitCounter,
  enforceRateLimit
} from "../lib/rate-limit.js";

import {
  authenticatePasswordLogin,
  authenticateMethodBPasswordLogin
} from "../auth/login.js";

import {
  createSession
} from "../auth/sessions.js";

const MAX_REQUEST_BODY_BYTES = 16 * 1024;

const IP_RATE_LIMIT = {
  scope: "PASSWORD_LOGIN",
  limit: 10,
  windowSeconds: 900
};

const IDENTITY_RATE_LIMIT = {
  scope: "PASSWORD_LOGIN_IDENTITY",
  limit: 5,
  windowSeconds: 900
};

const METHOD_B_IP_RATE_LIMIT = {
  scope: "METHOD_B_PASSWORD_LOGIN",
  limit: 10,
  windowSeconds: 900
};

const METHOD_B_IDENTITY_RATE_LIMIT = {
  scope: "METHOD_B_LOGIN_IDENTITY",
  limit: 5,
  windowSeconds: 900
};

function httpError(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function errorResponse(error) {
  const status = Number.isInteger(error?.status)
    ? error.status
    : 500;

  return json({
    error: status === 500
      ? "Authentication service unavailable."
      : error.message
  }, status);
}

function tooManyAttemptsResponse(retryAfterSeconds) {
  return new Response(JSON.stringify({
    error: "Too many login attempts. Please try again later.",
    retryAfterSeconds
  }), {
    status: 429,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Retry-After": String(retryAfterSeconds)
    }
  });
}

async function enforceRequestLimit(request, env, options) {
  try {
    const result = await enforceRateLimit({
      db: env.DB,
      env,
      request,
      ...options
    });

    return result.allowed
      ? null
      : tooManyAttemptsResponse(result.retryAfterSeconds);
  } catch (error) {
    return errorResponse(error);
  }
}

async function checkIdentityLimit(request, env, options) {
  try {
    const result = await checkRateLimitCounter({
      db: env.DB,
      env,
      request,
      ...options
    });

    return result.allowed
      ? null
      : tooManyAttemptsResponse(result.retryAfterSeconds);
  } catch (error) {
    return errorResponse(error);
  }
}

async function readJson(request) {
  const contentLength = request.headers.get("Content-Length");

  if (contentLength !== null) {
    const declaredLength = Number(contentLength);

    if (
      Number.isFinite(declaredLength) &&
      declaredLength > MAX_REQUEST_BODY_BYTES
    ) {
      throw httpError("Request body is too large.", 413);
    }
  }

  if (!request.body) {
    return null;
  }

  const reader = request.body.getReader();
  const chunks = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      totalBytes += value.byteLength;

      if (totalBytes > MAX_REQUEST_BODY_BYTES) {
        await reader.cancel();
        throw httpError("Request body is too large.", 413);
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const text = new TextDecoder("utf-8", {
      fatal: true
    }).decode(bytes);

    return JSON.parse(text);
  } catch {
    return null;
  }
}

function validateEmailLoginBody(body) {
  return Boolean(
    body &&
    typeof body.email === "string" &&
    body.email.trim() &&
    body.email.trim().length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim()) &&
    typeof body.password === "string"
  );
}

function validateMethodBLoginBody(body) {
  return Boolean(
    body &&
    typeof body.registrationCountryId === "string" &&
    /^[A-Za-z]{2}$/.test(body.registrationCountryId.trim()) &&
    typeof body.countryCode === "string" &&
    /^[A-Za-z]{2}$/.test(body.countryCode.trim()) &&
    typeof body.nationalId === "string" &&
    body.nationalId.trim() &&
    body.nationalId.trim().length <= 100 &&
    typeof body.password === "string"
  );
}

function getEmailIdentityRateLimitKey(body) {
  return body.email.trim().toLowerCase();
}

function getMethodBIdentityRateLimitKey(body) {
  return [
    "METHOD_B",
    body.registrationCountryId.trim().toUpperCase(),
    body.countryCode.trim().toUpperCase(),
    body.nationalId.trim().toUpperCase()
  ].join(":");
}

async function createLoginSession({
  request,
  env,
  body,
  authentication
}) {
  const session = await createSession({
    db: env.DB,
    env,
    userId: authentication.userId,
    request,
    deviceName: body.deviceName,
    deviceType: body.deviceType || "OTHER"
  });

  return json({
    ok: true,
    userId: session.userId,
    sessionId: session.sessionId,
    accessToken: session.token,
    tokenType: session.tokenType,
    expiresAt: session.expiresAt,
    inactivityMinutes: session.inactivityMinutes,
    registrationStatus: authentication.registrationStatus,
    accountStatus: authentication.accountStatus,
    accessLevel: authentication.accessLevel
  });
}

async function handleEmailPasswordLogin(request, env) {
  const ipLimited = await enforceRequestLimit(
    request,
    env,
    IP_RATE_LIMIT
  );

  if (ipLimited) {
    return ipLimited;
  }

  let body;

  try {
    body = await readJson(request);
  } catch (error) {
    return errorResponse(error);
  }

  if (!validateEmailLoginBody(body)) {
    return json({
      error: "A valid email and password are required."
    }, 400);
  }

  const identityLimitOptions = {
    ...IDENTITY_RATE_LIMIT,
    key: getEmailIdentityRateLimitKey(body)
  };

  const identityLimited = await checkIdentityLimit(
    request,
    env,
    identityLimitOptions
  );

  if (identityLimited) {
    return identityLimited;
  }

  let authentication;

  try {
    authentication = await authenticatePasswordLogin({
      db: env.DB,
      env,
      email: body.email,
      password: body.password,
      request
    });
  } catch (error) {
    if (error?.status === 401) {
      const failedAttempt = await enforceRequestLimit(
        request,
        env,
        identityLimitOptions
      );

      if (failedAttempt) {
        return failedAttempt;
      }
    }

    return errorResponse(error);
  }

  try {
    return await createLoginSession({
      request,
      env,
      body,
      authentication
    });
  } catch (error) {
    return errorResponse(error);
  }
}

async function handleMethodBPasswordLogin(request, env) {
  const ipLimited = await enforceRequestLimit(
    request,
    env,
    METHOD_B_IP_RATE_LIMIT
  );

  if (ipLimited) {
    return ipLimited;
  }

  let body;

  try {
    body = await readJson(request);
  } catch (error) {
    return errorResponse(error);
  }

  if (!validateMethodBLoginBody(body)) {
    return json({
      error: "Registration country, National ID issuer country, National ID and password are required."
    }, 400);
  }

  const identityLimitOptions = {
    ...METHOD_B_IDENTITY_RATE_LIMIT,
    key: getMethodBIdentityRateLimitKey(body)
  };

  const identityLimited = await checkIdentityLimit(
    request,
    env,
    identityLimitOptions
  );

  if (identityLimited) {
    return identityLimited;
  }

  let authentication;

  try {
    authentication = await authenticateMethodBPasswordLogin({
      db: env.DB,
      env,
      registrationCountryId: body.registrationCountryId,
      countryCode: body.countryCode,
      nationalId: body.nationalId,
      password: body.password,
      request
    });
  } catch (error) {
    if (error?.status === 401) {
      const failedAttempt = await enforceRequestLimit(
        request,
        env,
        identityLimitOptions
      );

      if (failedAttempt) {
        return failedAttempt;
      }
    }

    return errorResponse(error);
  }

  try {
    return await createLoginSession({
      request,
      env,
      body,
      authentication
    });
  } catch (error) {
    return errorResponse(error);
  }
}

/**
 * POST /auth/login/password
 * Email + password login.
 *
 * POST /auth/login/method-b
 * Registration country + issuer country + National ID + password.
 */
export async function handleLoginRequest(request, env, url) {
  if (request.method !== "POST") {
    return null;
  }

  if (url.pathname === "/auth/login/password") {
    return handleEmailPasswordLogin(request, env);
  }

  if (url.pathname === "/auth/login/method-b") {
    return handleMethodBPasswordLogin(request, env);
  }

  return null;
}
