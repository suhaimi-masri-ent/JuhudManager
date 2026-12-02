function json(data, status = 200, headers = {}) {
  const responseHeaders = new Headers(headers);

  responseHeaders.set(
    "Content-Type",
    "application/json; charset=utf-8"
  );

  responseHeaders.set("Cache-Control", "no-store");

  return new Response(JSON.stringify(data), {
    status,
    headers: responseHeaders
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    const allowedOrigin = env.ALLOWED_ORIGIN;

    if (origin && allowedOrigin && origin !== allowedOrigin) {
      return json({ error: "Origin not allowed." }, 403);
    }

    const corsHeaders = {};

    if (origin && allowedOrigin && origin === allowedOrigin) {
      corsHeaders["Access-Control-Allow-Origin"] = allowedOrigin;
      corsHeaders["Vary"] = "Origin";
      corsHeaders["Access-Control-Allow-Methods"] =
        "GET, POST, PATCH, OPTIONS";
      corsHeaders["Access-Control-Allow-Headers"] =
        "Content-Type, Authorization";
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders
      });
    }

    if (url.pathname === "/health" && request.method === "GET") {
      return json({
        status: "ok",
        service: "juhudmanager-new-core-api",
        environment: env.APP_ENV || "development",
        database: "not_configured"
      }, 200, corsHeaders);
    }

    return json({
      error: "Not found."
    }, 404, corsHeaders);
  }
};
