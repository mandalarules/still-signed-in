// Listening signals built only from what Spotify exposes: recently-played (max 50, with played_at),
// currently-playing, and library saves. Skips are NOT exposed; finishes/skips here are inferences.
import type { KV } from "./store.js";
import type { Spotify } from "./spotify.js";

export interface Play { uri: string; name: string; artists: string[]; album_uri?: string; album?: string; duration_ms: number; played_at: string; context_uri?: string | null; }
export type Outcome = "finished" | "early_skip" | "partial" | "unknown";
export interface InferredPlay extends Play { outcome: Outcome; listened_ms: number | null; }

const KEEP_DAYS = 120;

export const toPlay = (i: any): Play => ({
  uri: i.track.uri, name: i.track.name, artists: (i.track.artists ?? []).map((a: any) => a.name),
  album_uri: i.track.album?.uri, album: i.track.album?.name, duration_ms: i.track.duration_ms ?? 0,
  played_at: i.played_at, context_uri: i.context?.uri ?? null,
});

export async function getPlays(kv: KV): Promise<Play[]> { return ((await kv.get("plays")) as Play[] | null) ?? []; }

/** Merge a recently-played window into the stored play history (dedupe on played_at+uri). */
export function mergePlays(stored: Play[], incoming: Play[], now = new Date()): Play[] {
  const seen = new Set(stored.map((p) => p.played_at + p.uri));
  const out = [...stored];
  for (const p of incoming) if (p.played_at && !seen.has(p.played_at + p.uri)) { seen.add(p.played_at + p.uri); out.push(p); }
  const cutoff = now.getTime() - KEEP_DAYS * 864e5;
  return out.filter((p) => Date.parse(p.played_at) >= cutoff).sort((a, b) => a.played_at.localeCompare(b.played_at));
}

/** Called by the scheduled function every ~2h and opportunistically by get_feedback. */
export async function pollPlays(sp: Spotify, kv: KV, now = new Date()) {
  const recent = await sp.recent(50);
  const stored = await getPlays(kv);
  const merged = mergePlays(stored, (recent.items ?? []).map(toPlay), now);
  await kv.set("plays", merged);
  await kv.set("plays_meta", { last_poll: now.toISOString(), stored: merged.length });
  return { fetched: recent.items?.length ?? 0, added: merged.length - stored.length, stored: merged.length };
}

/**
 * Spotify's played_at is recorded when a play ends (or the next track starts), and only plays of
 * roughly 30s+ appear at all. So the gap between consecutive played_at values approximates how long
 * the later track was listened to. Inference only:
 *  gap >= 80% of duration -> finished; gap < 50% -> early_skip; between -> partial;
 *  first play of a session, or gap > duration + 10 min (pause / session break) -> unknown.
 */
export function inferOutcomes(plays: Play[]): InferredPlay[] {
  const s = [...plays].sort((a, b) => a.played_at.localeCompare(b.played_at));
  return s.map((p, i) => {
    if (i === 0 || !p.duration_ms) return { ...p, outcome: "unknown", listened_ms: null };
    const gap = Date.parse(p.played_at) - Date.parse(s[i - 1].played_at);
    if (gap <= 0 || gap > p.duration_ms + 10 * 60e3) return { ...p, outcome: "unknown", listened_ms: null };
    const r = gap / p.duration_ms;
    return { ...p, outcome: r >= 0.8 ? "finished" : r < 0.5 ? "early_skip" : "partial", listened_ms: Math.min(gap, p.duration_ms) };
  });
}

export interface TrackStats { plays: number; finished: number; early_skips: number; partial: number; unknown: number; days: number; last_played: string | null; }
export function statsFor(plays: InferredPlay[], match: (p: InferredPlay) => boolean): TrackStats {
  const ps = plays.filter(match);
  const c = (o: Outcome) => ps.filter((p) => p.outcome === o).length;
  return { plays: ps.length, finished: c("finished"), early_skips: c("early_skip"), partial: c("partial"), unknown: c("unknown"), days: new Set(ps.map((p) => p.played_at.slice(0, 10))).size, last_played: ps.at(-1)?.played_at ?? null };
}

/** Album listening sessions: runs of consecutive plays from one album; a revisit is a 2nd+ session. */
export function albumSessions(plays: InferredPlay[], albumUri: string) {
  const s = [...plays].sort((a, b) => a.played_at.localeCompare(b.played_at));
  const sessions: { start: string; tracks: Set<string> }[] = [];
  let open = false;
  for (const p of s) {
    if (p.album_uri === albumUri) {
      if (!open) sessions.push({ start: p.played_at, tracks: new Set() });
      sessions.at(-1)!.tracks.add(p.uri); open = true;
    } else open = false;
  }
  const distinct = new Set(s.filter((p) => p.album_uri === albumUri).map((p) => p.uri));
  return { sessions: sessions.length, revisits: Math.max(0, sessions.length - 1), distinct_tracks_played: distinct.size, longest_session_tracks: Math.max(0, ...sessions.map((x) => x.tracks.size)) };
}
