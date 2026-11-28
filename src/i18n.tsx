import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

export type Language = "en" | "tr";
type Dictionary = Record<string, string>;

const messages: Record<Language, Dictionary> = {
  en: {
    home: "Home", games: "All mods", trending: "Trending", popular: "Popular", new: "New mods",
    favorites: "Favorites", recentlyPlayed: "Recently played", search: "Search mods...",
    explore: "Explore mods", play: "Play now", viewAll: "View all", noGames: "No mods here yet",
    noGamesDescription: "Cassy FNF will show verified Friday Night Funkin' mods when FNFHub provides an authorized catalog feed.",
    integrationTitle: "The beat starts here.",
    integrationCopy: "A home for the Friday Night Funkin' mod community. Find your next favorite, then jump straight into the rhythm.",
    catalogWaiting: "Catalog connection pending", catalogDetails: "FNFHub has not published a catalog API contract. No games are being invented or scraped.",
    searchTitle: "Find your next mod", searchHint: "Search titles, creators, descriptions, tags...",
    results: "Search results", sortRecent: "Recently added", sortTitle: "A–Z", sortPopular: "Popularity",
    allMods: "All FNF mods", startPlaying: "Start playing", details: "Details", favorite: "Add to favorites",
    unfavorite: "Remove from favorites", loading: "Loading mods...", retry: "Try again", back: "Back to mods",
    loadError: "The catalog could not be loaded.",
    loadingGame: "Loading FNFHub player...", playerError: "This mod could not be loaded.",
    embedNote: "Gameplay is streamed by FNFHub. Keyboard and audio support depend on the provider player.",
    similar: "More mods to discover", source: "Provided by FNFHub", about: "About", contact: "Contact",
    privacy: "Privacy policy", cookies: "Cookie policy", disclaimer: "Disclaimer", language: "Language",
    admin: "Admin", signIn: "Sign in", password: "Admin password", syncNow: "Sync catalog",
    adminTitle: "Control room", adminDescription: "Catalog and provider status",
    totalMods: "Catalog mods", playable: "Playable", hidden: "Hidden", lastSync: "Last sync",
    integration: "Provider integration", syncDisabled: "Sync unavailable",
    loginError: "Sign-in failed.", syncing: "Checking integration...", logout: "Sign out",
    feature: "Feature", hide: "Hide", show: "Show",     featured: "Featured", all: "All", allCategories: "All FNF categories", rating: "Rating",
    noResults: "No mods match that search.", adminDisabled: "Admin login is not configured on this deployment.",
    homepage: "Home", noFavorites: "Save mods you love and they’ll show up here.",
    noRecent: "Mods you play will appear here.",
  },
  tr: {
    home: "Ana sayfa", games: "Tüm modlar", trending: "Trend", popular: "Popüler", new: "Yeni modlar",
    favorites: "Favoriler", recentlyPlayed: "Son oynananlar", search: "Mod ara...",
    explore: "Modları keşfet", play: "Şimdi oyna", viewAll: "Tümünü gör", noGames: "Burada henüz mod yok",
    noGamesDescription: "FNFHub yetkili katalog bağlantısı sağladığında doğrulanmış Friday Night Funkin' modları burada görünür.",
    integrationTitle: "Ritim burada başlıyor.",
    integrationCopy: "Friday Night Funkin' mod topluluğunun buluşma noktası. Yeni favorini bul ve ritme katıl.",
    catalogWaiting: "Katalog bağlantısı bekleniyor", catalogDetails: "FNFHub henüz katalog API sözleşmesi yayımlamadı. Oyun uydurmuyor veya izinsiz veri toplamıyoruz.",
    searchTitle: "Yeni modunu bul", searchHint: "Başlık, yapımcı, açıklama veya etiket ara...",
    results: "Arama sonuçları", sortRecent: "En yeni", sortTitle: "A–Z", sortPopular: "Popülerlik",
    allMods: "Tüm FNF modları", startPlaying: "Oynamaya başla", details: "Detaylar", favorite: "Favorilere ekle",
    unfavorite: "Favorilerden çıkar", loading: "Modlar yükleniyor...", retry: "Tekrar dene", back: "Modlara dön",
    loadError: "Katalog yüklenemedi.",
    loadingGame: "FNFHub oynatıcısı yükleniyor...", playerError: "Bu mod yüklenemedi.",
    embedNote: "Oyun FNFHub üzerinden yayınlanır. Klavye ve ses desteği sağlayıcı oynatıcısına bağlıdır.",
    similar: "Keşfedilecek diğer modlar", source: "FNFHub tarafından sağlanır", about: "Hakkında", contact: "İletişim",
    privacy: "Gizlilik politikası", cookies: "Çerez politikası", disclaimer: "Yasal uyarı", language: "Dil",
    admin: "Yönetim", signIn: "Giriş yap", password: "Yönetici parolası", syncNow: "Kataloğu eşitle",
    adminTitle: "Yönetim paneli", adminDescription: "Katalog ve sağlayıcı durumu",
    totalMods: "Katalog modları", playable: "Oynanabilir", hidden: "Gizli", lastSync: "Son eşitleme",
    integration: "Sağlayıcı bağlantısı", syncDisabled: "Eşitleme kullanılamıyor",
    loginError: "Giriş başarısız.", syncing: "Bağlantı denetleniyor...", logout: "Çıkış yap",
    feature: "Öne çıkar", hide: "Gizle", show: "Göster", featured: "Öne çıkan", all: "Tümü",
    allCategories: "Tüm FNF kategorileri", rating: "Puan",
    noResults: "Aramanızla eşleşen mod yok.", adminDisabled: "Bu dağıtımda yönetici girişi yapılandırılmamış.",
    homepage: "Ana sayfa", noFavorites: "Sevdiğin modları kaydet, burada görünsün.",
    noRecent: "Oynadığın modlar burada görünür.",
  },
};

interface I18nValue {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>(() => {
    const saved = localStorage.getItem("cassy-language");
    return saved === "tr" ? "tr" : "en";
  });
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  const value = useMemo<I18nValue>(() => ({
    language,
    setLanguage(next) {
      localStorage.setItem("cassy-language", next);
      setLanguageState(next);
      document.documentElement.lang = next;
    },
    t: (key) => messages[language][key] ?? messages.en[key] ?? key,
  }), [language]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error("useI18n must be used within I18nProvider");
  return context;
}
