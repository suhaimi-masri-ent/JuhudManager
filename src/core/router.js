function matchPath(pattern, pathname) {
  const expected = pattern.split("/").filter(Boolean);
  const actual = pathname.split("/").filter(Boolean);

  if (expected.length !== actual.length) {
    return null;
  }

  const params = {};

  for (let i = 0; i < expected.length; i += 1) {
    const part = expected[i];

    if (part.startsWith(":")) {
      try {
        params[part.slice(1)] = decodeURIComponent(actual[i]);
      } catch {
        return null;
      }
    } else if (part !== actual[i]) {
      return null;
    }
  }

  return params;
}

export function createRouter() {
  const routes = [];

  function add(method, path, handler) {
    const normalizedMethod = method.toUpperCase();

    if (!path.startsWith("/") || typeof handler !== "function") {
      throw new TypeError("Invalid route definition.");
    }

    if (
      routes.some(route =>
        route.method === normalizedMethod &&
        route.path === path
      )
    ) {
      throw new Error(`Duplicate route: ${normalizedMethod} ${path}`);
    }

    routes.push({
      method: normalizedMethod,
      path,
      handler
    });

    return this;
  }

  async function dispatch(request, context) {
    const url = new URL(request.url);
    const pathMatches = [];

    for (const route of routes) {
      const params = matchPath(route.path, url.pathname);

      if (params !== null) {
        pathMatches.push({ route, params });
      }
    }

    if (pathMatches.length === 0) {
      return null;
    }

    const matched = pathMatches.find(
      item => item.route.method === request.method.toUpperCase()
    );

    if (!matched) {
      return {
        methodNotAllowed: true,
        allow: [...new Set(pathMatches.map(item => item.route.method))]
      };
    }

    return matched.route.handler({
      ...context,
      request,
      params: matched.params
    });
  }

  return { add, dispatch };
}
