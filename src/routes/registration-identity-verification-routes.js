import {
  jsonResponse,
  readJsonObject
} from "../core/http.js";

import {
  verifyMethodBIdentity
} from "../security/registration-identity-verification.js";

export function registerRegistrationIdentityVerificationRoutes(router) {
  router.add(
    "POST",
    "/admin/registrations/:caseId/verify-identity",
    async ({
      request,
      env,
      requestId,
      params
    }) => {
      const body = await readJsonObject(request, {
        maxBytes: 4096
      });

      const result = await verifyMethodBIdentity({
        db: env.DB,
        request,
        sessionTokenHmacSecret:
          env.SESSION_TOKEN_HMAC_SECRET,
        identityFingerprintHmacSecret:
          env.IDENTITY_FINGERPRINT_HMAC_SECRET,
        identityType: body.identityType,
        documentNumber: body.documentNumber,
        caseId: params.caseId,
        requestId
      });

      return jsonResponse(result, 200);
    }
  );
}
