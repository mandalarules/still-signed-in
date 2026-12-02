import type { KV } from "./store.js";
import type { Spotify } from "./spotify.js";
import { similarity } from "./fuzzy.js";
import { getSplit, getRatings, matchRatings, summarize, ratePick, WILD_RULE } from "./prefs.js";
import { getPlays, pollPlays, inferOutcomes, statsFor, albumSessions } from "./signals.js";

export interface Ctx { sp: Spotify; kv: KV; now?: () => Date; }

export interface LogEntry {
  week: string; uri: string; type: "track" | "album"; name: string; artist: string;
  bucket: Bucket; reason: string; bridge_for?: string; genre?: string; era?: string; added_at: string;
}
export type Bucket = "core" | "adjacent" | "wild" | "bridge" | "album_of_week" | "rabbit_hole";
export const BUCKETS: Bucket[] = ["core", "adjacent", "wild", "bridge", "album_of_week", "rabbit_hole"];
const ALBUM_BUCKETS: Bucket[] = ["album_of_week", "rabbit_hole"];

const RANGES = ["short_term", "medium_term", "long_term"] as const;
const slimArtist = (a: any) => ({ name: a.name, uri: a.uri, genres: a.genres ?? [], });
const slimTrack = (t: any) => ({ name: t.name, uri: t.uri, artists: t.artists.map((a: any) => a.name), album: t.album?.name });

export function weekOf(d: Date): string {
  const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() - (day - 1));
  return x.toISOString().slice(0, 10);
}

export async function getTasteProfile({ sp, kv }: Ctx) {
  const out: any = { top_artists: {}, top_tracks: {} };
  const genreCount = new Map<string, number>();
  for (const r of RANGES) {
    const [a, t] = await Promise.all([sp.top("artists", r, 30), sp.top("tracks", r, 30)]);
    out.top_artists[r] = a.items.map(slimArtist);
    out.top_tracks[r] = t.items.map(slimTrack);
    const w = r === "short_term" ? 3 : r === "medium_term" ? 2 : 1;
    for (const ar of a.items) for (const g of ar.genres ?? []) genreCount.set(g, (genreCount.get(g) ?? 0) + w);
  }
  const [recent, albums] = await Promise.all([sp.recent(50), sp.savedAlbums(50)]);
  out.recently_played = recent.items.map((i: any) => ({ ...slimTrack(i.track), played_at: i.played_at }));
  out.saved_albums = albums.items.map((i: any) => ({ name: i.album.name, uri: i.album.uri, artists: i.album.artists.map((a: any) => a.name), added_at: i.added_at }));
  out.genres = [...genreCount.entries()].sort((a, b) => b[1] - a[1]).map(([genre, weight]) => ({ genre, weight }));
  const split = await getSplit(kv);
  const ratings = await getRatings(kv);
  out.covered_genres = out.genres.map((g: any) => g.genre);
  out.preferences = { split, ...summarize(ratings) };
  out.guidance = `Pick ~${split.core}% core (top genres/artists), ~${split.adjacent}% adjacent (neighbouring scenes/eras), ~${split.wild}% wild cards, plus 1 full album of the week. ${WILD_RULE} Lean into more_of_that items; never pick anything in never_again (artist, album, track or genre). Check recommendation_log first so nothing repeats.`;
  return out;
}

export async function searchCatalog({ sp, kv }: Ctx, args: { type: "track" | "album" | "artist"; name: string; artist?: string; limit?: number }) {
  // genres/popularity may be absent post Feb-2026; handled defensively
  const { type, name, artist } = args;
  const q = type === "artist" ? name : artist ? `${name} ${artist}` : name;
  const res = await sp.search(q, type, args.limit ?? 10);
  const items: any[] = res[`${type}s`]?.items ?? [];
  const ratings = await getRatings(kv);
  let excluded = 0;
  const scored = items.filter((it) => {
    const m = matchRatings({ ...it, type }, ratings);
    if (m.never.length) { excluded++; return false; }
    return true;
  }).map((it) => {
    const nameScore = similarity(name, it.name);
    let score = nameScore;
    if (type !== "artist" && artist) {
      const artScore = Math.max(0, ...it.artists.map((a: any) => similarity(artist, a.name)));
      score = 0.6 * nameScore + 0.4 * artScore;
    }
    return {
      uri: it.uri, id: it.id, name: it.name,
      artists: it.artists?.map((a: any) => a.name),
      album: it.album?.name, release_date: it.release_date ?? it.album?.release_date,
      confidence: Math.round(score * 100) / 100,
      boosted: matchRatings({ ...it, type }, ratings).more.length > 0,
    };
  }).sort((a, b) => b.confidence - a.confidence);
  return { query: q, best: scored[0] ?? null, matched: (scored[0]?.confidence ?? 0) >= 0.75, candidates: scored.slice(0, 5), excluded_never_again: excluded };
}

/** Playlist order from the log: tracks in logged order, each bridge right before its wild card, core, adjacent, then wild cards (each preceded by its bridge), then album of the week, then rabbit hole. */
export function orderFromLog(entries: LogEntry[]): string[] {
  const bridges = new Map<string, string[]>();
  for (const e of entries) if (e.bucket === "bridge" && e.bridge_for) bridges.set(e.bridge_for, [...(bridges.get(e.bridge_for) ?? []), e.uri]);
  const out: string[] = [];
  for (const b of ["core", "adjacent", "wild"] as Bucket[])
    for (const e of entries.filter((x) => x.bucket === b)) out.push(...(bridges.get(e.uri) ?? []), e.uri);
  for (const b of ALBUM_BUCKETS) out.push(...entries.filter((e) => e.bucket === b).map((e) => e.uri));
  return out;
}

const decade = (d?: string) => (d && /^\d{4}/.test(d) ? `${d.slice(0, 3)}0s` : null);

/** Weekly taste snapshot (genres from top artists, eras from top tracks + saved albums), stored per week. */
export async function snapshotTaste(ctx: Ctx, week: string) {
  const { sp } = ctx;
  const genre = new Map<string, number>(); const era = new Map<string, number>();
  for (const [r, w] of [["short_term", 3], ["medium_term", 2], ["long_term", 1]] as const) {
    const [a, t] = await Promise.all([sp.top("artists", r, 30), sp.top("tracks", r, 30)]);
    for (const ar of a.items) for (const g of ar.genres ?? []) genre.set(g, (genre.get(g) ?? 0) + w);
    for (const tr of t.items) { const d = decade(tr.album?.release_date); if (d) era.set(d, (era.get(d) ?? 0) + w); }
  }
  for (const i of (await sp.savedAlbums(50)).items ?? []) { const d = decade(i.album?.release_date); if (d) era.set(d, (era.get(d) ?? 0) + 1); }
  const sorted = (m: Map<string, number>, k: string) => [...m.entries()].sort((a, b) => b[1] - a[1]).map(([x, weight]) => ({ [k]: x, weight }));
  const snap = { week, taken_at: (ctx.now ?? (() => new Date()))().toISOString(), genres: sorted(genre, "genre"), eras: sorted(era, "era") };
  await ctx.kv.set(`taste_snapshot:${week}`, snap);
  const idx = new Set(((await ctx.kv.get("taste_snapshots")) as string[] | null) ?? []); idx.add(week);
  await ctx.kv.set("taste_snapshots", [...idx].sort());
  return snap;
}

export async function createOrUpdatePlaylist(ctx: Ctx, args: { uris?: string[]; from_log?: boolean; description?: string; week?: string; name?: string; public?: boolean; append?: boolean }) {
  const { sp } = ctx;
  const week = args.week ?? weekOf((ctx.now ?? (() => new Date()))());
  const name = args.name ?? `Horizons – Week of ${week}`;
  const description = args.description ?? "Weekly discovery: core, next door, wild cards with bridges, plus an album of the week and a rabbit-hole album.";
  if (args.from_log) {
    const log = ((await ctx.kv.get("log")) as LogEntry[] | null) ?? [];
    args = { ...args, uris: orderFromLog(log.filter((e) => e.week === week)) };
    if (!args.uris!.length) throw new Error(`No logged picks for week ${week}; write them with recommendation_log first.`);
  }
  if (!args.uris?.length) throw new Error("Pass uris or from_log=true");
  // expand album URIs into their tracks so a full album lands in the playlist
  const never = new Set((await getRatings(ctx.kv)).filter((r) => r.rating === "never_again").map((r) => r.key));
  const uris: string[] = [];
  for (const u of args.uris!.filter((x) => !never.has(x))) {
    if (u.startsWith("spotify:album:")) {
      const t = await sp.albumTracks(u.split(":")[2]);
      uris.push(...t.items.map((x: any) => x.uri));
    } else uris.push(u);
  }
  let snapshot = "saved";
  try { await snapshotTaste(ctx, week); } catch (e: any) { snapshot = `failed: ${e.message}`; }
  // Playlist IDs are stored per week in Netlify Blobs; never list /me/playlists (needs playlist-read-private).
  const key = `playlist:${week}`;
  const legacy = ((await ctx.kv.get("playlists")) as Record<string, string> | null) ?? {};
  let id = ((await ctx.kv.get(key)) as string | null) ?? legacy[week];
  let created = false;
  if (!id) {
    id = (await sp.createPlaylist(name, description, args.public ?? false)).id;
    created = true;
    await ctx.kv.set(key, id);
  }
  if (!created) await sp.updatePlaylist(id, { name, description });
  const chunks = (a: string[]) => Array.from({ length: Math.ceil(a.length / 100) }, (_, i) => a.slice(i * 100, i * 100 + 100));
  const cs = chunks(uris);
  if (args.append) for (const c of cs) await sp.addItems(id, c);
  else { await sp.replaceItems(id, cs[0] ?? []); for (const c of cs.slice(1)) await sp.addItems(id, c); }
  return { playlist_id: id, name, week, created, track_count: uris.length, url: `https://open.spotify.com/playlist/${id}`, taste_snapshot: snapshot };
}

export async function recommendationLog(ctx: Ctx, args: { action: "read" | "write" | "check"; entries?: (Omit<LogEntry, "added_at" | "reason"> & { reason?: string })[]; uris?: string[]; weeks?: number }) {
  const log = ((await ctx.kv.get("log")) as LogEntry[] | null) ?? [];
  if (args.action === "write") {
    const seen = new Set(log.map((e) => e.uri));
    const ratings = await getRatings(ctx.kv);
    const blocked: string[] = [];
    const now = (ctx.now ?? (() => new Date()))().toISOString();
    const added: LogEntry[] = []; const skipped: string[] = [];
    const noReason: string[] = []; const badBridge: string[] = []; const badBucket: string[] = [];
    const wilds = new Set([...log, ...(args.entries ?? [])].filter((e) => e.bucket === "wild").map((e) => e.uri));
    for (const e of args.entries ?? []) {
      if (!BUCKETS.includes(e.bucket)) { badBucket.push(e.uri); continue; }
      if (seen.has(e.uri)) { skipped.push(e.uri); continue; }
      if (matchRatings({ uri: e.uri, type: e.type, name: e.name, artists: [e.artist] }, ratings).never.length) { blocked.push(e.uri); continue; }
      if (typeof e.reason !== "string" || !e.reason.trim()) { noReason.push(e.uri); continue; }
      if (e.bucket === "bridge" && (!e.bridge_for || !wilds.has(e.bridge_for))) { badBridge.push(e.uri); continue; }
      seen.add(e.uri); const full = { ...e, reason: e.reason!, added_at: now }; log.push(full); added.push(full);
    }
    await ctx.kv.set("log", log);
    return { added: added.length, skipped_duplicates: skipped, blocked_never_again: blocked, rejected_missing_reason: noReason, rejected_bad_bridge: badBridge, rejected_bad_bucket: badBucket, total: log.length };
  }
  if (args.action === "check") {
    const seen = new Set(log.map((e) => e.uri));
    return { already_recommended: (args.uris ?? []).filter((u) => seen.has(u)) };
  }
  let entries = log;
  if (args.weeks) {
    const weeks = [...new Set(log.map((e) => e.week))].sort().slice(-args.weeks);
    entries = log.filter((e) => weeks.includes(e.week));
  }
  return { total: log.length, entries };
}

const HIT_SIGNALS = new Set(["loved", "replayed", "finished", "played"]);

async function weekPlays(ctx: Ctx, week: string) {
  const now = (ctx.now ?? (() => new Date()))();
  let poll: any = null;
  try { poll = await pollPlays(ctx.sp, ctx.kv, now); } catch (e: any) { poll = { error: e.message }; }
  const all = inferOutcomes(await getPlays(ctx.kv));
  return { all, inWeek: all.filter((p) => p.played_at >= week), poll };
}

export async function getFeedback(ctx: Ctx, args: { week?: string }) {
  const log = ((await ctx.kv.get("log")) as LogEntry[] | null) ?? [];
  const weeks = [...new Set(log.map((e) => e.week))].sort();
  const week = args.week ?? weeks[weeks.length - 1];
  const picks = log.filter((e) => e.week === week);
  if (!picks.length) return { week: week ?? null, picks: [], summary: "No logged picks for that week." };
  const uris = picks.map((p) => p.uri);
  const saved: boolean[] = [];
  for (let i = 0; i < uris.length; i += 40) saved.push(...(await ctx.sp.libraryContains(uris.slice(i, i + 40))));
  const savedMap = new Map(uris.map((u, i) => [u, saved[i]]));
  const { inWeek, poll } = await weekPlays(ctx, week);
  const meta = (await ctx.kv.get("plays_meta")) as any;
  const rows = picks.map((p) => {
    const s = !!savedMap.get(p.uri);
    if (p.type === "album") {
      const a = albumSessions(inWeek, p.uri);
      const signal = s ? "loved" : a.revisits >= 1 ? "replayed" : a.distinct_tracks_played ? "played" : "no_signal";
      return { ...p, saved: s, ...a, recently_played: a.distinct_tracks_played > 0, signal };
    }
    const st = statsFor(inWeek, (x) => x.uri === p.uri);
    const signal = s ? "loved" : st.plays >= 2 ? "replayed" : st.finished ? "finished" : st.early_skips && !st.partial ? "skipped_early" : st.plays ? "played" : "no_signal";
    return { ...p, saved: s, ...st, recently_played: st.plays > 0, signal };
  });
  const rate = (b: string) => { const rs = rows.filter((r) => r.bucket === b); return rs.length ? Math.round((rs.filter((r) => HIT_SIGNALS.has(r.signal)).length / rs.length) * 100) / 100 : null; };
  const hit_rate = Object.fromEntries(BUCKETS.filter((b) => rows.some((r) => r.bucket === b)).map((b) => [b, rate(b)]));
  const album_engagement = rows.filter((r) => ALBUM_BUCKETS.includes(r.bucket)).map((r: any) => ({
    uri: r.uri, name: r.name, artist: r.artist, bucket: r.bucket, saved: r.saved, sessions: r.sessions, revisits: r.revisits,
    distinct_tracks_played: r.distinct_tracks_played, engaged: r.saved || r.revisits >= 1 || r.distinct_tracks_played >= 3,
    score: (r.saved ? 3 : 0) + r.revisits * 2 + r.distinct_tracks_played,
  }));
  const best = album_engagement.filter((a) => a.engaged).sort((a, b) => b.score - a.score || (a.bucket === "album_of_week" ? -1 : 1))[0];
  let currently_playing: any = null;
  try { const c = await ctx.sp.currentlyPlaying(); currently_playing = c?.item ? { uri: c.item.uri, name: c.item.name, is_playing: c.is_playing, progress_ms: c.progress_ms } : null; }
  catch (e: any) { currently_playing = { unavailable: e.message.includes("401") || e.message.includes("403") ? "needs re-approval for the user-read-currently-playing scope" : e.message }; }
  return {
    week, window: `plays since ${week}`, picks: rows, ratings: summarize(await getRatings(ctx.kv)), hit_rate, album_engagement,
    rabbit_hole_seed: best ? { uri: best.uri, name: best.name, artist: best.artist, from_bucket: best.bucket, instruction: "Pick next week's rabbit_hole album: one that influenced this album or one it influenced (not the album of the week)." } : null,
    rabbit_hole_note: best ? undefined : "No album engagement detected, so there is no rabbit-hole seed this week.",
    currently_playing, poll, play_history: { stored_plays: meta?.stored ?? null, last_poll: meta?.last_poll ?? null },
    inference_note: "Facts: saved (library), play counts and timestamps (from recently-played, polled every ~2h into Blobs). Inference: finished / early_skip / partial come from gaps between consecutive played_at values versus track length; plays under ~30s never reach Spotify's history, so instant skips are invisible, and pauses or gaps before polling started read as unknown. Hit = loved, replayed, finished or played; skipped_early and no_signal are misses.",
  };
}

const norm = (x: string) => x.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ").trim();

export async function quickRate(ctx: Ctx, args: { hits?: string[]; flops?: string[]; level?: "track" | "artist"; week?: string }) {
  const log = ((await ctx.kv.get("log")) as LogEntry[] | null) ?? [];
  const weeks = [...new Set(log.map((e) => e.week))].sort();
  const week = args.week ?? weeks.at(-1);
  const pool = [...log.filter((e) => e.week === week), ...log.filter((e) => e.week !== week)];
  const find = (input: string) => {
    if (input.startsWith("spotify:")) return pool.find((e) => e.uri === input) ?? { uri: input, type: input.split(":")[1], name: input, artist: "" } as any;
    let best: LogEntry | null = null, score = 0;
    for (const e of pool) {
      const sc = Math.max(similarity(input, e.name), similarity(input, `${e.name} ${e.artist}`), similarity(input, `${e.artist} ${e.name}`), args.level === "artist" ? similarity(input, e.artist) : 0);
      if (sc > score) { score = sc; best = e; }
    }
    return score >= 0.6 ? best : null;
  };
  const applied: any[] = []; const unmatched: string[] = [];
  for (const [list, rating] of [[args.hits ?? [], "more_of_that"], [args.flops ?? [], "never_again"]] as const) {
    for (const input of list) {
      const e = find(input);
      if (!e) { unmatched.push(input); continue; }
      const target_type = args.level === "artist" ? "artist" : e.type === "album" ? "album" : "track";
      const target = target_type === "artist" ? e.artist : e.uri;
      await ratePick(ctx.kv, { target_type, target, rating, note: `quick_rate ${week ?? ""}: "${input}"` }, (ctx.now ?? (() => new Date()))());
      applied.push({ input, target_type, target, name: e.name, artist: e.artist, rating });
    }
  }
  return { week, applied, unmatched, note: unmatched.length ? "Unmatched items were not rated; ask Anthony which pick he meant or pass a Spotify URI." : undefined };
}

export async function getTasteMap(ctx: Ctx, _args: { weeks?: number; backfill?: boolean } = {}) {
  if (_args.backfill) {
    const lw = [...new Set((((await ctx.kv.get("log")) as LogEntry[] | null) ?? []).map((e) => e.week))].sort().at(-1);
    if (lw && !(await ctx.kv.get(`taste_snapshot:${lw}`))) await ctx.kv.set(`taste_snapshot:${lw}`, { ...(await snapshotTaste(ctx, lw)), backfilled: true });
  }
  const idx = ((await ctx.kv.get("taste_snapshots")) as string[] | null) ?? [];
  const log = ((await ctx.kv.get("log")) as LogEntry[] | null) ?? [];
  const snapWeeks = [...new Set([...idx])].sort();
  const snapshots: any[] = [];
  for (const w of snapWeeks.slice(-(_args.weeks ?? 52))) { const s = await ctx.kv.get(`taste_snapshot:${w}`); if (s) snapshots.push(s); }
  // tolerate snapshots written without the index (e.g. tests / legacy)
  for (const w of [...new Set(log.map((e) => e.week))]) if (!snapshots.find((s) => s.week === w)) { const s = await ctx.kv.get(`taste_snapshot:${w}`); if (s) snapshots.push(s); }
  snapshots.sort((a, b) => a.week.localeCompare(b.week));
  const logWeeks = [...new Set(log.map((e) => e.week))].sort();
  const fb: any = logWeeks.length ? await getFeedback(ctx, { week: logWeeks.at(-1) }) : null;
  const baseline = new Set((snapshots[0]?.genres ?? []).map((g: any) => norm(g.genre)));
  const adopted = new Map<string, any>();
  for (const p of fb?.picks ?? []) {
    if (!p.genre || !["loved", "replayed"].includes(p.signal)) continue;
    if ([...baseline].some((g: any) => g.includes(norm(p.genre)) || norm(p.genre).includes(g))) continue;
    const a = adopted.get(p.genre) ?? { genre: p.genre, first_week: p.week, picks: [] as any[] };
    a.picks.push({ name: p.name, artist: p.artist, signal: p.signal }); adopted.set(p.genre, a);
  }
  return {
    weeks_of_history: snapshots.length, snapshots, current: snapshots.at(-1) ?? null,
    last_week: fb ? { week: fb.week, picks: fb.picks.map((p: any) => ({ name: p.name, artist: p.artist, uri: p.uri, bucket: p.bucket, genre: p.genre ?? null, era: p.era ?? null, reason: p.reason ?? null, signal: p.signal })), hit_rate: fb.hit_rate } : null,
    adopted_genres: [...adopted.values()],
    note: `${snapshots.length} weekly snapshot(s) so far. Genres come from Spotify top-artist genres (can be sparse); eras from release dates of top tracks and saved albums. A genre counts as adopted when a pick tagged with it was saved or replayed and it wasn't in the first snapshot. Picks logged before genre/era tags existed show null.`,
  };
}
