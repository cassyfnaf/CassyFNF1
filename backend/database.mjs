import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

const filename = process.env.DATABASE_PATH || "./data/cassy.sqlite";
fs.mkdirSync(path.dirname(path.resolve(filename)), { recursive: true });

export const db = new Database(filename);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    source_game_id TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    description TEXT,
    thumbnail TEXT,
    banner TEXT,
    author TEXT,
    categories TEXT NOT NULL DEFAULT '[]',
    tags TEXT NOT NULL DEFAULT '[]',
    popularity REAL,
    trending_score REAL,
    rating REAL,
    release_date TEXT,
    playable INTEGER NOT NULL DEFAULT 0,
    featured INTEGER NOT NULL DEFAULT 0,
    hidden INTEGER NOT NULL DEFAULT 0,
    added_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS games_title_idx ON games(title COLLATE NOCASE);
  CREATE INDEX IF NOT EXISTS games_added_idx ON games(added_at DESC);
  CREATE INDEX IF NOT EXISTS games_popularity_idx ON games(popularity DESC);
  CREATE INDEX IF NOT EXISTS games_visibility_idx ON games(hidden, featured);
  CREATE TABLE IF NOT EXISTS app_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

const gameColumns = new Set(db.pragma("table_info(games)").map((column) => column.name));
if (!gameColumns.has("trending_score")) db.exec("ALTER TABLE games ADD COLUMN trending_score REAL");
db.exec("CREATE INDEX IF NOT EXISTS games_trending_idx ON games(trending_score DESC)");
