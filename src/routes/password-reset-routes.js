
import { AppError } from "../core/errors.js";
import { jsonResponse, readJsonObject } from "../core/http.js";

import {
  requestPasswordReset
} from "../security/password-reset-service.js";

import {
  confirmPasswordReset
} from "../security/password-reset-confirm-service.js";

import {
  checkPasswordResetConfirmationRateLimit
} from "../security/password-reset-confirm-rate-limiter.js";

import {
  sendPasswordResetEmail
} from "../email/brevo.js";

export function registerPasswordResetRoutes(router) {
  router.add(
    "POST",
    "/auth/password-reset/request",
    async ({ request, env, requestId }) => {
      const body = await readJsonObject(request, {
        maxBytes: 2048
      });

      if (
        Object.keys(body).some(key => key !== "email") ||
        typeof body.email !== "string"
      ) {
        throw new AppError(
          "INVALID_PASSWORD_RESET_REQUEST",
          "Permintaan tetapan semula kata laluan tidak sah.",
          400
        );
      }

      const clientIp = request.headers.get("CF-Connecting-IP");

      if (!clientIp) {
        throw new AppError(
          "TRUSTED_CLIENT_IP_UNAVAILABLE",
          "Permintaan tidak dapat diproses buat masa ini.",
          503
        );
      }

      const result = await requestPasswordReset({
        db: env.DB,
        email: body.email,
        clientIp,
        keyRing: {
          V1: env.IDENTITY_FINGERPRINT_KEY_V1
        },
        tokenHmacSecret: env.PASSWORD_RESET_HMAC_SECRET,
        rateLimitHmacSecret:
          env.PASSWORD_RESET_RATE_LIMIT_HMAC_SECRET,
        baseUrl: env.PASSWORD_RESET_BASE_URL,
        requestId,
        sendEmail: ({ to, resetUrl, expiresInMinutes }) =>
          sendPasswordResetEmail({
            apiKey: env.BREVO_API_KEY,
            fromEmail: env.BREVO_FROM_EMAIL,
            fromName: env.BREVO_FROM_NAME || "JuhudManager",
            to,
            resetUrl,
            expiresInMinutes
          })
      });

      return jsonResponse(result);
    }
  );

  router.add(
    "POST",
    "/auth/password-reset/confirm",
    async ({ request, env, requestId }) => {
      const body = await readJsonObject(request, {
        maxBytes: 4096
      });

      if (
        Object.keys(body).some(
          key => !["token", "newPassword"].includes(key)
        ) ||
        typeof body.token !== "string" ||
        typeof body.newPassword !== "string"
      ) {
        throw new AppError(
          "INVALID_PASSWORD_RESET_CONFIRMATION",
          "Permintaan pengesahan tetapan semula kata laluan tidak sah.",
          400
        );
      }

      const passwordLength = Array.from(body.newPassword).length;
      const passwordBytes = new TextEncoder()
        .encode(body.newPassword)
        .byteLength;

      if (
        passwordLength < 12 ||
        passwordBytes > 1024
      ) {
        throw new AppError(
          "INVALID_NEW_PASSWORD",
          "Kata laluan mesti sekurang-kurangnya 12 aksara dan tidak melebihi had yang dibenarkan.",
          400
        );
      }

      const clientIp = request.headers.get("CF-Connecting-IP");

      if (!clientIp) {
        throw new AppError(
          "TRUSTED_CLIENT_IP_UNAVAILABLE",
          "Permintaan tidak dapat diproses buat masa ini.",
          503
        );
      }

      const rateLimit =
        await checkPasswordResetConfirmationRateLimit({
          db: env.DB,
          token: body.token,
          clientIp,
          hmacSecret:
            env.PASSWORD_RESET_RATE_LIMIT_HMAC_SECRET
        });

      if (!rateLimit.allowed) {
        return jsonResponse({
          success: false
        });
      }

      const result = await confirmPasswordReset({
        db: env.DB,
        token: body.token,
        newPassword: body.newPassword,
        tokenHmacSecret: env.PASSWORD_RESET_HMAC_SECRET,
        requestId
      });

      return jsonResponse(result);
    }
  );
}
