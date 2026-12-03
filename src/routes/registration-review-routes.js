import {
  jsonResponse,
  readJsonObject
} from "../core/http.js";

import {
  reviewRegistration
} from "../security/registration-review.js";

export function registerRegistrationReviewRoutes(router) {
  router.add(
    "POST",
    "/admin/registrations/:caseId/review",
    async ({
      request,
      env,
      requestId,
      params
    }) => {
      const body = await readJsonObject(request);

      const result = await reviewRegistration({
        db: env.DB,
        request,
        sessionTokenHmacSecret: env.SESSION_TOKEN_HMAC_SECRET,
        caseId: params.caseId,
        decision: body.decision,
        reason: body.reason,
        requestId
      });

      return jsonResponse(result, 200);
    }
  );
}
