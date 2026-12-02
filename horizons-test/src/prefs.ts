import type { KV } from "./store.js";
import { norm } from "./fuzzy.js";

export interface Split { core: number; adjacent: number; wild: number; }
export const DEFAULT_SPLIT: Split = { core: 40, adjacent: 35, wild: 25 };
export const WILD_RULE = "Wild cards must come from genres and eras missing from the taste profile (see covered_genres), never just popular or trending songs. Give each one a one-line reason.";

export type TargetType = "track" | "artist" | "album" | "genre";
export interface Rating { target_type: TargetType; target: string; key: string; rating: "more_of_that" | "never_again"; note?: string; at: string; }

export async function getSplit(kv: KV): Promise<Split> {
  return ((await kv.get("prefs")) as { split?: Split } | null)?.split ?? { ...DEFAULT_SPLIT };
}

export function adjust(s: Split, dir: "more_adventurous" | "more_familiar", step = 10): Split {
  const n = { ...s };
  if (dir === "more_adventurous") {
    const fromCore = Math.min(Math.ceil(step / 2), n.core - 10);
    const fromAdj = Math.min(step - fromCore, n.adjacent - 10);
    n.core -= fromCore; n.adjacent -= fromAdj; n.wild += fromCore + fromAdj;
  } else {
    const take = Math.min(step, n.wild - 5);
    n.wild -= take; n.core += Math.ceil(take / 2); n.adjacent += Math.floor(take / 2);
  }
  return n;
}

export async function setPreferences(kv: KV, args: { split?: Split; adjust?: "more_adventurous" | "more_familiar"; step?: number; reset?: boolean }) {
  let s = args.reset ? { ...DEFAULT_SPLIT } : await getSplit(kv);
  if (args.split) {
    const { core, adjacent, wild } = args.split;
    if ([core, adjacent, wild].some((x) => typeof x !== "number" || x < 0) || core + adjacent + wild !== 100) throw new Error("split must be non-negative and sum to 100");
    s = { core, adjacent, wild };
  }
  if (args.adjust) s = adjust(s, args.adjust, args.step ?? 10);
  await kv.set("prefs", { split: s });
  return { split: s, wild_card_rule: WILD_RULE };
}

// key: URIs for track/album/artist when given, otherwise normalized name (genres and names)
export const keyOf = (type: TargetType, target: string) => target.startsWith("spotify:") ? target : `${type}:${norm(target)}`;

export async function getRatings(kv: KV): Promise<Rating[]> { return ((await kv.get("ratings")) as Rating[] | null) ?? []; }

export async function ratePick(kv: KV, args: { target_type: TargetType; target: string; rating: Rating["rating"]; note?: string }, now = new Date()) {
  if (!["track", "artist", "album", "genre"].includes(args.target_type)) throw new Error("bad target_type");
  if (!["more_of_that", "never_again"].includes(args.rating)) throw new Error("bad rating");
  const key = keyOf(args.target_type, args.target);
  const list = (await getRatings(kv)).filter((r) => r.key !== key); // latest rating wins
  const r: Rating = { target_type: args.target_type, target: args.target, key, rating: args.rating, note: args.note, at: now.toISOString() };
  list.push(r); await kv.set("ratings", list);
  return { saved: r, total: list.length };
}

export interface Item { uri?: string; name?: string; type?: string; artists?: { name: string; uri?: string }[] | string[]; album?: { name?: string; uri?: string } | string; genres?: string[]; }

/** Which rating (if any) applies to an item. never_again wins over more_of_that. */
export function matchRatings(item: Item, ratings: Rating[]) {
  const keys = new Set<string>();
  if (item.uri) keys.add(item.uri);
  const t = (item.type ?? (item.uri?.split(":")[1])) as TargetType | undefined;
  if (t && item.name) keys.add(`${t}:${norm(item.name)}`);
  for (const a of item.artists ?? []) {
    const name = typeof a === "string" ? a : a.name;
    keys.add(`artist:${norm(name)}`);
    if (typeof a !== "string" && a.uri) keys.add(a.uri);
  }
  if (item.album && typeof item.album !== "string") { if (item.album.uri) keys.add(item.album.uri); if (item.album.name) keys.add(`album:${norm(item.album.name)}`); }
  for (const g of item.genres ?? []) keys.add(`genre:${norm(g)}`);
  const hits = ratings.filter((r) => keys.has(r.key));
  return { never: hits.filter((h) => h.rating === "never_again"), more: hits.filter((h) => h.rating === "more_of_that") };
}

export const summarize = (ratings: Rating[]) => ({
  more_of_that: ratings.filter((r) => r.rating === "more_of_that").map(({ target_type, target, note }) => ({ target_type, target, note })),
  never_again: ratings.filter((r) => r.rating === "never_again").map(({ target_type, target, note }) => ({ target_type, target, note })),
});
