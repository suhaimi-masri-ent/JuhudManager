import { AppError } from "./core/errors.js";
import { jsonResponse } from "./core/http.js";
import { createRouter } from "./core/router.js";
import { registerPasswordResetRoutes } from "./routes/password-reset-routes.js";
import { registerAuthRoutes } from "./routes/auth-routes.js";
import { registerAdminAuthorizationRoutes } from "./routes/admin-authorization-routes.js";
import { registerAdminRoleManagementRoutes } from "./routes/admin-role-management-routes.js";
import {
  registerRegistrationIdentityVerificationRoutes
} from "./routes/registration-identity-verification-routes.js";
import {
  registerRegistrationReviewRoutes
} from "./routes/registration-review-routes.js";
import {
  registerRegistrationEmailOtpRoutes
} from "./routes/registration-email-otp-routes.js";
import {
  registerAccountActivationRoutes
} from "./routes/account-activation-routes.js";
import {
  registerRegistrationWizardRoutes
} from "./routes/registration-wizard-routes.js";
import {
  registerRegistrationAssistanceRoutes
} from "./routes/registration-assistance-routes.js";
import {
  registerRegistrationCreationRoutes
} from "./routes/registration-creation-routes.js";
import {
  registerRegistrationNotificationRoutes,
  runRegistrationNotificationDelivery
} from "./routes/registration-notification-routes.js";


const router = createRouter();

router.add("GET", "/health", async ({ env }) => {
  try {
    if (!env.DB) throw new Error("D1 binding is unavailable.");
    await env.DB.prepare("SELECT 1 AS connection_test").first();

    return jsonResponse({
      status: "ok",
      service: "juhudmanager-new-core-api",
      environment: env.APP_ENV || "development",
      database: "connected"
    });
  } catch {
    return jsonResponse({
      status: "degraded",
      service: "juhudmanager-new-core-api",
      environment: env.APP_ENV || "development",
      database: "unavailable"
    }, 503);
  }
});

registerPasswordResetRoutes(router);
registerAuthRoutes(router);
registerAdminAuthorizationRoutes(router);
registerAdminRoleManagementRoutes(router);
registerRegistrationIdentityVerificationRoutes(router);
registerRegistrationReviewRoutes(router);
registerRegistrationEmailOtpRoutes(router);
registerAccountActivationRoutes(router);
registerRegistrationWizardRoutes(router);
registerRegistrationAssistanceRoutes(router);
registerRegistrationCreationRoutes(router);
registerRegistrationNotificationRoutes(router);

const ALLOWED_METHODS = ["GET", "POST", "PATCH", "OPTIONS"];
const ALLOWED_HEADERS = [
  "content-type",
  "authorization",
  "idempotency-key"
];

function getCorsHeaders(request, env) {
  const origin = request.headers.get("Origin");
  const allowedOrigin = env.ALLOWED_ORIGIN;

  if (origin && (!allowedOrigin || origin !== allowedOrigin)) {
    throw new AppError("ORIGIN_NOT_ALLOWED", "Origin not allowed.", 403);
  }

  const headers = { Vary: "Origin" };

  if (origin && allowedOrigin) {
    headers["Access-Control-Allow-Origin"] = allowedOrigin;
  }

  return headers;
}

function handlePreflight(request, corsHeaders) {
  const requestedMethod = request.headers.get("Access-Control-Request-Method");

  if (
    requestedMethod &&
    !ALLOWED_METHODS.includes(requestedMethod.toUpperCase())
  ) {
    throw new AppError(
      "CORS_METHOD_NOT_ALLOWED",
      "Requested method is not allowed.",
      403
    );
  }

  const requestedHeaders = (
    request.headers.get("Access-Control-Request-Headers") || ""
  )
    .split(",")
    .map(value => value.trim().toLowerCase())
    .filter(Boolean);

  if (requestedHeaders.some(header => !ALLOWED_HEADERS.includes(header))) {
    throw new AppError(
      "CORS_HEADERS_NOT_ALLOWED",
      "Requested headers are not allowed.",
      403
    );
  }

  return new Response(null, {
    status: 204,
    headers: {
      ...corsHeaders,
      "Access-Control-Allow-Methods": ALLOWED_METHODS.join(", "),
      "Access-Control-Allow-Headers": ALLOWED_HEADERS.join(", "),
      "Access-Control-Max-Age": "600"
    }
  });
}

function errorResponse(error, requestId, headers = {}) {
  if (error instanceof AppError) {
    return jsonResponse({
      error: {
        code: error.code,
        message: error.expose
          ? error.message
          : "Internal server error.",
        requestId
      }
    }, error.status, headers);
  }

  console.error("Unhandled request error", {
    requestId,
    message: error instanceof Error
      ? error.message
      : "Unknown error"
  });

  return jsonResponse({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "Internal server error.",
      requestId
    }
  }, 500, headers);
}

export default {
  async fetch(request, env) {
    const requestId = crypto.randomUUID();
    let corsHeaders = {};

    try {
      corsHeaders = getCorsHeaders(request, env);

      if (request.method === "OPTIONS") {
        return handlePreflight(request, corsHeaders);
      }

      const result = await router.dispatch(
        request,
        { env, requestId }
      );

      if (result === null) {
        return jsonResponse({
          error: {
            code: "NOT_FOUND",
            message: "Route not found.",
            requestId
          }
        }, 404, corsHeaders);
      }

      if (result?.methodNotAllowed) {
        return jsonResponse({
          error: {
            code: "METHOD_NOT_ALLOWED",
            message: "Method not allowed.",
            requestId
          }
        }, 405, {
          ...corsHeaders,
          Allow: result.allow.join(", ")
        });
      }

      if (!(result instanceof Response)) {
        throw new Error("Route handler must return a Response.");
      }

      const headers = new Headers(result.headers);

      for (const [key, value] of Object.entries(corsHeaders)) {
        headers.set(key, value);
      }

      headers.set("X-Request-Id", requestId);

      return new Response(result.body, {
        status: result.status,
        statusText: result.statusText,
        headers
      });
    } catch (error) {
      return errorResponse(error, requestId, corsHeaders);
    }
  },

  async scheduled(controller, env) {
    try {
      const result =
        await runRegistrationNotificationDelivery(env);

      console.log("Scheduled notification delivery completed", {
        cron: controller.cron,
        scheduledTime: controller.scheduledTime,
        ...result
      });
    } catch (error) {
      console.error("Scheduled notification delivery failed", {
        cron: controller.cron,
        scheduledTime: controller.scheduledTime,
        message: error instanceof Error
          ? error.message
          : "Unknown error"
      });
    }
  }
};
