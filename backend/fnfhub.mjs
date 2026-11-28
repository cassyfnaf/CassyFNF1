const DEFAULT_BASE = "https://mod.fnfhub.net";
const DEFAULT_EMBED = `${DEFAULT_BASE}/games`;

export function getProviderConfig(env = process.env) {
  const baseUrl = env.FNFHUB_BASE_URL || DEFAULT_BASE;
  const embedBaseUrl = env.FNFHUB_EMBED_BASE_URL || DEFAULT_EMBED;
  let base;
  let embed;
  try {
    base = new URL(baseUrl);
    embed = new URL(embedBaseUrl);
  } catch {
    throw new Error("FNFHUB_BASE_URL and FNFHUB_EMBED_BASE_URL must be valid URLs");
  }
  if (base.protocol !== "https:" || base.hostname !== "mod.fnfhub.net" || base.pathname !== "/" || base.search || base.hash) {
    throw new Error("FNFHUB_BASE_URL must be https://mod.fnfhub.net");
  }
  if (embed.protocol !== "https:" || embed.hostname !== "mod.fnfhub.net" || embed.pathname.replace(/\/$/, "") !== "/games" || embed.search || embed.hash) {
    throw new Error("FNFHUB_EMBED_BASE_URL must be the verified https://mod.fnfhub.net/games wrapper");
  }
  return { baseUrl: base.origin, embedBaseUrl: embed.toString().replace(/\/$/, "") };
}

export function createOfficialEmbedUrl(sourceGameId, config = getProviderConfig()) {
  const id = String(sourceGameId);
  if (!/^\d+$/.test(id)) return null;
  return `${config.embedBaseUrl}/${encodeURIComponent(id)}`;
}

export function getIntegrationStatus() {
  return {
    catalog: "awaiting_provider",
    gameplay: "awaiting_catalog",
    message: "FNFHub’s public site exposes no documented catalog API or token protocol. Catalog sync is disabled pending authorized provider access.",
  };
}

export async function synchronizeCatalog() {
  throw new ProviderIntegrationUnavailableError(
    "Catalog synchronization is disabled: FNFHub has not published an authorized API contract or authentication protocol. Request official API access before enabling sync.",
  );
}

export class ProviderIntegrationUnavailableError extends Error {
  constructor(message) {
    super(message);
    this.name = "ProviderIntegrationUnavailableError";
    this.statusCode = 503;
  }
}
