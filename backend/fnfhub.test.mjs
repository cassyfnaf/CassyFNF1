import test from "node:test";
import assert from "node:assert/strict";
import { createOfficialEmbedUrl, getIntegrationStatus, getProviderConfig, synchronizeCatalog, ProviderIntegrationUnavailableError } from "./fnfhub.mjs";

test("builds a game URL only for numeric source IDs on the verified provider wrapper", () => {
  const config = getProviderConfig({
    FNFHUB_BASE_URL: "https://mod.fnfhub.net",
    FNFHUB_EMBED_BASE_URL: "https://mod.fnfhub.net/games",
  });
  assert.equal(createOfficialEmbedUrl("24928", config), "https://mod.fnfhub.net/games/24928");
  assert.equal(createOfficialEmbedUrl("https://attacker.example", config), null);
});

test("rejects unapproved wrapper hosts and paths", () => {
  assert.throws(() => getProviderConfig({
    FNFHUB_BASE_URL: "https://mod.fnfhub.net",
    FNFHUB_EMBED_BASE_URL: "https://attacker.example/games",
  }), /verified/);
  assert.throws(() => getProviderConfig({
    FNFHUB_BASE_URL: "https://mod.fnfhub.net",
    FNFHUB_EMBED_BASE_URL: "https://mod.fnfhub.net/anything",
  }), /verified/);
});

test("keeps catalog sync disabled until an authorized API contract is available", async () => {
  assert.equal(getIntegrationStatus().catalog, "awaiting_provider");
  await assert.rejects(synchronizeCatalog(), ProviderIntegrationUnavailableError);
});
