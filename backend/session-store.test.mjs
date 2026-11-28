import test from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_PATH = ":memory:";
const { SQLiteSessionStore } = await import("./session-store.mjs");

function call(store, method, ...args) {
  return new Promise((resolve, reject) => {
    store[method](...args, (error, value) => error ? reject(error) : resolve(value));
  });
}

test("persists, reads, and destroys administrator sessions", async () => {
  const store = new SQLiteSessionStore();
  const session = { isAdmin: true, cookie: { expires: new Date(Date.now() + 60_000).toISOString() } };
  await call(store, "set", "admin-session", session);
  assert.deepEqual(await call(store, "get", "admin-session"), session);
  await call(store, "destroy", "admin-session");
  assert.equal(await call(store, "get", "admin-session"), null);
});

test("ignores expired sessions", async () => {
  const store = new SQLiteSessionStore();
  await call(store, "set", "expired-session", { isAdmin: true, cookie: { expires: new Date(0).toISOString() } });
  assert.equal(await call(store, "get", "expired-session"), null);
});
