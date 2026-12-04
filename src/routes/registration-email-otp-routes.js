
import { AppError } from "../core/errors.js";
import { jsonResponse, readJsonObject } from "../core/http.js";

import {
  requestRegistrationEmailOtp,
  confirmRegistrationEmailOtp
} from "../security/registration-email-otp.js";

import {
  sendRegistrationEmailOtp
} from "../email/brevo.js";

export function registerRegistrationEmailOtpRoutes(router) {
  router.add(
    "POST",
    "/registration/email-verification/request",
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
          "INVALID_REGISTRATION_OTP_REQUEST",
          "Permintaan pengesahan e-mel tidak sah.",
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

      const result = await requestRegistrationEmailOtp({
        db: env.DB,
        caseId: body.caseId,
        email: body.email,
        clientIp,
        keyRing: {
          V1: env.IDENTITY_FINGERPRINT_KEY_V1
        },
        otpHmacSecret: env.REGISTRATION_EMAIL_OTP_HMAC_SECRET,
        rateLimitHmacSecret:
          env.REGISTRATION_EMAIL_OTP_RATE_LIMIT_HMAC_SECRET,
        requestId,
        sendEmail: ({ to, otp, expiresInMinutes }) =>
          sendRegistrationEmailOtp({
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
    "/registration/email-verification/confirm",
    async ({ request, env, requestId }) => {
      const body = await readJsonObject(request, {
        maxBytes: 2048
      });

      if (
        Object.keys(body).some(
          key => !["caseId", "otp"].includes(key)
        ) ||
        typeof body.caseId !== "string" ||
        typeof body.otp !== "string"
      ) {
        throw new AppError(
          "INVALID_REGISTRATION_OTP_CONFIRMATION",
          "Permintaan pengesahan OTP tidak sah.",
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

      const result = await confirmRegistrationEmailOtp({
        db: env.DB,
        caseId: body.caseId,
        otp: body.otp,
        clientIp,
        otpHmacSecret: env.REGISTRATION_EMAIL_OTP_HMAC_SECRET,
        rateLimitHmacSecret:
          env.REGISTRATION_EMAIL_OTP_RATE_LIMIT_HMAC_SECRET,
        journeyAccessHmacSecret:
          env.REGISTRATION_JOURNEY_ACCESS_HMAC_SECRET,
        requestId
      });

      return jsonResponse(result);
    }
  );
}
