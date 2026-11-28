export interface Game {
  id: string;
  title: string;
  description?: string | null;
  thumbnail?: string | null;
  banner?: string | null;
  author?: string | null;
  categories: string[];
  tags: string[];
  source: "FNFHub";
  sourceGameId: string;
  sourceUrl?: string | null;
  embedUrl?: string | null;
  playable: boolean;
  featured: boolean;
  hidden: boolean;
  popularity?: number | null;
  trendingScore?: number | null;
  rating?: number | null;
  releaseDate?: string | null;
  addedAt: string;
  updatedAt: string;
}

export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

export interface CatalogMeta {
  categories: string[];
  hasRatings: boolean;
}

export interface Health {
  status: string;
  service: string;
  integration: {
    catalog: "unavailable" | "awaiting_provider";
    gameplay: "wrapper_verified" | "awaiting_catalog";
    message: string;
  };
}

export interface AdminStatus {
  authenticated: boolean;
  enabled: boolean;
  gameCount: number;
  playableCount: number;
  hiddenCount: number;
  lastSyncAt: string | null;
  syncStatus: string;
  integrationMessage: string;
}
