import { createHash } from "node:crypto";
import { db } from "./database.mjs";

const MAX_PAGES = 5;
const MAX_FEED_BYTES = 2_000_000;

function decodeXml(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|apos|quot|lt|gt);/gi, (entity, code) => {
    if (code[0] === "#") {
      const number = code[1].toLowerCase() === "x" ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
      return Number.isInteger(number) && number >= 0 && number <= 0x10ffff ? String.fromCodePoint(number) : entity;
    }
    return { amp: "&", apos: "'", quot: '"', lt: "<", gt: ">" }[code.toLowerCase()] ?? entity;
  });
}

function xmlField(item, name) {
  const match = new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, "i").exec(item);
  if (!match) return "";
  const value = match[1].replace(/^<!\[CDATA\[([\s\S]*)\]\]>$/, "$1");
  return decodeXml(value.trim());
}

function parseItchUrl(value) {
  try {
    const url = new URL(value);
    const hostname = url.hostname.toLowerCase();
    const path = url.pathname.split("/").filter(Boolean);
    if (url.protocol !== "https:" || !(hostname === "itch.io" || hostname.endsWith(".itch.io")) ||
        path.length !== 1 || url.search || url.hash) return null;
    return url;
  } catch {
    return null;
  }
}

function parseItchImageUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && url.hostname === "img.itch.zone") return url;
  } catch {
    return null;
  }
  return null;
}

function cleanDescription(value) {
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 4000);
}

function parseDate(value) {
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

export function parseItchRss(xml) {
  const items = [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)];
  const seen = new Set();
  const games = [];

  for (const [, item] of items) {
    const sourceUrl = xmlField(item, "link") || xmlField(item, "guid");
    const parsedUrl = parseItchUrl(sourceUrl);
    const title = xmlField(item, "plainTitle") || xmlField(item, "title");
    if (!parsedUrl || !title || seen.has(parsedUrl.toString())) continue;

    const imageUrl = xmlField(item, "imageurl");
    const parsedImage = parseItchImageUrl(imageUrl);
    const description = cleanDescription(xmlField(item, "description"));
    const username = parsedUrl.hostname === "itch.io" ? "itch.io" : parsedUrl.hostname.slice(0, -".itch.io".length);
    const publishedAt = parseDate(xmlField(item, "pubDate"));
    const updatedAt = parseDate(xmlField(item, "updateDate")) || publishedAt;
    const id = createHash("sha256").update(parsedUrl.toString()).digest("hex").slice(0, 20);

    seen.add(parsedUrl.toString());
    games.push({
      id,
      sourceGameId: parsedUrl.toString(),
      title: title.slice(0, 300),
      description: description || null,
      thumbnail: parsedImage?.hostname === "img.itch.zone" ? parsedImage.toString() : null,
      author: username,
      categories: ["Other FNF Mods"],
      tags: ["Friday Night Funkin'"],
      popularity: null,
      trendingScore: null,
      rating: null,
      releaseDate: publishedAt,
      addedAt: publishedAt,
      updatedAt,
    });
  }

  return games;
}

export function getCatalogConfig(env = process.env) {
  const workerUrl = env.ITCH_CATALOG_WORKER_URL || "";
  const token = env.ITCH_CATALOG_WORKER_TOKEN || "";
  if (!workerUrl && !token) return null;
  if (!workerUrl || !token) throw new CatalogUnavailableError("Set both ITCH_CATALOG_WORKER_URL and ITCH_CATALOG_WORKER_TOKEN.");

  let url;
  try {
    url = new URL(workerUrl);
  } catch {
    throw new CatalogUnavailableError("ITCH_CATALOG_WORKER_URL must be a valid HTTPS URL.");
  }
  if (url.protocol !== "https:" || url.pathname !== "/catalog.xml" || url.search || url.hash) {
    throw new CatalogUnavailableError("ITCH_CATALOG_WORKER_URL must be an HTTPS Cloudflare Worker /catalog.xml URL.");
  }
  return { workerUrl: url.toString(), token };
}

export function getIntegrationStatus(env = process.env) {
  let configured;
  try {
    configured = Boolean(getCatalogConfig(env));
  } catch (error) {
    if (!(error instanceof CatalogUnavailableError)) throw error;
    return {
      catalog: "unavailable",
      gameplay: "external",
      message: error.message,
    };
  }
  return {
    catalog: configured ? "available" : "unavailable",
    gameplay: "external",
    message: configured
      ? "The itch.io FNF catalog is available through Cloudflare. Web games play in an embedded frame when available; other projects open on itch.io."
      : "Configure the Cloudflare Worker URL and token to enable the itch.io FNF catalog.",
  };
}

export async function synchronizeCatalog({ env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const config = getCatalogConfig(env);
  if (!config) throw new CatalogUnavailableError("Configure the Cloudflare Worker URL and token before syncing.");

  const gamesByUrl = new Map();
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const url = new URL(config.workerUrl);
    url.searchParams.set("page", String(page));
    const response = await fetchImpl(url, {
      headers: { authorization: `Bearer ${config.token}`, accept: "application/rss+xml, application/xml" },
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error(`Cloudflare catalog Worker returned HTTP ${response.status}.`);
    const xml = await response.text();
    if (Buffer.byteLength(xml, "utf8") > MAX_FEED_BYTES) throw new Error("Cloudflare catalog response exceeded the size limit.");
    const pageGames = parseItchRss(xml);
    for (const game of pageGames) gamesByUrl.set(game.sourceGameId, game);
    if (pageGames.length === 0) break;
  }

  const games = [...gamesByUrl.values()];
  if (games.length === 0) throw new Error("The itch.io RSS feed did not contain any valid FNF game entries.");

  const syncedAt = new Date().toISOString();
  const upsert = db.prepare(`
    INSERT INTO games (
      id, source_game_id, title, description, thumbnail, author, categories, tags,
      popularity, trending_score, rating, release_date, playable, added_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
    ON CONFLICT(source_game_id) DO UPDATE SET
      id = excluded.id,
      title = excluded.title,
      description = excluded.description,
      thumbnail = excluded.thumbnail,
      author = excluded.author,
      categories = excluded.categories,
      tags = excluded.tags,
      release_date = excluded.release_date,
      updated_at = excluded.updated_at
  `);
  const deleteGame = db.prepare("DELETE FROM games WHERE id = ?");
  const existingGames = db.prepare("SELECT id, source_game_id FROM games").all();
  const saveSyncTime = db.prepare("INSERT INTO app_meta (key, value) VALUES ('last_sync_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value");

  db.transaction(() => {
    for (const row of existingGames) {
      if (!parseItchUrl(row.source_game_id)) deleteGame.run(row.id);
    }
    for (const game of games) {
      upsert.run(
        game.id, game.sourceGameId, game.title, game.description, game.thumbnail, game.author,
        JSON.stringify(game.categories), JSON.stringify(game.tags), game.popularity, game.trendingScore,
        game.rating, game.releaseDate, game.addedAt || syncedAt, syncedAt,
      );
    }
    saveSyncTime.run(syncedAt);
  })();

  return { count: games.length, syncedAt };
}

export async function resolveGameEmbedUrl(projectUrl, { env = process.env, fetchImpl = globalThis.fetch } = {}) {
  const config = getCatalogConfig(env);
  if (!config) return null;
  if (!parseItchUrl(projectUrl)) throw new Error("Cannot resolve an embed for an invalid itch.io project URL.");

  const url = new URL(config.workerUrl);
  url.pathname = "/embed";
  url.searchParams.set("url", projectUrl);
  const response = await fetchImpl(url, {
    headers: { authorization: `Bearer ${config.token}`, accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`Cloudflare embed resolver returned HTTP ${response.status}.`);
  const result = await response.json();
  if (result.embedUrl === null) return null;
  if (typeof result.embedUrl !== "string") throw new Error("Cloudflare embed resolver returned an invalid response.");

  let embedUrl;
  try {
    embedUrl = new URL(result.embedUrl);
  } catch {
    throw new Error("Cloudflare embed resolver returned an invalid URL.");
  }
  if (embedUrl.protocol !== "https:" || !embedUrl.hostname.endsWith(".itch.zone") || embedUrl.username || embedUrl.password) {
    throw new Error("Cloudflare embed resolver returned a URL outside itch.io's game hosting domain.");
  }
  return embedUrl.toString();
}

export class CatalogUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.name = "CatalogUnavailableError";
    this.statusCode = 503;
  }
}
