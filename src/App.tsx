import { Component, useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, AudioLines, ChevronRight,
  CircleAlert, Gamepad2, Heart, Info, LogOut, Maximize, Menu, Play,
  RefreshCw, Search, ShieldCheck, Sparkles, X,
} from "lucide-react";
import { Link, NavLink, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api } from "./api";
import { I18nProvider, useI18n, type Language } from "./i18n";
import type { AdminStatus, Game, Health, PageResult } from "./types";

const RECENT_KEY = "cassy-recent";
const FAVORITES_KEY = "cassy-favorites";
const PAGE_SIZE = 20;

function readIds(key: string): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function readRecentIds(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    if (!Array.isArray(stored)) return [];
    if (stored.length && typeof stored[0] === "object" && stored[0] !== null) {
      return stored
        .filter((entry): entry is { id: string; playedAt: string } =>
          Boolean(entry) && typeof entry === "object" && typeof entry.id === "string" && typeof entry.playedAt === "string",
        )
        .sort((a, b) => Date.parse(b.playedAt) - Date.parse(a.playedAt))
        .map((entry) => entry.id);
    }
    return stored.filter((id): id is string => typeof id === "string");
  } catch {
    return [];
  }
}

function rememberRecentlyPlayed(id: string) {
  let entries: { id: string; playedAt: string }[] = [];
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]");
    if (Array.isArray(stored)) {
      entries = stored.flatMap((entry): { id: string; playedAt: string }[] => {
        if (typeof entry === "string") return [{ id: entry, playedAt: "" }];
        if (entry && typeof entry === "object" && typeof entry.id === "string" && typeof entry.playedAt === "string") return [{ id: entry.id, playedAt: entry.playedAt }];
        return [];
      });
    }
  } catch {
    entries = [];
  }
  const recent = entries.filter((entry) => entry.id !== id).slice(0, 29);
  localStorage.setItem(RECENT_KEY, JSON.stringify([{ id, playedAt: new Date().toISOString() }, ...recent]));
}

function App() {
  return <ErrorBoundary><I18nProvider><AppContent /></I18nProvider></ErrorBoundary>;
}

class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error) {
    console.error("Cassy FNF interface error", error);
  }

  render() {
    if (this.state.failed) return <main className="page-content"><EmptyState title="Something went wrong" description="Refresh the page to try again." icon={<CircleAlert />} /></main>;
    return this.props.children;
  }
}

function AppContent() {
  const { t, language, setLanguage } = useI18n();
  const navigate = useNavigate();
  const [favorites, setFavorites] = useState<string[]>(readIds(FAVORITES_KEY));
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState("");

  useEffect(() => {
    api.health().then(setHealth).catch((reason: unknown) => setHealthError(reason instanceof Error ? reason.message : "Health check failed."));
  }, []);
  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        navigate("/search");
      }
    };
    document.addEventListener("keydown", onShortcut);
    return () => document.removeEventListener("keydown", onShortcut);
  }, [navigate]);

  const toggleFavorite = useCallback((id: string) => {
    setFavorites((current) => {
      const next = current.includes(id) ? current.filter((saved) => saved !== id) : [id, ...current];
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  const nav = [
    { to: "/", key: "home", end: true },
    { to: "/games", key: "games" },
    { to: "/trending", key: "trending" },
    { to: "/popular", key: "popular" },
    { to: "/new", key: "new" },
  ];

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="header-inner">
          <Link className="brand" to="/" aria-label="Cassy FNF home">
            <span className="brand-mark"><AudioLines /></span><span>CASSY <em>FNF</em></span>
          </Link>
          <nav className="desktop-nav" aria-label="Main navigation">
            {nav.map((item) => <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>{t(item.key)}</NavLink>)}
          </nav>
          <div className="header-actions">
            <Link to="/search" className="search-trigger" aria-label={t("search")}><Search /><span>{t("search")}</span><kbd>⌘ K</kbd></Link>
            <Link to="/favorites" className="icon-button" aria-label={t("favorites")} title={t("favorites")}><Heart />{favorites.length > 0 && <span className="favorite-count">{favorites.length}</span>}</Link>
            <select className="lang-select" aria-label={t("language")} value={language} onChange={(event) => setLanguage(event.target.value as Language)}>
              <option value="en">EN</option><option value="tr">TR</option>
            </select>
            <MobileMenu items={nav} />
          </div>
        </div>
      </header>
      <main className="page-content">
        <Routes>
          <Route path="/" element={<Home health={health} healthError={healthError} favorites={favorites} onToggleFavorite={toggleFavorite} />} />
          <Route path="/games" element={<Catalog title={t("allMods")} sort="recent" favorites={favorites} onToggleFavorite={toggleFavorite} />} />
          <Route path="/trending" element={<Catalog title={t("trending")} sort="trending" favorites={favorites} onToggleFavorite={toggleFavorite} />} />
          <Route path="/popular" element={<Catalog title={t("popular")} sort="popular" favorites={favorites} onToggleFavorite={toggleFavorite} />} />
          <Route path="/new" element={<Catalog title={t("new")} sort="recent" favorites={favorites} onToggleFavorite={toggleFavorite} />} />
          <Route path="/search" element={<SearchPage favorites={favorites} onToggleFavorite={toggleFavorite} />} />
          <Route path="/favorites" element={<SavedPage ids={favorites} favorites={favorites} onToggleFavorite={toggleFavorite} mode="favorites" />} />
          <Route path="/recently-played" element={<SavedPage ids={readRecentIds()} favorites={favorites} onToggleFavorite={toggleFavorite} mode="recent" />} />
          <Route path="/game/:id" element={<GamePage favorites={favorites} onToggleFavorite={toggleFavorite} />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/about" element={<LegalPage title={t("about")} kind="about" />} />
          <Route path="/contact" element={<LegalPage title={t("contact")} kind="contact" />} />
          <Route path="/privacy-policy" element={<LegalPage title={t("privacy")} kind="privacy" />} />
          <Route path="/cookie-policy" element={<LegalPage title={t("cookies")} kind="cookies" />} />
          <Route path="/disclaimer" element={<LegalPage title={t("disclaimer")} kind="disclaimer" />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      <Footer />
    </div>
  );
}

function MobileMenu({ items }: { items: { to: string; key: string; end?: boolean }[] }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const location = useLocation();
  useEffect(() => setOpen(false), [location.pathname]);
  return (
    <>
      <button className="menu-toggle" onClick={() => setOpen((value) => !value)} aria-label="Toggle navigation" aria-expanded={open}>
        {open ? <X size={18} /> : <Menu size={18} />}
      </button>
      <nav className={`mobile-nav${open ? " open" : ""}`} aria-label="Mobile navigation">
        {items.map((item) => <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>{t(item.key)}</NavLink>)}
        <NavLink to="/recently-played" className={({ isActive }) => `nav-link${isActive ? " active" : ""}`}>{t("recentlyPlayed")}</NavLink>
      </nav>
    </>
  );
}

function Home({ health, healthError, favorites, onToggleFavorite }: { health: Health | null; healthError: string; favorites: string[]; onToggleFavorite: (id: string) => void }) {
  const { t } = useI18n();
  const [games, setGames] = useState<Game[]>([]);
  const [featuredGames, setFeaturedGames] = useState<Game[]>([]);
  const [popularGames, setPopularGames] = useState<Game[]>([]);
  const [trendingGames, setTrendingGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    Promise.all([
      api.games({ pageSize: 5, sort: "recent" }),
      api.games({ pageSize: 5, sort: "recent", featured: 1 }),
      api.games({ pageSize: 5, sort: "popular" }),
      api.games({ pageSize: 5, sort: "trending" }),
    ]).then(([recent, featured, popular, trending]) => {
      setGames(recent.items);
      setFeaturedGames(featured.items);
      setPopularGames(popular.items);
      setTrendingGames(trending.items);
    }).catch((reason: unknown) => setLoadError(reason instanceof Error ? reason.message : t("loadError"))).finally(() => setLoading(false));
  }, []);
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="status-dot" /> The mod playground</div>
          <h1>{t("integrationTitle").split(" ").slice(0, -1).join(" ")} <span>{t("integrationTitle").split(" ").slice(-1)}</span></h1>
          <p>{t("integrationCopy")}</p>
          <div className="hero-actions">
            <Link to="/games" className="button-primary"><Gamepad2 />{t("explore")}<ArrowRight /></Link>
            <Link to="/trending" className="button-secondary"><Sparkles />{t("trending")}</Link>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="art-card"><div className="art-circle" /><div className="art-line" /><div className="art-tag">FIND YOUR RHYTHM</div></div>
          <div className="float-arrow"><ArrowDown /></div>
        </div>
      </section>
      <AdSlot position="home-top" />
      <div className="integration-note">
        <Info />
        <div><strong>{healthError || health?.integration.message || t("catalogWaiting")}</strong><p>{t("catalogDetails")}</p></div>
      </div>
      {featuredGames.length > 0 && <GameSection title={t("featured")} games={featuredGames} favorites={favorites} onToggleFavorite={onToggleFavorite} />}
      {trendingGames.length > 0 && <GameSection title={t("trending")} games={trendingGames} favorites={favorites} onToggleFavorite={onToggleFavorite} />}
      {popularGames.length > 0 && <GameSection title={t("popular")} games={popularGames} favorites={favorites} onToggleFavorite={onToggleFavorite} />}
      <section className="section">
        <div className="section-heading"><div><h2>{t("new")}</h2><p>{t("source")}</p></div><Link className="text-link" to="/new">{t("viewAll")}<ArrowRight /></Link></div>
        {loading ? <LoadingState /> : loadError ? <ErrorState message={loadError} /> : games.length ? <GameGrid games={games.slice(0, 5)} favorites={favorites} onToggleFavorite={onToggleFavorite} /> : <EmptyState title={t("noGames")} description={t("noGamesDescription")} />}
      </section>
      <AdSlot position="home-mid" />
    </>
  );
}

function GameSection({ title, games, favorites, onToggleFavorite }: { title: string; games: Game[]; favorites: string[]; onToggleFavorite: (id: string) => void }) {
  const { t } = useI18n();
  return <section className="section"><div className="section-heading"><h2>{title}</h2><Link className="text-link" to="/games">{t("viewAll")}<ArrowRight /></Link></div><GameGrid games={games} favorites={favorites} onToggleFavorite={onToggleFavorite} /></section>;
}

function Catalog({ title, sort, favorites, onToggleFavorite }: { title: string; sort: string; favorites: string[]; onToggleFavorite: (id: string) => void }) {
  const { t } = useI18n();
  const [page, setPage] = useState(1);
  const [order, setOrder] = useState(sort);
  const [meta, setMeta] = useState<{ categories: string[]; hasRatings: boolean } | null>(null);
  const [category, setCategory] = useState("");
  const [result, setResult] = useState<PageResult<Game> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    setLoading(true);
    setError("");
    Promise.all([
      api.games({ page, pageSize: PAGE_SIZE, sort: order, category }),
      api.catalogMeta(),
    ]).then(([catalog, catalogMeta]) => {
      setResult(catalog);
      setMeta(catalogMeta);
    }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : t("loadError"))).finally(() => setLoading(false));
  }, [page, order, category]);
  return (
    <>
      <div className="page-top"><div><h1 className="page-title">{title}</h1><p>{t("source")}</p></div><span className="catalog-status"><i />{t("catalogWaiting")}</span></div>
      <div className="catalog-toolbar"><span className="catalog-status"><Gamepad2 />{result?.total ?? "—"} FNF mods</span><div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <select className="sort-select" aria-label="Filter by FNF category" value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }}>
          <option value="">{t("allCategories")}</option>
          {meta?.categories.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
        <select className="sort-select" aria-label="Sort mods" value={order} onChange={(event) => { setOrder(event.target.value); setPage(1); }}>
          <option value="recent">{t("sortRecent")}</option><option value="title">{t("sortTitle")}</option><option value="trending">{t("trending")}</option><option value="popular">{t("sortPopular")}</option>{meta?.hasRatings && <option value="rating">{t("rating")}</option>}
        </select>
      </div></div>
      {loading ? <LoadingState /> : error ? <ErrorState message={error} /> : result?.items.length ? <GameGrid games={result.items} favorites={favorites} onToggleFavorite={onToggleFavorite} /> : <EmptyState title={t("noGames")} description={t("noGamesDescription")} />}
      {result && result.total > PAGE_SIZE && <Pagination current={page} total={Math.ceil(result.total / PAGE_SIZE)} onChange={setPage} />}
    </>
  );
}

function SearchPage({ favorites, onToggleFavorite }: { favorites: string[]; onToggleFavorite: (id: string) => void }) {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const [input, setInput] = useState(params.get("q") ?? "");
  const [result, setResult] = useState<PageResult<Game> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const timer = window.setTimeout(() => setParams(input ? { q: input } : {}, { replace: true }), 250);
    return () => window.clearTimeout(timer);
  }, [input, setParams]);
  useEffect(() => {
    const query = params.get("q") ?? "";
    if (!query.trim()) { setResult(null); setError(""); return; }
    setLoading(true);
    setError("");
    const timer = window.setTimeout(() => {
      api.games({ q: query, pageSize: PAGE_SIZE, sort: "recent" }).then(setResult).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : t("loadError"))).finally(() => setLoading(false));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [params]);
  return (
    <>
      <div className="page-top"><div><h1 className="page-title">{t("searchTitle")}</h1><p>{t("source")}</p></div></div>
      <div className="search-box"><Search /><input autoFocus value={input} onChange={(event) => setInput(event.target.value)} placeholder={t("searchHint")} aria-label={t("searchHint")} />{input && <button type="button" className="clear-search" onClick={() => setInput("")} aria-label="Clear search"><X size={14} /></button>}</div>
      <section className="section" style={{ marginTop: 24 }}>
        {loading ? <LoadingState /> : error ? <ErrorState message={error} /> : result ? result.items.length ? <><div className="section-heading"><h2>{t("results")} <span style={{ color: "var(--muted)", fontSize: 12 }}>({result.total})</span></h2></div><GameGrid games={result.items} favorites={favorites} onToggleFavorite={onToggleFavorite} /></> : <EmptyState title={t("noResults")} description={t("noGamesDescription")} /> : <EmptyState title={t("searchTitle")} description={t("searchHint")} icon={<Search />} />}
      </section>
    </>
  );
}

function SavedPage({ ids, favorites, onToggleFavorite, mode }: { ids: string[]; favorites: string[]; onToggleFavorite: (id: string) => void; mode: "favorites" | "recent" }) {
  const { t } = useI18n();
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(ids.length > 0);
  const [error, setError] = useState("");
  const title = mode === "favorites" ? t("favorites") : t("recentlyPlayed");
  useEffect(() => {
    if (!ids.length) { setGames([]); setLoading(false); setError(""); return; }
    setLoading(true);
    setError("");
    api.games({ ids: ids.join(","), pageSize: 100 }).then((result) => {
      const byId = new Map(result.items.map((game) => [game.id, game]));
      setGames(ids.map((id) => byId.get(id)).filter((game): game is Game => Boolean(game)));
    }).catch((reason: unknown) => setError(reason instanceof Error ? reason.message : t("loadError"))).finally(() => setLoading(false));
  }, [ids.join(",")]);
  return <><div className="page-top"><div><h1 className="page-title">{title}</h1></div></div>{loading ? <LoadingState /> : error ? <ErrorState message={error} /> : games.length ? <GameGrid games={games} favorites={favorites} onToggleFavorite={onToggleFavorite} /> : <EmptyState title={mode === "favorites" ? t("noFavorites") : t("noRecent")} description={t("noGamesDescription")} icon={mode === "favorites" ? <Heart /> : <Gamepad2 />} />}</>;
}

function GamePage({ favorites, onToggleFavorite }: { favorites: string[]; onToggleFavorite: (id: string) => void }) {
  const { t } = useI18n();
  const { id = "" } = useParams();
  const [game, setGame] = useState<Game | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [frameLoaded, setFrameLoaded] = useState(false);
  const [frameFailed, setFrameFailed] = useState(false);
  const [playerActionError, setPlayerActionError] = useState("");
  useEffect(() => {
    setLoading(true); setPlaying(false); setFrameLoaded(false); setFrameFailed(false); setPlayerActionError("");
    setError("");
    api.game(id).then(setGame).catch((reason: unknown) => {
      setGame(null);
      setError(reason instanceof Error ? reason.message : t("loadError"));
    }).finally(() => setLoading(false));
  }, [id]);
  const start = () => {
    if (!game?.playable || !game.embedUrl) return;
    setPlaying(true);
    setFrameLoaded(false);
    setFrameFailed(false);
    setPlayerActionError("");
    rememberRecentlyPlayed(game.id);
  };
  const reload = () => { setFrameLoaded(false); setFrameFailed(false); setPlayerActionError(""); setPlaying(false); window.setTimeout(() => setPlaying(true), 30); };
  const fullscreen = async () => {
    const frame = document.querySelector<HTMLIFrameElement>(".player-frame iframe");
    try {
      if (frame?.requestFullscreen) await frame.requestFullscreen();
      else if (frame?.parentElement?.requestFullscreen) await frame.parentElement.requestFullscreen();
      else setPlayerActionError(t("fullscreenUnavailable"));
    } catch (reason) {
      setPlayerActionError(reason instanceof Error ? reason.message : t("fullscreenUnavailable"));
    }
  };
  if (loading) return <LoadingState />;
  if (!game) return error ? <ErrorState message={error} /> : <EmptyState title={t("noGames")} description={t("noGamesDescription")} icon={<CircleAlert />} />;
  return (
    <>
      <div className="detail-layout">
        <section className="detail-panel">
          <div className="breadcrumb"><Link to="/games">{t("games")}</Link><ChevronRight />{game.title}</div>
          <div className="detail-heading">
            <div className="detail-thumb">{game.thumbnail && <img src={game.thumbnail} alt="" />}</div>
            <div><h1 className="detail-title">{game.title}</h1><div className="detail-meta"><span className="meta-chip">{game.source}</span>{game.author && <span className="meta-chip">by {game.author}</span>}{game.categories.map((category) => <span className="meta-chip" key={category}>{category}</span>)}</div></div>
          </div>
          {game.description && <p className="detail-description">{game.description}</p>}
          {game.tags.length > 0 && <div className="sidebar-tags">{game.tags.map((tag) => <span className="meta-chip" key={tag}>{tag}</span>)}</div>}
          <div className="detail-actions" style={{ marginTop: 18 }}>
            {game.playable && game.embedUrl
              ? <button className="button-primary" onClick={start}><Play fill="currentColor" />{t("startPlaying")}</button>
              : game.sourceUrl
                ? <a className="button-primary" href={game.sourceUrl} target="_blank" rel="noopener noreferrer"><ArrowUpRight />{t("openOnItch")}</a>
                : <button className="button-primary" disabled>{t("details")}</button>}
            {game.playable && game.sourceUrl && <a className="button-secondary" href={game.sourceUrl} target="_blank" rel="noopener noreferrer"><ArrowUpRight />{t("openOnItch")}</a>}
            <button className={`button-secondary${favorites.includes(game.id) ? " saved" : ""}`} onClick={() => onToggleFavorite(game.id)}><Heart />{favorites.includes(game.id) ? t("unfavorite") : t("favorite")}</button>
          </div>
          {playing && game.embedUrl && <div className="player-wrap">
            <div className="player-head"><h2>{game.title}</h2><div className="player-controls">
              <button className="icon-button" onClick={reload} title={t("retry")} aria-label={t("retry")}><RefreshCw /></button>
              <button className="icon-button" onClick={() => void fullscreen()} title={t("fullscreen")} aria-label={t("fullscreen")}><Maximize /></button>
            </div></div>
            <div className="player-frame">
              {!frameLoaded && !frameFailed && <div className="player-loading"><div style={{ textAlign: "center" }}><div className="spinner" />{t("loadingGame")}</div></div>}
              {frameFailed ? <div className="player-loading"><div><CircleAlert style={{ margin: "0 auto 10px" }} />{t("playerError")}<br /><button className="text-link" onClick={start}>{t("retry")}</button></div></div> :
                <iframe title={game.title} src={game.embedUrl} allow="autoplay; fullscreen; picture-in-picture; cross-origin-isolated" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" onLoad={() => setFrameLoaded(true)} onError={() => setFrameFailed(true)} />}
            </div>
            {playerActionError && <p className="error-text" role="alert">{playerActionError}</p>}
            <p className="player-note">{t("embedNote")}</p>
          </div>}
          <AdSlot position="detail" />
        </section>
        <aside className="detail-sidebar">
          <div className="sidebar-panel"><h3>{t("source")}</h3><p>{t("sourcePageInfo")}</p></div>
          <div className="sidebar-panel"><h3>{t("similar")}</h3><p>{t("similarDescription")}</p></div>
          <AdSlot position="sidebar" />
        </aside>
      </div>
    </>
  );
}

function GameGrid({ games, favorites, onToggleFavorite }: { games: Game[]; favorites: string[]; onToggleFavorite: (id: string) => void }) {
  return <div className="game-grid">{games.map((game) => <GameCard key={game.id} game={game} favorite={favorites.includes(game.id)} onToggleFavorite={() => onToggleFavorite(game.id)} />)}</div>;
}

function GameCard({ game, favorite, onToggleFavorite }: { game: Game; favorite: boolean; onToggleFavorite: () => void }) {
  const { t } = useI18n();
  return (
    <article className="game-card">
      <Link to={`/game/${encodeURIComponent(game.id)}`} className="game-art" aria-label={game.title}>
        {game.thumbnail ? <img src={game.thumbnail} alt="" loading="lazy" decoding="async" /> : <span className="game-art-placeholder"><AudioLines /></span>}
        {game.featured && <span className="card-badge">{t("featured")}</span>}
      </Link>
      <button className={`card-favorite${favorite ? " saved" : ""}`} onClick={onToggleFavorite} aria-label={favorite ? t("unfavorite") : t("favorite")} title={favorite ? t("unfavorite") : t("favorite")}><Heart /></button>
      <div className="game-card-info">
        <Link className="game-card-title" to={`/game/${encodeURIComponent(game.id)}`}>{game.title}</Link>
        <div className="game-card-author">{game.author ? `by ${game.author}` : "\u00a0"}</div>
        <Link className="card-play" to={`/game/${encodeURIComponent(game.id)}`}><Play fill="currentColor" />{game.playable ? t("play") : t("details")}<ArrowUpRight /></Link>
      </div>
    </article>
  );
}

function EmptyState({ title, description, icon = <Gamepad2 /> }: { title: string; description: string; icon?: ReactNode }) {
  return <div className="empty-state">{icon}<strong>{title}</strong><p>{description}</p></div>;
}

function ErrorState({ message }: { message: string }) {
  const { t } = useI18n();
  return <div className="empty-state"><CircleAlert /><strong>{t("loadError")}</strong><p>{message}</p><button className="button-secondary" style={{ marginTop: 14 }} onClick={() => window.location.reload()}>{t("retry")}</button></div>;
}

function LoadingState() {
  const { t } = useI18n();
  return <div className="empty-state"><div><div className="spinner" />{t("loading")}</div></div>;
}

function Pagination({ current, total, onChange }: { current: number; total: number; onChange: (page: number) => void }) {
  return <div className="pagination">
    <button disabled={current === 1} onClick={() => onChange(current - 1)} aria-label="Previous page"><ArrowLeft size={14} /></button>
    {Array.from({ length: total }, (_, index) => index + 1).slice(Math.max(0, current - 3), current + 2).map((page) => <button key={page} className={page === current ? "active" : ""} onClick={() => onChange(page)}>{page}</button>)}
    <button disabled={current === total} onClick={() => onChange(current + 1)} aria-label="Next page"><ArrowRight size={14} /></button>
  </div>;
}

function AdminPage() {
  const { t } = useI18n();
  const [status, setStatus] = useState<AdminStatus | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [games, setGames] = useState<Game[]>([]);
  const refresh = useCallback(async () => {
    try {
      const current = await api.adminStatus();
      setStatus(current);
      if (current.authenticated) setGames((await api.games({ pageSize: 100, includeHidden: 1 })).items);
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("loginError")); }
  }, [t]);
  useEffect(() => { void refresh(); }, [refresh]);
  const signIn = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try { await api.login(password); setPassword(""); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : t("loginError")); }
    finally { setBusy(false); }
  };
  const triggerSync = async () => {
    setBusy(true); setError("");
    try { await api.sync(); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : t("syncDisabled")); }
    finally { setBusy(false); }
  };
  const toggle = async (game: Game, field: "hidden" | "featured") => {
    try {
      const updated = await api.updateGame(game.id, { [field]: !game[field] });
      setGames((current) => current.map((item) => item.id === game.id ? updated : item));
    } catch (reason) { setError(reason instanceof Error ? reason.message : t("loadError")); }
  };
  const signOut = async () => {
    try { await api.logout(); await refresh(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : t("loadError")); }
  };
  if (!status) return <div className="admin-wrap">{error ? <ErrorState message={error} /> : <LoadingState />}</div>;
  if (!status.enabled) return <div className="admin-wrap"><EmptyState title={t("admin")} description={t("adminDisabled")} icon={<ShieldCheck />} /></div>;
  if (!status.authenticated) return <form className="login-panel" onSubmit={signIn}>
    <h1>{t("admin")}</h1><label htmlFor="admin-password">{t("password")}</label>
    <input id="admin-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
    {error && <p className="error-text">{error}</p>}
    <button className="button-primary" type="submit" disabled={busy}>{t("signIn")}</button>
  </form>;
  return <div className="admin-wrap">
    <div className="admin-header"><div><h1 className="page-title">{t("adminTitle")}</h1><p style={{ color: "var(--muted)", fontSize: 11 }}>{t("adminDescription")}</p></div><button className="button-secondary" onClick={signOut}><LogOut size={14} />{t("logout")}</button></div>
    <div className="admin-stats">
      <Stat label={t("totalMods")} value={status.gameCount} /><Stat label={t("hidden")} value={status.hiddenCount} /><Stat label={t("lastSync")} value={status.lastSyncAt ? new Date(status.lastSyncAt).toLocaleDateString() : "—"} />
    </div>
    <section className="admin-box"><h2>{t("integration")}</h2><p>{status.integrationMessage}</p><p><strong>Status:</strong> {status.syncStatus}</p>
      <button className="button-primary" onClick={triggerSync} disabled={busy}><RefreshCw size={14} />{busy ? t("syncing") : t("syncNow")}</button>{error && <p className="error-text">{error}</p>}
    </section>
    <section className="admin-box"><h2>itch.io catalog</h2>{games.length === 0 ? <p>{t("noGamesDescription")}</p> : games.map((game) => <div className="admin-game-row" key={game.id}>
      {game.thumbnail && <img src={game.thumbnail} alt="" loading="lazy" />}
      <div><strong>{game.title}</strong><small>{game.author} · {game.source}</small></div>
      <button onClick={() => void toggle(game, "featured")}>{game.featured ? "Unfeature" : t("feature")}</button>
      <button onClick={() => void toggle(game, "hidden")}>{game.hidden ? t("show") : t("hide")}</button>
    </div>)}</section>
  </div>;
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return <div className="stat-card"><span>{label}</span><strong>{value}</strong></div>;
}

function LegalPage({ title, kind }: { title: string; kind: "about" | "contact" | "privacy" | "cookies" | "disclaimer" }) {
  const copy: Record<typeof kind, ReactNode> = {
    about: <><p>Cassy FNF is an independent discovery experience for Friday Night Funkin' projects listed on itch.io. Catalog metadata comes from itch.io's public FNF tag feed through a configured Cloudflare Worker. Downloads and gameplay stay on each creator's itch.io page.</p></>,
    contact: <><p>For questions, accessibility requests, or removal requests, contact the site operator at the email address configured for this deployment. No public contact address has been configured yet.</p><p>For project ownership or content requests, contact the creator on itch.io.</p></>,
    privacy: <><p>Cassy FNF uses local browser storage to remember your language, favorite game IDs, and recently played game IDs. These values stay in your browser and are not linked to an account.</p><h2>Server data</h2><p>The service requests public catalog metadata through the configured Cloudflare Worker and stores it in its database. Admin sign-in uses a session cookie. Do not enter personal information into game searches.</p><h2>Third parties</h2><p>Project images are loaded from itch.io's image host. When you open a creator's itch.io page, itch.io may receive your IP address and browser data. Optional advertising may use third-party cookies only when configured by the site operator.</p></>,
    cookies: <><p>The site uses an essential session cookie for authenticated administration. Language, favorites, and recently played preferences are stored in local browser storage rather than cookies.</p><p>When you open an itch.io project or enabled advertising providers, those services may use their own cookies and policies.</p></>,
    disclaimer: <><p>Cassy FNF is an independent fan discovery platform and is not affiliated with or endorsed by the creators of Friday Night Funkin' or itch.io. Project names, artwork, downloads, and gameplay remain the property and responsibility of their respective creators.</p><p>Project links lead to itch.io. Availability, content, downloads, audio, and compatibility are controlled by each creator. No game is represented as tested until it has been verified.</p></>,
  };
  return <article className="document-page"><div className="eyebrow"><Sparkles size={14} /> CASSY FNF</div><h1>{title}</h1>{copy[kind]}</article>;
}

function NotFound() {
  const { t } = useI18n();
  return <div style={{ padding: "90px 0" }}><EmptyState title="404 — Not found" description={t("noGamesDescription")} /><div style={{ textAlign: "center", marginTop: 18 }}><Link className="button-primary" to="/">{t("homepage")}</Link></div></div>;
}

function AdSlot({ position }: { position: "home-top" | "home-mid" | "sidebar" | "detail" | "footer" }) {
  const client = import.meta.env.VITE_ADSENSE_CLIENT as string | undefined;
  const slots: Record<typeof position, string | undefined> = {
    "home-top": import.meta.env.VITE_ADSENSE_HOME_TOP_SLOT,
    "home-mid": import.meta.env.VITE_ADSENSE_HOME_MID_SLOT,
    sidebar: import.meta.env.VITE_ADSENSE_SIDEBAR_SLOT,
    detail: import.meta.env.VITE_ADSENSE_DETAIL_SLOT,
    footer: import.meta.env.VITE_ADSENSE_FOOTER_SLOT,
  };
  const slot = slots[position];
  useEffect(() => {
    if (!client || !slot) return;
    const scriptId = "cassy-adsense-script";
    if (!document.getElementById(scriptId)) {
      const script = document.createElement("script");
      script.id = scriptId;
      script.async = true;
      script.crossOrigin = "anonymous";
      script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
      document.head.appendChild(script);
    }
    try { ((window as Window & { adsbygoogle?: unknown[] }).adsbygoogle ??= []).push({}); } catch (error) { console.error("AdSense slot initialization failed", error); }
  }, [client, slot]);
  if (!client || !slot) return null;
  return <div className="ad-slot" aria-label="Advertisement"><ins className="adsbygoogle" style={{ display: "block", width: "100%" }} data-ad-client={client} data-ad-slot={slot} data-ad-format="auto" data-full-width-responsive="true" /></div>;
}

function Footer() {
  const { t } = useI18n();
  return <footer className="site-footer"><div className="footer-inner">
    <div className="footer-top"><div className="footer-brand"><Link className="brand" to="/"><span className="brand-mark"><AudioLines /></span><span>CASSY <em>FNF</em></span></Link><p>Discover Friday Night Funkin' mods. Play through provider-hosted streaming, no downloads.</p></div>
      <nav className="footer-links" aria-label="Footer"><Link to="/about">{t("about")}</Link><Link to="/contact">{t("contact")}</Link><Link to="/privacy-policy">{t("privacy")}</Link><Link to="/cookie-policy">{t("cookies")}</Link><Link to="/disclaimer">{t("disclaimer")}</Link><Link to="/recently-played">{t("recentlyPlayed")}</Link><Link to="/admin">{t("admin")}</Link></nav>
    </div>
    <div className="footer-bottom"><span>© {new Date().getFullYear()} Cassy FNF · Independent fan platform</span><span>Games and mods remain with their respective owners.</span></div>
  </div><AdSlot position="footer" /></footer>;
}

export default App;
