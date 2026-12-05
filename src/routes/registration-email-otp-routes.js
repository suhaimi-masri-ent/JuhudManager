
import { AppError } from "../core/errors.js";
import { jsonResponse, readJsonObject } from "../core/http.js";

import {
  requestRegistrationEmailOtp,
  confirmRegistrationEmailOtp
} from "../security/registration-email-otp.js";

import {
  encryptRegistrationEmail
} from "../security/registration-email-encryption.js";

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
          key => ![
            "caseId",
            "email",
            "applicantAccessToken"
          ].includes(key)
        ) ||
        typeof body.caseId !== "string" ||
        typeof body.email !== "string" ||
        (
          body.applicantAccessToken !== undefined &&
          typeof body.applicantAccessToken !== "string"
        )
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
        applicantAccessToken: body.applicantAccessToken,
        applicantAccessTokenHmacSecret:
          env.APPLICANT_ACCESS_TOKEN_HMAC_SECRET,
        clientIp,
        keyRing: {
          V1: env.IDENTITY_FINGERPRINT_KEY_V1
        },
        otpHmacSecret: env.REGISTRATION_EMAIL_OTP_HMAC_SECRET,
        rateLimitHmacSecret:
          env.REGISTRATION_EMAIL_OTP_RATE_LIMIT_HMAC_SECRET,
        requestId,

        sendEmail: async ({
          to,
          otp,
          expiresInMinutes,
          challengeId,
          claimId
        }) => {
          if (
            typeof challengeId !== "string" ||
            !challengeId ||
            typeof claimId !== "string" ||
            !claimId
          ) {
            throw new Error(
              "Registration OTP challenge identity is unavailable."
            );
          }

          const encrypted = await encryptRegistrationEmail({
            email: to,
            caseId: body.caseId,
            claimId,
            key: env.REGISTRATION_EMAIL_ENCRYPTION_KEY_V1
          });

          await env.DB.prepare(`
            INSERT OR IGNORE INTO registration_email_contacts (
              contact_id,
              case_id,
              claim_id,
              encryption_algorithm,
              key_version,
              nonce,
              ciphertext
            )
            VALUES (?, ?, ?, ?, ?, ?, ?)
          `).bind(
            crypto.randomUUID(),
            body.caseId,
            claimId,
            encrypted.encryptionAlgorithm,
            encrypted.keyVersion,
            encrypted.nonce,
            encrypted.ciphertext
          ).run();

          await sendRegistrationEmailOtp({
            apiKey: env.BREVO_API_KEY,
            fromEmail: env.BREVO_FROM_EMAIL,
            fromName: env.BREVO_FROM_NAME || "JuhudManager",
            to,
            otp,
            expiresInMinutes
          });
        }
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
          key => ![
            "caseId",
            "otp",
            "applicantAccessToken"
          ].includes(key)
        ) ||
        typeof body.caseId !== "string" ||
        typeof body.otp !== "string" ||
        (
          body.applicantAccessToken !== undefined &&
          typeof body.applicantAccessToken !== "string"
        )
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
        applicantAccessToken: body.applicantAccessToken,
        applicantAccessTokenHmacSecret:
          env.APPLICANT_ACCESS_TOKEN_HMAC_SECRET,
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
