// Thin Spotify Web API client. Deliberately does NOT use /recommendations,
// /artists/{id}/related-artists or /audio-features (deprecated for new apps, Nov 2024).
export class Spotify {
  // COPY EDIT (behavior-preserving): parameter properties expanded so Node can strip types without a compiler.
  private token: () => Promise<string>;
  private fetchFn: typeof fetch;
  constructor(token: () => Promise<string>, fetchFn: typeof fetch = fetch) { this.token = token; this.fetchFn = fetchFn; }

  async req<T = any>(path: string, init: RequestInit = {}): Promise<T> {
    const url = path.startsWith("http") ? path : `https://api.spotify.com/v1${path}`;
    const r = await this.fetchFn(url, {
      ...init,
      headers: { Authorization: `Bearer ${await this.token()}`, "Content-Type": "application/json", ...(init.headers || {}) },
    });
    if (r.status === 204) return undefined as T;
    if (!r.ok) throw new Error(`Spotify ${init.method || "GET"} ${path} failed: ${r.status}`);
    return (await r.json()) as T;
  }

  me() { return this.req<{ id: string }>("/me"); }
  top(type: "artists" | "tracks", range: string, limit = 20) {
    return this.req<{ items: any[] }>(`/me/top/${type}?time_range=${range}&limit=${limit}`);
  }
  recent(limit = 50) { return this.req<{ items: any[] }>(`/me/player/recently-played?limit=${limit}`); }
  async currentlyPlaying() { return this.req<any>(`/me/player/currently-playing`); }
  savedAlbums(limit = 50) { return this.req<{ items: any[] }>(`/me/albums?limit=${limit}`); }
  savedTracks(limit = 50) { return this.req<{ items: any[] }>(`/me/tracks?limit=${limit}`); }
  libraryContains(uris: string[]) { return this.req<boolean[]>(`/me/library/contains?uris=${encodeURIComponent(uris.join(","))}`); }
  search(q: string, type: string, limit = 10) {
    limit = Math.min(Math.max(limit, 1), 10); // Feb 2026: search limit max is 10
    return this.req<any>(`/search?q=${encodeURIComponent(q)}&type=${type}&limit=${limit}`);
  }
  albumTracks(id: string) { return this.req<{ items: any[] }>(`/albums/${id}/tracks?limit=50`); }
  createPlaylist(name: string, description: string, isPublic: boolean) {
    return this.req<any>(`/me/playlists`, { method: "POST", body: JSON.stringify({ name, description, public: isPublic }) });
  }
  updatePlaylist(id: string, body: object) { return this.req(`/playlists/${id}`, { method: "PUT", body: JSON.stringify(body) }); }
  replaceItems(id: string, uris: string[]) { return this.req(`/playlists/${id}/items`, { method: "PUT", body: JSON.stringify({ uris }) }); }
  addItems(id: string, uris: string[]) { return this.req(`/playlists/${id}/items`, { method: "POST", body: JSON.stringify({ uris }) }); }
}
