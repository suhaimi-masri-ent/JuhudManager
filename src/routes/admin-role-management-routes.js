import {
  jsonResponse,
  readJsonObject
} from "../core/http.js";

import {
  grantCountryAdmin,
  revokeCountryAdmin
} from "../security/admin-role-management.js";

export function registerAdminRoleManagementRoutes(router) {
  router.add("POST", "/admin/roles/admin", async ({
    request,
    env,
    requestId
  }) => {
    const body = await readJsonObject(request);

    const result = await grantCountryAdmin({
      db: env.DB,
      request,
      sessionTokenHmacSecret: env.SESSION_TOKEN_HMAC_SECRET,
      targetUserId: body.targetUserId,
      countryCode: body.countryCode,
      reason: body.reason,
      requestId
    });

    return jsonResponse(result, 201);
  });

  router.add(
    "POST",
    "/admin/roles/:assignmentId/revoke",
    async ({
      request,
      env,
      requestId,
      params
    }) => {
      const body = await readJsonObject(request);

      const result = await revokeCountryAdmin({
        db: env.DB,
        request,
        sessionTokenHmacSecret: env.SESSION_TOKEN_HMAC_SECRET,
        assignmentId: params.assignmentId,
        reason: body.reason,
        requestId
      });

      return jsonResponse(result, 200);
    }
  );
}
