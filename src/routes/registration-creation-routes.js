
import { AppError } from "../core/errors.js";
import { jsonResponse, readJsonObject } from "../core/http.js";
import { createRegistration } from "../security/registration-creation.js";

export function registerRegistrationCreationRoutes(router) {
  router.add(
    "POST",
    "/registration/create",
    async ({ request, env, requestId }) => {
      const body = await readJsonObject(request, {
        maxBytes: 2048
      });

      if (
        Object.keys(body).some(
          key => !["registrationMethod", "issuingCountryCode"].includes(key)
        ) ||
        typeof body.registrationMethod !== "string"
      ) {
        throw new AppError(
          "INVALID_REGISTRATION_CREATION_REQUEST",
          "Maklumat pendaftaran tidak sah.",
          400
        );
      }

      const clientIp = request.headers.get("CF-Connecting-IP");
      const idempotencyKey = request.headers.get("Idempotency-Key");

      if (!clientIp) {
        throw new AppError(
          "TRUSTED_CLIENT_IP_UNAVAILABLE",
          "Permintaan tidak dapat diproses buat masa ini.",
          503
        );
      }

      const result = await createRegistration({
        db: env.DB,
        registrationMethod: body.registrationMethod,
        issuingCountryCode: body.issuingCountryCode,
        clientIp,
        idempotencyKey,
        rateLimitHmacSecret:
          env.REGISTRATION_CREATION_RATE_LIMIT_HMAC_SECRET,
        applicantAccessTokenHmacSecret:
          env.APPLICANT_ACCESS_TOKEN_HMAC_SECRET,
        requestId
      });

      return jsonResponse(result, 201);
    }
  );
}
