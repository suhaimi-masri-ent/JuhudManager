
import { AppError } from "../core/errors.js";
import { jsonResponse, readJsonObject } from "../core/http.js";

import {
  requestRegistrationAssistance,
  submitRegistrationAssistanceResponse,
  extendRegistrationAssistance,
  resolveRegistrationAssistance
} from "../security/registration-assistance.js";

function rejectUnknownFields(body, allowed) {
  if (Object.keys(body).some(key => !allowed.includes(key))) {
    throw new AppError(
      "INVALID_ASSISTANCE_REQUEST",
      "Permintaan bantuan mengandungi medan yang tidak dibenarkan.",
      400
    );
  }
}

export function registerRegistrationAssistanceRoutes(router) {
  router.add(
    "POST",
    "/admin/registrations/:caseId/assistance/request",
    async ({ request, env, requestId, params }) => {
      const body = await readJsonObject(request, { maxBytes: 8192 });
      rejectUnknownFields(body, ["message", "waitingPeriodDays"]);

      const result = await requestRegistrationAssistance({
        db: env.DB,
        request,
        sessionTokenHmacSecret: env.SESSION_TOKEN_HMAC_SECRET,
        caseId: params.caseId,
        message: body.message,
        waitingPeriodDays: body.waitingPeriodDays,
        requestId
      });

      return jsonResponse(result);
    }
  );

  router.add(
    "POST",
    "/registration/assistance/:caseId/respond",
    async ({ request, env, requestId, params }) => {
      const body = await readJsonObject(request, { maxBytes: 8192 });
      rejectUnknownFields(body, ["message"]);

      const result = await submitRegistrationAssistanceResponse({
        db: env.DB,
        request,
        journeyAccessHmacSecret:
          env.REGISTRATION_JOURNEY_ACCESS_HMAC_SECRET,
        caseId: params.caseId,
        message: body.message,
        requestId
      });

      return jsonResponse(result);
    }
  );

  router.add(
    "POST",
    "/admin/registrations/:caseId/assistance/extend",
    async ({ request, env, requestId, params }) => {
      const body = await readJsonObject(request, { maxBytes: 4096 });
      rejectUnknownFields(body, ["extensionDays", "reason"]);

      const result = await extendRegistrationAssistance({
        db: env.DB,
        request,
        sessionTokenHmacSecret: env.SESSION_TOKEN_HMAC_SECRET,
        caseId: params.caseId,
        extensionDays: body.extensionDays,
        reason: body.reason,
        requestId
      });

      return jsonResponse(result);
    }
  );

  router.add(
    "POST",
    "/admin/registrations/:caseId/assistance/resolve",
    async ({ request, env, requestId, params }) => {
      const body = await readJsonObject(request, { maxBytes: 4096 });
      rejectUnknownFields(body, ["reason"]);

      const result = await resolveRegistrationAssistance({
        db: env.DB,
        request,
        sessionTokenHmacSecret: env.SESSION_TOKEN_HMAC_SECRET,
        caseId: params.caseId,
        reason: body.reason,
        requestId
      });

      return jsonResponse(result);
    }
  );
}
