import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.js";

test("requires its bearer token and rejects paths outside the fixed catalog route", async () => {
  const unauthorized = await worker.fetch(
    new Request("https://rough-king-c1d1.cassyfnaf.workers.dev/catalog.xml"),
    { CASSY_PROXY_TOKEN: "test-token" },
  );
  assert.equal(unauthorized.status, 401);

  const notFound = await worker.fetch(
    new Request("https://rough-king-c1d1.cassyfnaf.workers.dev/example.com"),
    { CASSY_PROXY_TOKEN: "test-token" },
  );
  assert.equal(notFound.status, 404);
});

test("fetches only the fixed itch.io feed for an allowed page and caches it", async () => {
  const previousFetch = globalThis.fetch;
  const previousCaches = globalThis.caches;
  let fetchedUrl;
  let cached = false;
  globalThis.fetch = async (url) => {
    fetchedUrl = new URL(url).toString();
    return new Response("<rss />", { status: 200 });
  };
  globalThis.caches = {
    default: {
      async match() { return undefined; },
      async put() { cached = true; },
    },
  };

  try {
    const response = await worker.fetch(
      new Request("https://rough-king-c1d1.cassyfnaf.workers.dev/catalog.xml?page=2", {
        headers: { authorization: "Bearer test-token" },
      }),
      { CASSY_PROXY_TOKEN: "test-token" },
    );
    assert.equal(response.status, 200);
    assert.equal(fetchedUrl, "https://itch.io/games/tag-fnf.xml?page=2");
    assert.equal(cached, true);

    const invalidPage = await worker.fetch(
      new Request("https://rough-king-c1d1.cassyfnaf.workers.dev/catalog.xml?page=6", {
        headers: { authorization: "Bearer test-token" },
      }),
      { CASSY_PROXY_TOKEN: "test-token" },
    );
    assert.equal(invalidPage.status, 400);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousCaches === undefined) delete globalThis.caches;
    else globalThis.caches = previousCaches;
  }
});

test("resolves only itch.io-hosted web game iframes", async () => {
  const previousFetch = globalThis.fetch;
  const previousCaches = globalThis.caches;
  globalThis.fetch = async (url) => {
    assert.equal(url.toString(), "https://creator.itch.io/fnf-week");
    return new Response('<div data-iframe="&lt;iframe src=&quot;https://html-classic.itch.zone/html/123/index.html&quot;&gt;&lt;/iframe&gt;"></div>', { status: 200 });
  };
  globalThis.caches = {
    default: {
      async match() { return undefined; },
      async put() {},
    },
  };

  try {
    const response = await worker.fetch(
      new Request("https://rough-king-c1d1.cassyfnaf.workers.dev/embed?url=https%3A%2F%2Fcreator.itch.io%2Ffnf-week", {
        headers: { authorization: "Bearer test-token" },
      }),
      { CASSY_PROXY_TOKEN: "test-token" },
    );
    assert.deepEqual(await response.json(), {
      embedUrl: "https://html-classic.itch.zone/html/123/index.html",
    });

    const invalid = await worker.fetch(
      new Request("https://rough-king-c1d1.cassyfnaf.workers.dev/embed?url=https%3A%2F%2Fattacker.example%2Fpage", {
        headers: { authorization: "Bearer test-token" },
      }),
      { CASSY_PROXY_TOKEN: "test-token" },
    );
    assert.equal(invalid.status, 400);
  } finally {
    globalThis.fetch = previousFetch;
    if (previousCaches === undefined) delete globalThis.caches;
    else globalThis.caches = previousCaches;
  }
});
