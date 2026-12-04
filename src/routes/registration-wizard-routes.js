
import { jsonResponse } from "../core/http.js";
import {
  getRegistrationWizard
} from "../security/registration-wizard.js";

export function registerRegistrationWizardRoutes(router) {
  router.add(
    "GET",
    "/registration/wizard/:caseId",
    async ({ request, env, params }) => {
      const result = await getRegistrationWizard({
        db: env.DB,
        request,
        caseId: params.caseId,
        journeyAccessHmacSecret:
          env.REGISTRATION_JOURNEY_ACCESS_HMAC_SECRET,
        sessionTokenHmacSecret: env.SESSION_TOKEN_HMAC_SECRET
      });

      return jsonResponse(result);
    }
  );
}
