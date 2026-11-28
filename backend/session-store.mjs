import session from "express-session";
import { db } from "./database.mjs";

db.exec(`
  CREATE TABLE IF NOT EXISTS admin_sessions (
    sid TEXT PRIMARY KEY,
    session_json TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS admin_sessions_expiry_idx ON admin_sessions(expires_at);
`);

const selectSession = db.prepare("SELECT session_json, expires_at FROM admin_sessions WHERE sid = ?");
const saveSession = db.prepare(`
  INSERT INTO admin_sessions (sid, session_json, expires_at) VALUES (?, ?, ?)
  ON CONFLICT(sid) DO UPDATE SET session_json = excluded.session_json, expires_at = excluded.expires_at
`);
const deleteSession = db.prepare("DELETE FROM admin_sessions WHERE sid = ?");
const deleteExpired = db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?");
const updateExpiry = db.prepare("UPDATE admin_sessions SET expires_at = ? WHERE sid = ?");

function expiryOf(value) {
  const expiry = value.cookie?.expires ? new Date(value.cookie.expires).getTime() : Date.now() + (value.cookie?.maxAge ?? 8 * 60 * 60 * 1000);
  return Number.isFinite(expiry) ? expiry : Date.now() + 8 * 60 * 60 * 1000;
}

export class SQLiteSessionStore extends session.Store {
  get(sid, callback) {
    try {
      const row = selectSession.get(sid);
      if (!row) return callback(null, null);
      if (row.expires_at <= Date.now()) {
        deleteSession.run(sid);
        return callback(null, null);
      }
      callback(null, JSON.parse(row.session_json));
    } catch (error) {
      callback(error);
    }
  }

  set(sid, value, callback = () => {}) {
    try {
      saveSession.run(sid, JSON.stringify(value), expiryOf(value));
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  touch(sid, value, callback = () => {}) {
    try {
      updateExpiry.run(expiryOf(value), sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  destroy(sid, callback = () => {}) {
    try {
      deleteSession.run(sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }
}

deleteExpired.run(Date.now());
const cleanupTimer = setInterval(() => deleteExpired.run(Date.now()), 60 * 60 * 1000);
cleanupTimer.unref();
