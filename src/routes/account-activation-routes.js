
import { AppError } from "../core/errors.js";
import { jsonResponse, readJsonObject } from "../core/http.js";

import {
  requestAccountActivation,
  confirmAccountActivation
} from "../security/account-activation.js";

import {
  sendAccountActivationEmail
} from "../email/brevo.js";

export function registerAccountActivationRoutes(router) {
  router.add(
    "POST",
    "/account/activation/request",
    async ({ request, env, requestId }) => {
      const body = await readJsonObject(request, {
        maxBytes: 4096
      });

      if (
        Object.keys(body).some(
          key => !["caseId", "email"].includes(key)
        ) ||
        typeof body.caseId !== "string" ||
        typeof body.email !== "string"
      ) {
        throw new AppError(
          "INVALID_ACCOUNT_ACTIVATION_REQUEST",
          "Permintaan aktivasi tidak sah.",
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

      const result = await requestAccountActivation({
        db: env.DB,
        caseId: body.caseId,
        email: body.email,
        clientIp,
        keyRing: {
          V1: env.IDENTITY_FINGERPRINT_KEY_V1
        },
        tokenHmacSecret: env.ACCOUNT_ACTIVATION_HMAC_SECRET,
        rateLimitHmacSecret:
          env.ACCOUNT_ACTIVATION_RATE_LIMIT_HMAC_SECRET,
        baseUrl: env.ACCOUNT_ACTIVATION_BASE_URL,
        requestId,
        sendEmail: ({ to, activationUrl, expiresInMinutes }) =>
          sendAccountActivationEmail({
            apiKey: env.BREVO_API_KEY,
            fromEmail: env.BREVO_FROM_EMAIL,
            fromName: env.BREVO_FROM_NAME || "JuhudManager",
            to,
            activationUrl,
            expiresInMinutes
          })
      });

      return jsonResponse(result);
    }
  );

  router.add(
    "POST",
    "/account/activation/confirm",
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
          "INVALID_ACCOUNT_ACTIVATION_CONFIRMATION",
          "Permintaan pengesahan aktivasi tidak sah.",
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

      const result = await confirmAccountActivation({
        db: env.DB,
        token: body.token,
        newPassword: body.newPassword,
        clientIp,
        tokenHmacSecret: env.ACCOUNT_ACTIVATION_HMAC_SECRET,
        rateLimitHmacSecret:
          env.ACCOUNT_ACTIVATION_RATE_LIMIT_HMAC_SECRET,
        requestId
      });

      return jsonResponse(result);
    }
  );
}
