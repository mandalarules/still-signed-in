import { createHash, randomBytes } from "node:crypto";
import type { KV } from "./store.js";

export const SCOPES = [
  "user-top-read", "user-read-recently-played", "user-library-read",
  "playlist-modify-private", "playlist-modify-public", "playlist-read-private",
  "user-read-currently-playing",
];

export interface Env {
  SPOTIFY_CLIENT_ID: string;
  SPOTIFY_REDIRECT_URI: string;
  MCP_BEARER_TOKEN: string;
}

export function readEnv(src: Record<string, string | undefined> = process.env): Env {
  const need = ["SPOTIFY_CLIENT_ID", "SPOTIFY_REDIRECT_URI", "MCP_BEARER_TOKEN"] as const;
  const missing = need.filter((k) => !src[k]);
  if (missing.length) throw new Error(`Missing env vars: ${missing.join(", ")}`);
  return Object.fromEntries(need.map((k) => [k, src[k]!])) as unknown as Env;
}

const b64url = (b: Buffer) => b.toString("base64url");

export function pkcePair() {
  const verifier = b64url(randomBytes(48));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

export async function buildAuthorizeUrl(env: Env, kv: KV): Promise<string> {
  const { verifier, challenge } = pkcePair();
  const state = b64url(randomBytes(16));
  await kv.set(`pkce:${state}`, { verifier, created: Date.now() });
  const u = new URL("https://accounts.spotify.com/authorize");
  u.search = new URLSearchParams({
    client_id: env.SPOTIFY_CLIENT_ID, response_type: "code",
    redirect_uri: env.SPOTIFY_REDIRECT_URI, code_challenge_method: "S256",
    code_challenge: challenge, state, scope: SCOPES.join(" "),
  }).toString();
  return u.toString();
}

export interface TokenSet { access_token: string; refresh_token: string; expires_at: number; }

async function tokenRequest(body: Record<string, string>, fetchFn: typeof fetch) {
  const r = await fetchFn("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
  if (!r.ok) throw new Error(`Spotify token error ${r.status}`);
  return (await r.json()) as { access_token: string; refresh_token?: string; expires_in: number };
}

export async function handleCallback(env: Env, kv: KV, code: string, state: string, fetchFn = fetch) {
  const p = (await kv.get(`pkce:${state}`)) as { verifier: string; created: number } | null;
  if (!p || Date.now() - p.created > 10 * 60_000) throw new Error("Invalid or expired state");
  await kv.set(`pkce:${state}`, null);
  const t = await tokenRequest({
    grant_type: "authorization_code", code, redirect_uri: env.SPOTIFY_REDIRECT_URI,
    client_id: env.SPOTIFY_CLIENT_ID, code_verifier: p.verifier,
  }, fetchFn);
  const set: TokenSet = { access_token: t.access_token, refresh_token: t.refresh_token!, expires_at: Date.now() + t.expires_in * 1000 };
  await kv.set("tokens", set);
}

export async function getAccessToken(env: Env, kv: KV, fetchFn = fetch): Promise<string> {
  const t = (await kv.get("tokens")) as TokenSet | null;
  if (!t?.refresh_token) throw new Error("Spotify not connected. Visit /auth/start first.");
  if (t.expires_at - 60_000 > Date.now()) return t.access_token;
  const n = await tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: env.SPOTIFY_CLIENT_ID }, fetchFn);
  const next: TokenSet = { access_token: n.access_token, refresh_token: n.refresh_token ?? t.refresh_token, expires_at: Date.now() + n.expires_in * 1000 };
  await kv.set("tokens", next);
  return next.access_token;
}
