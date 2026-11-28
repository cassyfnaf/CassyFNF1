import type { AdminStatus, CatalogMeta, Game, Health, PageResult } from "./types";

const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
  const response = await fetch(path, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...init?.headers },
    ...init,
  });
  const payload = (await response.json().catch(() => ({}))) as { error?: string } & T;
  if (!response.ok) throw new Error(payload.error || `Request failed (${response.status})`);
  return payload;
};

export const api = {
  health: () => request<Health>("/api/health"),
  games: (options: Record<string, string | number | undefined> = {}) => {
    const query = new URLSearchParams();
    Object.entries(options).forEach(([key, value]) => {
      if (value !== undefined && value !== "") query.set(key, String(value));
    });
    return request<PageResult<Game>>(`/api/games?${query}`);
  },
  catalogMeta: () => request<CatalogMeta>("/api/catalog-meta"),
  game: (id: string) => request<Game>(`/api/games/${encodeURIComponent(id)}`),
  adminStatus: () => request<AdminStatus>("/api/admin/status"),
  login: (password: string) =>
    request<{ authenticated: boolean }>("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({ password }),
    }),
  logout: () => request<{ authenticated: boolean }>("/api/admin/logout", { method: "POST" }),
  sync: () => request<{ message: string }>("/api/admin/sync", { method: "POST" }),
  updateGame: (id: string, changes: Partial<Pick<Game, "hidden" | "featured">>) =>
    request<Game>(`/api/admin/games/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: JSON.stringify(changes),
    }),
};
