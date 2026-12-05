
import { AppError } from "../core/errors.js";
import {
  jsonResponse,
  readJsonObject
} from "../core/http.js";

import {
  requestSuperAdminBootstrapOtp,
  completeSuperAdminBootstrap
} from "../security/super-admin-bootstrap.js";

import {
  sendSuperAdminBootstrapOtp
} from "../email/brevo.js";

function getClientIp(request) {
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

function getIdentityKeyRing(env) {
  return {
    V1: env.IDENTITY_FINGERPRINT_KEY_V1
  };
}

export function registerAdminAuthorizationRoutes(router) {
  router.add(
    "POST",
    "/admin/bootstrap/super-admin/otp/request",
    async ({ request, env, requestId }) => {
      const body = await readJsonObject(request, {
        maxBytes: 256
      });

      if (Object.keys(body).length !== 0) {
        throw new AppError(
          "INVALID_BOOTSTRAP_OTP_REQUEST",
          "Permintaan OTP bootstrap tidak sah.",
          400
        );
      }

      const result = await requestSuperAdminBootstrapOtp({
        db: env.DB,
        clientIp: getClientIp(request),
        otpHmacSecret:
          env.SUPER_ADMIN_BOOTSTRAP_OTP_HMAC_SECRET,
        rateLimitHmacSecret:
          env.SUPER_ADMIN_BOOTSTRAP_RATE_LIMIT_HMAC_SECRET,
        identityKeyRing: getIdentityKeyRing(env),
        requestId,

        sendEmail: ({
          to,
          otp,
          expiresInMinutes
        }) => sendSuperAdminBootstrapOtp({
          apiKey: env.BREVO_API_KEY,
          fromEmail: env.BREVO_FROM_EMAIL,
          fromName: env.BREVO_FROM_NAME || "JuhudManager",
          to,
          otp,
          expiresInMinutes
        })
      });

      return jsonResponse(result);
    }
  );

  router.add(
    "POST",
    "/admin/bootstrap/super-admin/complete",
    async ({ request, env, requestId }) => {
      const body = await readJsonObject(request, {
        maxBytes: 4096
      });

      if (
        Object.keys(body).some(
          key => !["challengeId", "otp", "password"].includes(key)
        ) ||
        typeof body.challengeId !== "string" ||
        typeof body.otp !== "string" ||
        typeof body.password !== "string"
      ) {
        throw new AppError(
          "INVALID_BOOTSTRAP_CONFIRMATION",
          "Permintaan pengesahan bootstrap tidak sah.",
          400
        );
      }

      const passwordLength = Array.from(body.password).length;
      const passwordBytes = new TextEncoder()
        .encode(body.password)
        .byteLength;

      if (
        passwordLength < 12 ||
        passwordBytes > 1024
      ) {
        throw new AppError(
          "INVALID_BOOTSTRAP_PASSWORD",
          "Kata laluan mesti sekurang-kurangnya 12 aksara.",
          400
        );
      }

      const result = await completeSuperAdminBootstrap({
        db: env.DB,
        challengeId: body.challengeId,
        otp: body.otp,
        password: body.password,
        otpHmacSecret:
          env.SUPER_ADMIN_BOOTSTRAP_OTP_HMAC_SECRET,
        rateLimitHmacSecret:
          env.SUPER_ADMIN_BOOTSTRAP_RATE_LIMIT_HMAC_SECRET,
        identityKeyRing: getIdentityKeyRing(env),
        requestId
      });

      return jsonResponse(result, 201);
    }
  );
}
