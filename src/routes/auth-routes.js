import { AppError } from "../core/errors.js";
import { jsonResponse, readJsonObject } from "../core/http.js";
import {
  login,
  validateSession,
  renewSession,
  logout
} from "../security/login-session-service.js";

function authConfig(env) {
  return {
    keyRing: { V1: env.IDENTITY_FINGERPRINT_KEY_V1 },
    rateLimitHmacSecret: env.LOGIN_RATE_LIMIT_HMAC_SECRET,
    sessionTokenHmacSecret: env.SESSION_TOKEN_HMAC_SECRET
  };
}

function trustedIp(request) {
  const ip = request.headers.get("CF-Connecting-IP");
  if (!ip) {
    throw new AppError(
      "TRUSTED_CLIENT_IP_UNAVAILABLE",
      "Permintaan tidak dapat diproses buat masa ini.",
      503
    );
  }
  return ip;
}

export function registerAuthRoutes(router) {
  router.add("POST", "/auth/login", async ({ request, env, requestId }) => {
    const body = await readJsonObject(request, { maxBytes: 4096 });
    if (
      Object.keys(body).some(key => !["email", "password"].includes(key)) ||
      typeof body.email !== "string" ||
      typeof body.password !== "string"
    ) {
      throw new AppError(
        "INVALID_LOGIN_REQUEST",
        "Permintaan log masuk tidak sah.",
        400
      );
    }

    const result = await login({
      db: env.DB,
      email: body.email,
      password: body.password,
      clientIp: trustedIp(request),
      userAgent: request.headers.get("User-Agent"),
      ...authConfig(env),
      requestId
    });
    return jsonResponse(result, result.success ? 200 : 401);
  });

  router.add("GET", "/auth/session", async ({ request, env }) => {
    const result = await validateSession({
      db: env.DB,
      request,
      sessionTokenHmacSecret: env.SESSION_TOKEN_HMAC_SECRET
    });
    return jsonResponse(result, result.success ? 200 : 401);
  });

  router.add("POST", "/auth/session/renew", async ({ request, env, requestId }) => {
    const result = await renewSession({
      db: env.DB,
      request,
      sessionTokenHmacSecret: env.SESSION_TOKEN_HMAC_SECRET,
      requestId
    });
    return jsonResponse(result, result.success ? 200 : 401);
  });

  router.add("POST", "/auth/logout", async ({ request, env, requestId }) => {
    const result = await logout({
      db: env.DB,
      request,
      sessionTokenHmacSecret: env.SESSION_TOKEN_HMAC_SECRET,
      requestId
    });
    return jsonResponse(result);
  });
}
