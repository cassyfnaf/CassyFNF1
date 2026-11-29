import test from "node:test";
import assert from "node:assert/strict";
import { getCatalogConfig, getIntegrationStatus, parseItchRss, resolveGameEmbedUrl, CatalogUnavailableError } from "./itchio.mjs";

const feed = `<?xml version="1.0"?>
<rss><channel>
  <item>
    <guid>https://creator.itch.io/fnf-week</guid>
    <plainTitle>Friday Night Week &amp; More</plainTitle>
    <imageurl>https://img.itch.zone/cover.png</imageurl>
    <description><![CDATA[A <b>short</b> FNF description.]]></description>
    <pubDate>Mon, 31 May 2021 06:53:37 GMT</pubDate>
    <updateDate>Wed, 21 Aug 2024 21:28:11 GMT</updateDate>
  </item>
  <item>
    <guid>https://example.com/not-itch</guid>
    <plainTitle>Ignore this entry</plainTitle>
  </item>
</channel></rss>`;

test("parses public itch.io RSS entries and rejects non-itch links", () => {
  const [game] = parseItchRss(feed);
  assert.equal(parseItchRss(feed).length, 1);
  assert.match(game.id, /^[a-f0-9]{20}$/);
  assert.equal(game.sourceGameId, "https://creator.itch.io/fnf-week");
  assert.equal(game.title, "Friday Night Week & More");
  assert.equal(game.description, "A short FNF description.");
  assert.equal(game.thumbnail, "https://img.itch.zone/cover.png");
  assert.equal(game.author, "creator");
  assert.equal(game.releaseDate, "2021-05-31T06:53:37.000Z");
  assert.equal(game.updatedAt, "2024-08-21T21:28:11.000Z");
});

test("requires a configured HTTPS Cloudflare catalog endpoint and token", () => {
  assert.equal(getCatalogConfig({}), null);
  assert.equal(getIntegrationStatus({}).catalog, "unavailable");
  const invalidStatus = getIntegrationStatus({
    ITCH_CATALOG_WORKER_URL: "https://worker.example/",
    ITCH_CATALOG_WORKER_TOKEN: "test-token",
  });
  assert.equal(invalidStatus.catalog, "unavailable");
  assert.match(invalidStatus.message, /\/catalog\.xml/);
  assert.throws(() => getCatalogConfig({
    ITCH_CATALOG_WORKER_URL: "http://worker.example/catalog.xml",
    ITCH_CATALOG_WORKER_TOKEN: "test-token",
  }), CatalogUnavailableError);
  assert.throws(() => getCatalogConfig({
    ITCH_CATALOG_WORKER_URL: "https://worker.example/proxy",
    ITCH_CATALOG_WORKER_TOKEN: "test-token",
  }), CatalogUnavailableError);
  assert.deepEqual(getCatalogConfig({
    ITCH_CATALOG_WORKER_URL: "https://worker.example/catalog.xml",
    ITCH_CATALOG_WORKER_TOKEN: "test-token",
  }), {
    workerUrl: "https://worker.example/catalog.xml",
    token: "test-token",
  });
});

test("resolves a game iframe through the Cloudflare Worker and validates its host", async () => {
  const env = {
    ITCH_CATALOG_WORKER_URL: "https://worker.example/catalog.xml",
    ITCH_CATALOG_WORKER_TOKEN: "test-token",
  };
  let requestUrl;
  const embedUrl = await resolveGameEmbedUrl("https://creator.itch.io/fnf-week", {
    env,
    fetchImpl: async (url, options) => {
      requestUrl = url.toString();
      assert.equal(options.headers.authorization, "Bearer test-token");
      return Response.json({ embedUrl: "https://html-classic.itch.zone/html/123/index.html" });
    },
  });
  assert.equal(requestUrl, "https://worker.example/embed?url=https%3A%2F%2Fcreator.itch.io%2Ffnf-week");
  assert.equal(embedUrl, "https://html-classic.itch.zone/html/123/index.html");

  await assert.rejects(resolveGameEmbedUrl("https://creator.itch.io/fnf-week", {
    env,
    fetchImpl: async () => Response.json({ embedUrl: "https://attacker.example/game.html" }),
  }), /outside itch\.io/);
});
