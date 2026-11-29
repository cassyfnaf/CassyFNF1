import "dotenv/config";
import compression from "compression";
import express from "express";
import session from "express-session";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { db } from "./database.mjs";
import { CatalogUnavailableError, getIntegrationStatus, resolveGameEmbedUrl, synchronizeCatalog } from "./itchio.mjs";
import { SQLiteSessionStore } from "./session-store.mjs";

const dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const isProduction = process.env.NODE_ENV === "production";
const sessionSecret = process.env.SESSION_SECRET || randomBytes(48).toString("hex");
const adminPassword = process.env.ADMIN_PASSWORD || "";
const adminSalt = randomBytes(16);
const expectedAdminHash = adminPassword ? scryptSync(adminPassword, adminSalt, 64) : null;
const adminEnabled = Boolean(adminPassword && process.env.SESSION_SECRET);

app.set("trust proxy", isProduction ? 1 : false);
app.disable("x-powered-by");
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "https://pagead2.googlesyndication.com", "https://www.googletagservices.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "data:"],
      imgSrc: ["'self'", "data:", "https://img.itch.zone", "https://pagead2.googlesyndication.com"],
      connectSrc: ["'self'", "https://pagead2.googlesyndication.com"],
      frameSrc: ["'self'", "https://*.itch.zone", "https://googleads.g.doubleclick.net"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'self'"],
      upgradeInsecureRequests: isProduction ? [] : null,
    },
  },
}));
app.use(compression());
app.use(express.json({ limit: "20kb" }));
app.use(session({
  name: "cassy.sid",
  secret: sessionSecret,
  store: new SQLiteSessionStore(),
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    maxAge: 1000 * 60 * 60 * 8,
  },
}));

const adminLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Try again later." },
});
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 180,
  standardHeaders: "draft-8",
  legacyHeaders: false,
});
app.use("/api", apiLimiter);
const idSchema = z.string().regex(/^(?:\d{1,20}|[a-f0-9]{20})$/);
const loginSchema = z.object({ password: z.string().min(1).max(256) });
const updateSchema = z.object({
  hidden: z.boolean().optional(),
  featured: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0);
const allowedCategories = new Set([
  "FNF Horror Mods", "FNF Crossover Mods", "FNF Full Weeks", "FNF Character Mods",
  "FNF Story Mods", "FNF Challenge Mods", "FNF Remixes", "Other FNF Mods",
]);

function isAdmin(req, res, next) {
  if (!req.session.isAdmin) return res.status(401).json({ error: "Administrator sign-in required." });
  next();
}

function sameOrigin(req, res, next) {
  const origin = req.get("origin");
  if (origin && origin !== `${req.protocol}://${req.get("host")}`) {
    return res.status(403).json({ error: "Cross-origin request rejected." });
  }
  if (req.get("sec-fetch-site") === "cross-site") {
    return res.status(403).json({ error: "Cross-origin request rejected." });
  }
  next();
}

function bool(value) {
  return value === 1;
}

function parseJsonArray(value) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function safeProviderImage(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && url.hostname === "img.itch.zone") return url.toString();
  } catch {
    return null;
  }
  return null;
}

function safeItchGameUrl(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    const path = url.pathname.split("/").filter(Boolean);
    if (url.protocol === "https:" && (url.hostname === "itch.io" || url.hostname.endsWith(".itch.io")) &&
        path.length === 1 && !url.search && !url.hash) return url.toString();
  } catch {
    return null;
  }
  return null;
}

function toPublicGame(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    thumbnail: safeProviderImage(row.thumbnail),
    banner: safeProviderImage(row.banner),
    author: row.author,
    categories: parseJsonArray(row.categories).filter((category) => allowedCategories.has(category)),
    tags: parseJsonArray(row.tags),
    source: "itch.io",
    sourceGameId: row.source_game_id,
    sourceUrl: safeItchGameUrl(row.source_game_id),
    embedUrl: null,
    playable: false,
    featured: bool(row.featured),
    hidden: bool(row.hidden),
    popularity: row.popularity,
    trendingScore: row.trending_score,
    rating: row.rating,
    releaseDate: row.release_date,
    addedAt: row.added_at,
    updatedAt: row.updated_at,
  };
}

app.get("/api/health", (_req, res) => {
  const integration = getIntegrationStatus();
  res.json({
    status: "ok",
    service: "Cassy FNF",
    integration,
  });
});

app.get("/api/games", (req, res) => {
  const page = Math.max(1, Math.min(100000, Number.parseInt(String(req.query.page ?? "1"), 10) || 1));
  const pageSize = Math.max(1, Math.min(100, Number.parseInt(String(req.query.pageSize ?? "20"), 10) || 20));
  const query = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 120) : "";
  const sort = typeof req.query.sort === "string" ? req.query.sort : "recent";
  const category = typeof req.query.category === "string" ? req.query.category.trim().slice(0, 80) : "";
  const includeHidden = req.query.includeHidden === "1";
  const featuredOnly = req.query.featured === "1";
  if (includeHidden && !req.session.isAdmin) return res.status(403).json({ error: "Administrator access required." });

  const clauses = [];
  const values = [];
  if (!includeHidden) clauses.push("hidden = 0");
  if (featuredOnly) clauses.push("featured = 1");
  if (query) {
    const escaped = query.replace(/[\\%_]/g, "\\$&");
    const pattern = `%${escaped}%`;
    clauses.push("(title LIKE ? ESCAPE '\\' COLLATE NOCASE OR author LIKE ? ESCAPE '\\' COLLATE NOCASE OR description LIKE ? ESCAPE '\\' COLLATE NOCASE OR tags LIKE ? ESCAPE '\\' COLLATE NOCASE OR categories LIKE ? ESCAPE '\\' COLLATE NOCASE)");
    values.push(pattern, pattern, pattern, pattern, pattern);
  }
  if (category) {
    const escaped = category.replace(/[\\%_]/g, "\\$&");
    clauses.push("categories LIKE ? ESCAPE '\\' COLLATE NOCASE");
    values.push(`%\"${escaped}\"%`);
  }
  if (req.query.ids) {
    const ids = String(req.query.ids).split(",").filter((id) => idSchema.safeParse(id).success).slice(0, 100);
    if (!ids.length) return res.json({ items: [], total: 0, page, pageSize });
    clauses.push(`id IN (${ids.map(() => "?").join(",")})`);
    values.push(...ids);
  }
  const orderBy = sort === "title" ? "title COLLATE NOCASE ASC" :
    sort === "rating" ? "rating DESC, added_at DESC" :
    sort === "trending" ? "trending_score DESC, added_at DESC" :
    sort === "popular" ? "popularity DESC, added_at DESC" : "added_at DESC";
  if (sort === "popular") clauses.push("popularity IS NOT NULL");
  if (sort === "trending") clauses.push("trending_score IS NOT NULL");
  if (sort === "rating") clauses.push("rating IS NOT NULL");
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const count = db.prepare(`SELECT COUNT(*) AS total FROM games ${where}`).get(...values).total;
  const rows = db.prepare(`SELECT * FROM games ${where} ORDER BY ${orderBy} LIMIT ? OFFSET ?`).all(...values, pageSize, (page - 1) * pageSize);
  res.json({ items: rows.map(toPublicGame), total: count, page, pageSize });
});

app.get("/api/catalog-meta", (req, res) => {
  const rows = db.prepare("SELECT categories FROM games WHERE hidden = 0").all();
  const categories = [...new Set(rows.flatMap((row) => parseJsonArray(row.categories)).filter((category) => allowedCategories.has(category)))].sort();
  const hasRatings = Boolean(db.prepare("SELECT EXISTS(SELECT 1 FROM games WHERE hidden = 0 AND rating IS NOT NULL) AS available").get().available);
  res.json({ categories, hasRatings });
});

app.get("/api/games/:id", async (req, res) => {
  const parsedId = idSchema.safeParse(req.params.id);
  if (!parsedId.success) return res.status(400).json({ error: "Invalid game ID." });
  const row = db.prepare("SELECT * FROM games WHERE id = ? AND hidden = 0").get(parsedId.data);
  if (!row) return res.status(404).json({ error: "FNF mod not found in the synchronized catalog." });
  const game = toPublicGame(row);
  const embedUrl = game.sourceUrl ? await resolveGameEmbedUrl(game.sourceUrl) : null;
  res.json({ ...game, embedUrl, playable: Boolean(embedUrl) });
});

app.get("/api/admin/status", (req, res) => {
  const integration = getIntegrationStatus();
  const counts = db.prepare("SELECT COUNT(*) AS total, SUM(playable) AS playable, SUM(hidden) AS hidden FROM games").get();
  const lastSync = db.prepare("SELECT value FROM app_meta WHERE key = 'last_sync_at'").get()?.value ?? null;
  res.json({
    authenticated: Boolean(req.session.isAdmin),
    enabled: adminEnabled,
    gameCount: counts.total,
    playableCount: counts.playable || 0,
    hiddenCount: counts.hidden || 0,
    lastSyncAt: lastSync,
    syncStatus: integration.catalog === "available" ? "Ready — itch.io via Cloudflare Worker" : "Unavailable — configure the Cloudflare Worker",
    integrationMessage: integration.message,
  });
});

app.post("/api/admin/login", adminLimiter, sameOrigin, async (req, res, next) => {
  if (!adminEnabled || !expectedAdminHash) return res.status(503).json({ error: "Admin authentication is not configured for this deployment." });
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter the administrator password." });
  const attempt = scryptSync(parsed.data.password, adminSalt, 64);
  if (!timingSafeEqual(attempt, expectedAdminHash)) return res.status(401).json({ error: "Incorrect administrator password." });
  req.session.regenerate((error) => {
    if (error) return next(error);
    req.session.isAdmin = true;
    req.session.save((saveError) => {
      if (saveError) return next(saveError);
      res.json({ authenticated: true });
    });
  });
});

app.post("/api/admin/logout", sameOrigin, isAdmin, (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie("cassy.sid", { httpOnly: true, sameSite: "lax", secure: isProduction });
    res.json({ authenticated: false });
  });
});

app.post("/api/admin/sync", sameOrigin, isAdmin, async (_req, res, next) => {
  try {
    await synchronizeCatalog();
    res.json({ message: "Catalog synchronized." });
  } catch (error) {
    if (error instanceof CatalogUnavailableError) return res.status(error.statusCode).json({ error: error.message });
    next(error);
  }
});

app.patch("/api/admin/games/:id", sameOrigin, isAdmin, (req, res) => {
  const parsedId = idSchema.safeParse(req.params.id);
  const changes = updateSchema.safeParse(req.body);
  if (!parsedId.success || !changes.success) return res.status(400).json({ error: "Invalid game update." });
  const row = db.prepare("SELECT * FROM games WHERE id = ?").get(parsedId.data);
  if (!row) return res.status(404).json({ error: "FNF mod not found." });
  const assignments = [];
  const values = [];
  if (changes.data.hidden !== undefined) { assignments.push("hidden = ?"); values.push(Number(changes.data.hidden)); }
  if (changes.data.featured !== undefined) { assignments.push("featured = ?"); values.push(Number(changes.data.featured)); }
  values.push(parsedId.data);
  db.prepare(`UPDATE games SET ${assignments.join(", ")} WHERE id = ?`).run(...values);
  res.json(toPublicGame(db.prepare("SELECT * FROM games WHERE id = ?").get(parsedId.data)));
});

if (isProduction) {
  const clientPath = path.resolve(dirname, "../dist");
  app.use(express.static(clientPath, { index: false, maxAge: "1h" }));
  app.get("/{*path}", (req, res, next) => {
    if (req.path.startsWith("/api/")) return next();
    res.sendFile(path.join(clientPath, "index.html"), (error) => error && next(error));
  });
}

app.use((error, _req, res, _next) => {
  if (res.headersSent) return;
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599 ? error.status : 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status === 400 ? "Invalid request body." : status === 413 ? "Request body is too large." : "An unexpected server error occurred." });
});

const port = Number.parseInt(process.env.PORT || "3000", 10);
app.listen(port, "0.0.0.0", () => {
  console.log(`Cassy FNF listening on 0.0.0.0:${port}`);
  if (!adminEnabled) console.warn("Admin disabled: configure ADMIN_PASSWORD and SESSION_SECRET.");
});
