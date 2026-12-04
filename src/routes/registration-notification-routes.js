
import { AppError } from "../core/errors.js";
import { jsonResponse } from "../core/http.js";

import {
  processRegistrationNotificationBatch
} from "../security/registration-notification-delivery.js";

import {
  sendRegistrationDecisionEmail
} from "../email/registration-notifications.js";

function equalSecret(left, right) {
  if (typeof left !== "string" || typeof right !== "string") {
    return false;
  }

  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);

  if (a.length !== b.length) return false;

  let difference = 0;

  for (let index = 0; index < a.length; index += 1) {
    difference |= a[index] ^ b[index];
  }

  return difference === 0;
}

function validateBrevoConfiguration(env) {
  const apiKey = env.BREVO_API_KEY;
  const fromEmail = env.BREVO_FROM_EMAIL;

  if (
    typeof apiKey !== "string" ||
    !apiKey.trim() ||
    typeof fromEmail !== "string" ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fromEmail)
  ) {
    throw new AppError(
      "NOTIFICATION_EMAIL_CONFIGURATION_INVALID",
      "Konfigurasi penghantaran e-mel tidak tersedia.",
      503
    );
  }
}

export async function runRegistrationNotificationDelivery(env) {
  validateBrevoConfiguration(env);

  return processRegistrationNotificationBatch({
    db: env.DB,
    encryptionKey: env.REGISTRATION_EMAIL_ENCRYPTION_KEY_V1,
    limit: 10,
    sendEmail: async ({
      notificationId,
      to,
      notificationType,
      reason,
      permittedNextActions
    }) => sendRegistrationDecisionEmail({
      apiKey: env.BREVO_API_KEY,
      fromEmail: env.BREVO_FROM_EMAIL,
      fromName: env.BREVO_FROM_NAME || "JuhudManager",
      to,
      notificationId,
      notificationType,
      reason,
      permittedNextActions
    })
  });
}

export function registerRegistrationNotificationRoutes(router) {
  router.add(
    "POST",
    "/internal/notifications/deliver",
    async ({ request, env }) => {
      const authorization =
        request.headers.get("Authorization") || "";

      const suppliedSecret = authorization.startsWith("Bearer ")
        ? authorization.slice(7)
        : "";

      const expectedSecret =
        env.REGISTRATION_NOTIFICATION_SERVICE_SECRET;

      if (
        typeof expectedSecret !== "string" ||
        new TextEncoder().encode(expectedSecret).byteLength < 32
      ) {
        throw new AppError(
          "NOTIFICATION_SERVICE_CONFIGURATION_INVALID",
          "Konfigurasi perkhidmatan notifikasi tidak tersedia.",
          503
        );
      }

      if (!equalSecret(suppliedSecret, expectedSecret)) {
        throw new AppError(
          "NOTIFICATION_SERVICE_UNAUTHORIZED",
          "Akses perkhidmatan notifikasi tidak dibenarkan.",
          401
        );
      }

      validateBrevoConfiguration(env);

      const result = await processRegistrationNotificationBatch({
        db: env.DB,
        encryptionKey: env.REGISTRATION_EMAIL_ENCRYPTION_KEY_V1,
        limit: 10,
        sendEmail: async ({
          notificationId,
          to,
          notificationType,
          reason,
          permittedNextActions
        }) => sendRegistrationDecisionEmail({
          apiKey: env.BREVO_API_KEY,
          fromEmail: env.BREVO_FROM_EMAIL,
          fromName: env.BREVO_FROM_NAME || "JuhudManager",
          to,
          notificationId,
          notificationType,
          reason,
          permittedNextActions
        })
      });

      return jsonResponse(result);
    }
  );
}
