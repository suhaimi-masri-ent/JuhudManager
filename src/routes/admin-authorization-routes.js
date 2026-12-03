import { jsonResponse } from "../core/http.js";
import { bootstrapFirstSuperAdmin } from "../security/admin-authorization.js";

export function registerAdminAuthorizationRoutes(router) {
  router.add("POST", "/admin/bootstrap/super-admin", async ({
    request,
    env,
    requestId
  }) => {
    const result = await bootstrapFirstSuperAdmin({
      db: env.DB,
      request,
      sessionTokenHmacSecret: env.SESSION_TOKEN_HMAC_SECRET,
      designatedOwnerUserId: env.SUPER_ADMIN_BOOTSTRAP_USER_ID,
      requestId
    });

    return jsonResponse(result, 201);
  });
}
