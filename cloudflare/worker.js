const ITCH_FEED = "https://itch.io/games/tag-fnf.xml";
const MAX_PAGE = 5;
const CACHE_SECONDS = 600;
const MAX_PROJECT_BYTES = 2_000_000;

function isAuthorized(request, expectedToken) {
  const supplied = request.headers.get("authorization") || "";
  const expected = `Bearer ${expectedToken}`;
  if (supplied.length !== expected.length) return false;
  let difference = 0;
  for (let index = 0; index < expected.length; index += 1) {
    difference |= supplied.charCodeAt(index) ^ expected.charCodeAt(index);
  }
  return difference === 0;
}

function jsonResponse(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function decodeHtml(value) {
  return value.replace(/&(?:quot|amp|lt|gt|#x([0-9a-f]+)|#(\d+));/gi, (entity, hex, decimal) => {
    if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
    if (decimal) return String.fromCodePoint(Number.parseInt(decimal, 10));
    return { "&quot;": '"', "&amp;": "&", "&lt;": "<", "&gt;": ">" }[entity.toLowerCase()] || entity;
  });
}

function getAllowedProjectUrl(value) {
  try {
    const url = new URL(value);
    const path = url.pathname.split("/").filter(Boolean);
    if (url.protocol !== "https:" || !(url.hostname === "itch.io" || url.hostname.endsWith(".itch.io")) ||
        path.length !== 1 || url.username || url.password || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}

function getAllowedGameEmbedUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname.endsWith(".itch.zone") || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function extractGameEmbedUrl(html) {
  const attributes = [...html.matchAll(/data-iframe="([^"]*)"/gi)];
  for (const [, attribute] of attributes) {
    const decoded = decodeHtml(attribute);
    const src = /<iframe\b[^>]*\bsrc=["']([^"']+)["']/i.exec(decoded)?.[1];
    const embedUrl = src && getAllowedGameEmbedUrl(src);
    if (embedUrl) return embedUrl;
  }
  return null;
}

export default {
  async fetch(request, env) {
    if (request.method !== "GET") return jsonResponse({ error: "Method not allowed." }, 405);

    const url = new URL(request.url);
    if (url.pathname !== "/catalog.xml" && url.pathname !== "/embed") return jsonResponse({ error: "Not found." }, 404);
    if (!env.CASSY_PROXY_TOKEN || !isAuthorized(request, env.CASSY_PROXY_TOKEN)) {
      return jsonResponse({ error: "Unauthorized." }, 401);
    }

    if (url.pathname === "/embed") {
      const projectUrl = getAllowedProjectUrl(url.searchParams.get("url") || "");
      if (!projectUrl) return jsonResponse({ error: "Invalid itch.io project URL." }, 400);
      const cacheKey = new Request(`https://cache.invalid/embed?url=${encodeURIComponent(projectUrl.toString())}`);
      const cached = await caches.default.match(cacheKey);
      if (cached) return cached;

      let upstream;
      try {
        upstream = await fetch(projectUrl, {
          headers: { accept: "text/html" },
          signal: AbortSignal.timeout(10000),
        });
      } catch {
        return jsonResponse({ error: "Could not reach the itch.io project page." }, 502);
      }
      if (!upstream.ok) return jsonResponse({ error: `itch.io returned HTTP ${upstream.status}.` }, 502);
      const html = await upstream.text();
      if (html.length > MAX_PROJECT_BYTES) return jsonResponse({ error: "The itch.io project page is too large." }, 502);

      const response = jsonResponse({ embedUrl: extractGameEmbedUrl(html) }, 200);
      response.headers.set("cache-control", `public, max-age=${CACHE_SECONDS}`);
      await caches.default.put(cacheKey, response.clone());
      return response;
    }

    const pageValue = url.searchParams.get("page") || "1";
    if (!/^[1-5]$/.test(pageValue) || Number(pageValue) > MAX_PAGE) {
      return jsonResponse({ error: "Invalid page." }, 400);
    }

    const upstreamUrl = new URL(ITCH_FEED);
    upstreamUrl.searchParams.set("page", pageValue);
    const cacheKey = new Request(upstreamUrl.toString(), { method: "GET" });
    const cached = await caches.default.match(cacheKey);
    if (cached) return cached;

    let upstream;
    try {
      upstream = await fetch(upstreamUrl, {
        headers: { accept: "application/rss+xml, application/xml;q=0.9" },
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      return jsonResponse({ error: "Could not reach the itch.io catalog." }, 502);
    }
    if (!upstream.ok) return jsonResponse({ error: `itch.io returned HTTP ${upstream.status}.` }, 502);

    const body = await upstream.text();
    if (body.length > 2_000_000) return jsonResponse({ error: "The catalog response is too large." }, 502);

    const response = new Response(body, {
      headers: {
        "content-type": "application/rss+xml; charset=utf-8",
        "cache-control": `public, max-age=${CACHE_SECONDS}`,
      },
    });
    await caches.default.put(cacheKey, response.clone());
    return response;
  },
};
