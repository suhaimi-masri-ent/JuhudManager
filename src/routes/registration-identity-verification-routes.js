import { jsonResponse } from "../core/http.js";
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
      const result = await verifyMethodBIdentity({
        db: env.DB,
        request,
        sessionTokenHmacSecret: env.SESSION_TOKEN_HMAC_SECRET,
        caseId: params.caseId,
        requestId
      });

      return jsonResponse(result, 200);
    }
  );
}
