// Minimal stateless MCP server over Streamable HTTP (JSON responses, no sessions).
import { timingSafeEqual } from "node:crypto";
import type { Ctx } from "./tools.js";
import * as T from "./tools.js";
import { setPreferences, ratePick } from "./prefs.js";

const SUPPORTED = ["2025-06-18", "2025-03-26", "2024-11-05"];
const str = { type: "string" } as const;

export const TOOLS = [
  { name: "get_taste_profile", description: "Top artists/tracks (short, medium, long term), recent plays, saved albums and weighted genres. Start here each week.", inputSchema: { type: "object", properties: {} } },
  { name: "search_catalog", description: "Resolve an AI pick (track, album or artist) to a Spotify URI with fuzzy matching and a 0-1 confidence score. Treat matched=false as unresolved.", inputSchema: { type: "object", required: ["type", "name"], properties: { type: { type: "string", enum: ["track", "album", "artist"] }, name: str, artist: str, limit: { type: "integer", minimum: 1, maximum: 10 } } } },
  { name: "create_or_update_playlist", description: "Create or replace the weekly 'Horizons – Week of <date>' playlist. Prefer from_log=true after writing the week's picks: order becomes core, adjacent, wild cards (each right after its bridge), then the album of the week and the rabbit-hole album played front to back. Album URIs are expanded to all their tracks. Also stores the weekly taste snapshot for get_taste_map.", inputSchema: { type: "object", properties: { uris: { type: "array", items: str, description: "Explicit order (ignored when from_log=true)" }, from_log: { type: "boolean", description: "Build the order from this week's recommendation_log entries" }, description: str, week: { type: "string", description: "Monday date YYYY-MM-DD; defaults to this week" }, name: str, public: { type: "boolean" }, append: { type: "boolean" } } } },
  { name: "get_feedback", description: "For a logged week (default latest): per pick saved, play count, finished / early_skip (inferred from played_at gaps), replays across the whole week (plays polled into Blobs every ~2h), signal (loved, replayed, finished, played, skipped_early, no_signal), hit rate per bucket, album_engagement for the album of the week and rabbit-hole album, rabbit_hole_seed for next week, and currently_playing.", inputSchema: { type: "object", properties: { week: str } } },
  { name: "recommendation_log", description: "History of past picks. action=read (optional weeks), check (uris already recommended), write (entries; duplicates skipped).", inputSchema: { type: "object", required: ["action"], properties: { action: { type: "string", enum: ["read", "write", "check"] }, weeks: { type: "integer" }, uris: { type: "array", items: str }, entries: { type: "array", items: { type: "object", required: ["week", "uri", "type", "name", "artist", "bucket", "reason"], properties: { week: str, uri: str, type: { type: "string", enum: ["track", "album"] }, name: str, artist: str, bucket: { type: "string", enum: ["core", "adjacent", "wild", "bridge", "album_of_week", "rabbit_hole"] }, reason: { type: "string", description: "Required, one line: why this pick for Anthony" }, bridge_for: { type: "string", description: "bridge bucket only: URI of the wild card this bridge leads into" }, genre: { type: "string", description: "Main genre of the pick, used by get_taste_map" }, era: { type: "string", description: "Decade, e.g. 1970s" } } } } } } },
  { name: "set_preferences", description: "Change the core/adjacent/wild split (stored). Use adjust=more_adventurous to shift ~10 points toward wild cards, more_familiar to shift back, split for exact values (sum 100), reset for default 40/35/25.", inputSchema: { type: "object", properties: { adjust: { type: "string", enum: ["more_adventurous", "more_familiar"] }, step: { type: "integer", minimum: 1, maximum: 30 }, split: { type: "object", properties: { core: { type: "number" }, adjacent: { type: "number" }, wild: { type: "number" } } }, reset: { type: "boolean" } } } },
  { name: "rate_pick", description: "Explicit feedback. never_again hard-excludes a track, artist, album or genre from future picks and search results; more_of_that boosts it. target is a Spotify URI or a name (genres always by name).", inputSchema: { type: "object", required: ["target_type", "target", "rating"], properties: { target_type: { type: "string", enum: ["track", "artist", "album", "genre"] }, target: str, rating: { type: "string", enum: ["more_of_that", "never_again"] }, note: str } } },
  { name: "quick_rate", description: "Relay Anthony's quick chat ratings. hits -> more_of_that, flops -> never_again. Items are pick names (fuzzy-matched against the week's log, e.g. 'Amassakoul' or 'Tinariwen Amassakoul') or Spotify URIs. Track-level by default; level=artist rates the artist instead. Unmatched names are returned, not rated.", inputSchema: { type: "object", properties: { hits: { type: "array", items: str }, flops: { type: "array", items: str }, level: { type: "string", enum: ["track", "artist"] }, week: str } } },
  { name: "get_taste_map", description: "Taste map data: weekly genre/era snapshots (one per playlist build), the latest week's picks with bucket/genre/era/signal, hit rate per bucket, and genres he adopted (picks saved or replayed in genres absent from his first snapshot).", inputSchema: { type: "object", properties: { weeks: { type: "integer", minimum: 1, maximum: 52 }, backfill: { type: "boolean", description: "If the latest logged week has no snapshot (built before snapshots existed), take one now and mark it backfilled" } } } },
];

const HANDLERS: Record<string, (c: Ctx, a: any) => Promise<unknown>> = {
  get_taste_profile: (c) => T.getTasteProfile(c),
  search_catalog: T.searchCatalog,
  create_or_update_playlist: T.createOrUpdatePlaylist,
  get_feedback: T.getFeedback,
  recommendation_log: T.recommendationLog,
  set_preferences: (c, a) => setPreferences(c.kv, a),
  rate_pick: (c, a) => ratePick(c.kv, a),
  quick_rate: T.quickRate,
  get_taste_map: T.getTasteMap,
};

export function authorized(header: string | null, secret: string): boolean {
  if (!header?.startsWith("Bearer ") || !secret) return false;
  const a = Buffer.from(header.slice(7)), b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

const json = (body: unknown, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

async function dispatch(msg: any, ctx: () => Promise<Ctx>) {
  const { id, method, params } = msg;
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id, result });
  const err = (code: number, message: string) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
  switch (method) {
    case "initialize": {
      const v = params?.protocolVersion;
      return ok({ protocolVersion: SUPPORTED.includes(v) ? v : SUPPORTED[0], capabilities: { tools: {} }, serverInfo: { name: "music-discovery", version: "0.1.0" }, instructions: "Weekly Horizons playlist built to stretch taste: default 40% core, 35% adjacent, 25% wild cards (current split is in get_taste_profile.preferences), plus 1 full album of the week and, when he engaged with last week's album, a rabbit-hole album (one that influenced it or that it influenced; see get_feedback.rabbit_hole_seed). Each wild card may be preceded by a bridge track (bucket bridge, bridge_for = wild card URI). Every log entry needs a one-line reason. Wild cards come from genres and eras missing from the taste profile, never just popular songs, each with a one-line reason. Respect rate_pick feedback: never_again is a hard exclude, more_of_that is a boost. Always check recommendation_log before picking and write picks after creating the playlist." });
    }
    case "ping": return ok({});
    case "tools/list": return ok({ tools: TOOLS });
    case "tools/call": {
      const h = HANDLERS[params?.name];
      if (!h) return err(-32602, `Unknown tool: ${params?.name}`);
      try {
        const r = await h(await ctx(), params.arguments ?? {});
        return ok({ content: [{ type: "text", text: JSON.stringify(r, null, 2) }], structuredContent: r, isError: false });
      } catch (e: any) {
        return ok({ content: [{ type: "text", text: `Error: ${e.message}` }], isError: true });
      }
    }
    default: return err(-32601, `Method not found: ${method}`);
  }
}

export async function handleMcp(req: Request, secret: string, ctx: () => Promise<Ctx>): Promise<Response> {
  // Bearer header preferred; ?key= fallback for clients (claude.ai, ChatGPT) that can't set custom headers.
  const key = new URL(req.url).searchParams.get("key");
  const auth = req.headers.get("authorization") ?? (key ? `Bearer ${key}` : null);
  if (!authorized(auth, secret)) return new Response("Unauthorized", { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  if (req.method === "GET") return new Response("SSE not supported", { status: 405, headers: { Allow: "POST" } });
  if (req.method === "DELETE") return new Response(null, { status: 405 });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  let body: any;
  try { body = await req.json(); } catch { return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400); }
  const msgs = Array.isArray(body) ? body : [body];
  const out = [];
  for (const m of msgs) if (m && m.id !== undefined && m.method) out.push(await dispatch(m, ctx));
  if (!out.length) return new Response(null, { status: 202 }); // notifications only
  return json(Array.isArray(body) ? out : out[0]);
}
