// Still Signed In: TEST COPY of the Horizons MCP server.
// - Real MCP handler + tools copied from music-discovery (src/), but backed by an in-memory KV and a FAKE Spotify
//   (no network, no Netlify Blobs, no live data). It can never reach the live Horizons server or its storage.
// - Adds a real OAuth 2.1 authorization server: discovery (RFC 9728 / 8414), dynamic client registration (RFC 7591),
//   authorization code + PKCE S256, refresh tokens (rotating), short-lived access tokens, and a revoke switch.
// - Binds 127.0.0.1 only. Tokens are never logged (only a 6-char sha256 fingerprint).
import http from "node:http";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { handleMcp } from "./src/mcp.ts";
import { MemoryKV } from "./src/store.ts";
import { Spotify } from "./src/spotify.ts";

const PORT = Number(process.env.SSI_PORT || 8788);
const BASE = `http://127.0.0.1:${PORT}`;
const ACCESS_TTL = Number(process.env.SSI_ACCESS_TTL || 120);       // seconds until the server actually rejects the access token
const ADVERTISED_TTL = Number(process.env.SSI_ADVERTISED_TTL || ACCESS_TTL); // expires_in told to the client (may be longer: early-expiry test)
const REFRESH_TTL = Number(process.env.SSI_REFRESH_TTL || 3600);
// Failure-case modes (trial/failure-cases):
// SSI_NO_REFRESH=1      Case A: the token endpoint issues a short-lived access token and NO refresh_token
//                       (refresh_token also dropped from grant_types_supported), like servers that never issue one.
// SSI_REFRESH_DELAY_MS  optional delay before answering a refresh_token grant (default 0), to mimic a slow server.
// Refresh tokens are always one-time-use (rotating): reusing an already-used refresh token fails with invalid_grant
// (event reason "reused"). Case B relies on this.
const NO_REFRESH = process.env.SSI_NO_REFRESH === "1";
const REFRESH_DELAY_MS = Number(process.env.SSI_REFRESH_DELAY_MS || 0);
const EVENT_LOG = process.env.SSI_EVENT_LOG || new URL("../logs/server-events.jsonl", import.meta.url).pathname;
const CONTROL_FILE = process.env.SSI_CONTROL_FILE || new URL("../logs/control-token.txt", import.meta.url).pathname;
const REFRESH_STORE = process.env.SSI_REFRESH_STORE || new URL("../logs/refresh-store.json", import.meta.url).pathname;
const PID_FILE = process.env.SSI_PID_FILE || new URL("../logs/server.pid", import.meta.url).pathname;
mkdirSync(dirname(EVENT_LOG), { recursive: true });
const INTERNAL = randomBytes(24).toString("hex"); // satisfies the copied handler's bearer check after OAuth passes
const CONTROL = randomBytes(16).toString("hex");
writeFileSync(CONTROL_FILE, CONTROL, { mode: 0o600 });

const sha = (s) => createHash("sha256").update(s).digest("hex");
const fp = (s) => sha(s).slice(0, 6);
const now = () => Math.floor(Date.now() / 1000);
const rnd = (n = 32) => randomBytes(n).toString("base64url");
function ev(type, data = {}) {
  appendFileSync(EVENT_LOG, JSON.stringify({ t: new Date().toISOString(), ts: Date.now(), type, ...data }) + "\n");
}

// ---- state ----
const clients = new Map();   // client_id -> {redirect_uris, name}
const codes = new Map();     // code hash -> {client_id, redirect_uri, challenge, exp, gen}
const access = new Map();    // token hash -> {client_id, exp, gen}
const refresh = new Map();   // token hash -> {client_id, exp, gen, used}
let gen = 1;                 // revoke switch bumps this; anything from an older generation is dead
let autoApprove = true;      // sign-in page approves instantly (test harness acts as the user)
let denySignIn = false;
const stats = { registered: 0, codes: 0, access_issued: 0, refresh_used: 0, refresh_rejected: 0, mcp_401: 0, mcp_ok: 0, revokes: 0, tool_calls: 0 };

function loadRefreshStore() {
  if (!existsSync(REFRESH_STORE)) return;
  try {
    const d = JSON.parse(readFileSync(REFRESH_STORE, "utf8"));
    if (Number.isFinite(d.gen)) gen = d.gen;
    for (const [h, rec] of (d.refresh || [])) refresh.set(h, rec);
    ev("refresh_store_loaded", { gen, refresh_count: refresh.size });
  } catch (e) { ev("refresh_store_error", { message: String(e?.message || e) }); }
}
function saveRefreshStore() {
  // Hashes and metadata only — never raw tokens.
  writeFileSync(REFRESH_STORE, JSON.stringify({ gen, refresh: [...refresh.entries()] }), { mode: 0o600 });
}

const fakeFetch = async (input) => {
  const u = new URL(String(input)); const p = u.pathname;
  const art = (n, g) => ({ name: n, uri: `spotify:artist:${n}`, genres: g });
  const tr = (id, n, a) => ({ id, name: n, uri: `spotify:track:${id}`, artists: [{ name: a }], album: { name: "Album " + id, uri: `spotify:album:a${id}`, release_date: "1999" } });
  const ok = (o) => new Response(JSON.stringify(o), { status: 200 });
  if (p.endsWith("/me/top/artists")) return ok({ items: [art("Sade", ["quiet storm"]), art("Tinariwen", ["desert blues"])] });
  if (p.endsWith("/me/top/tracks")) return ok({ items: [tr("1", "By Your Side", "Sade")] });
  if (p.endsWith("/recently-played")) return ok({ items: [{ track: tr("1", "By Your Side", "Sade"), played_at: "2026-12-01T00:00:00Z" }] });
  if (p.endsWith("/me/albums")) return ok({ items: [] });
  if (p.endsWith("/search")) return ok({ artists: { items: [art("Sade", [])] }, tracks: { items: [tr("1", "By Your Side", "Sade")] }, albums: { items: [] } });
  return new Response("fake spotify: not mocked " + p, { status: 404 });
};
const kv = new MemoryKV();
const ctx = async () => ({ kv, sp: new Spotify(async () => "fake", fakeFetch) });

// ---- helpers ----
const send = (res, status, body, headers = {}) => {
  const isObj = body !== null && typeof body === "object";
  res.writeHead(status, { ...(isObj ? { "Content-Type": "application/json" } : {}), "Cache-Control": "no-store", ...headers });
  res.end(body == null ? undefined : isObj ? JSON.stringify(body) : body);
};
const readBody = (req) => new Promise((r) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => r(Buffer.concat(c))); });
const form = (buf) => Object.fromEntries(new URLSearchParams(buf.toString()));
const rm = `${BASE}/.well-known/oauth-protected-resource/mcp`;

function mintTokens(client_id) {
  const a = rnd(), r = NO_REFRESH ? null : rnd();
  access.set(sha(a), { client_id, exp: now() + ACCESS_TTL, gen });
  if (r) refresh.set(sha(r), { client_id, exp: now() + REFRESH_TTL, gen, used: false });
  stats.access_issued++;
  saveRefreshStore();
  return { a, r };
}
const tokenBody = (a, r) => ({ access_token: a, token_type: "Bearer", expires_in: ADVERTISED_TTL, ...(r ? { refresh_token: r } : {}), scope: "mcp" });

async function token(req, res) {
  const b = form(await readBody(req));
  if (b.grant_type === "authorization_code") {
    const rec = codes.get(sha(b.code || ""));
    codes.delete(sha(b.code || ""));
    if (!rec || rec.exp < now() || rec.gen !== gen) { ev("token_error", { grant: "code", error: "invalid_grant" }); return send(res, 400, { error: "invalid_grant" }); }
    if (rec.client_id !== b.client_id || rec.redirect_uri !== b.redirect_uri) return send(res, 400, { error: "invalid_grant", error_description: "client/redirect mismatch" });
    if (!b.code_verifier || createHash("sha256").update(b.code_verifier).digest("base64url") !== rec.challenge) { ev("token_error", { grant: "code", error: "pkce_failed" }); return send(res, 400, { error: "invalid_grant", error_description: "pkce" }); }
    const { a, r } = mintTokens(rec.client_id);
    ev("token_issued", { grant: "authorization_code", client_id: rec.client_id, access_fp: fp(a), refresh_fp: r ? fp(r) : null, refresh_issued: !!r, expires_in: ADVERTISED_TTL });
    return send(res, 200, tokenBody(a, r));
  }
  if (b.grant_type === "refresh_token") {
    ev("refresh_requested", { refresh_fp: fp(b.refresh_token || "") });
    if (REFRESH_DELAY_MS > 0) await new Promise((r) => setTimeout(r, REFRESH_DELAY_MS));
    const h = sha(b.refresh_token || ""), rec = refresh.get(h);
    if (!rec || rec.gen !== gen || rec.exp < now() || rec.used) {
      stats.refresh_rejected++;
      ev("token_error", { grant: "refresh_token", error: "invalid_grant", reason: !rec ? "unknown" : rec.gen !== gen ? "revoked" : rec.used ? "reused" : "expired", refresh_fp: fp(b.refresh_token || "") });
      return send(res, 400, { error: "invalid_grant" });
    }
    rec.used = true; stats.refresh_used++; saveRefreshStore();
    const { a, r } = mintTokens(rec.client_id);
    ev("token_issued", { grant: "refresh_token", client_id: rec.client_id, access_fp: fp(a), refresh_fp: r ? fp(r) : null, from_refresh_fp: fp(b.refresh_token), expires_in: ADVERTISED_TTL });
    return send(res, 200, tokenBody(a, r));
  }
  send(res, 400, { error: "unsupported_grant_type" });
}

async function mcp(req, res, url) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || "");
  const rec = m && access.get(sha(m[1]));
  const reason = !m ? "no_token" : !rec ? "unknown_token" : rec.gen !== gen ? "revoked" : rec.exp < now() ? "expired" : null;
  let rpc = null;
  const raw = req.method === "POST" ? await readBody(req) : Buffer.alloc(0);
  try { rpc = raw.length ? JSON.parse(raw.toString()) : null; } catch {}
  const methods = (Array.isArray(rpc) ? rpc : rpc ? [rpc] : []).map((x) => x.method + (x.method === "tools/call" ? ":" + x.params?.name : ""));
  if (reason) {
    stats.mcp_401++;
    ev("mcp_401", { reason, token_fp: m ? fp(m[1]) : null, methods });
    return send(res, 401, { error: "invalid_token", error_description: reason }, { "WWW-Authenticate": `Bearer resource_metadata="${rm}"${m ? ', error="invalid_token"' : ""}` });
  }
  stats.mcp_ok++;
  const toolCalls = methods.filter((x) => x.startsWith("tools/call")).length;
  stats.tool_calls += toolCalls;
  ev("mcp_ok", { token_fp: fp(m[1]), token_age_left: rec.exp - now(), methods });
  const headers = new Headers(req.headers); headers.set("authorization", `Bearer ${INTERNAL}`);
  const r2 = new Request(`${BASE}/mcp`, { method: req.method, headers, body: req.method === "POST" ? raw : undefined });
  const out = await handleMcp(r2, INTERNAL, ctx);
  const buf = Buffer.from(await out.arrayBuffer());
  res.writeHead(out.status, Object.fromEntries(out.headers)); res.end(buf);
}

function control(req, res, url) {
  if (req.headers["x-control"] !== CONTROL) return send(res, 403, { error: "forbidden" });
  if (url.pathname === "/_test/state") return send(res, 200, { gen, autoApprove, denySignIn, access_ttl: ACCESS_TTL, advertised_ttl: ADVERTISED_TTL, no_refresh: NO_REFRESH, refresh_delay_ms: REFRESH_DELAY_MS, access_tokens: access.size, refresh_tokens: refresh.size, stats, clients: clients.size, now: new Date().toISOString() });
  if (url.pathname === "/_test/revoke") { gen++; stats.revokes++; saveRefreshStore(); ev("revoke", { gen }); return send(res, 200, { revoked: true, gen }); }
  if (url.pathname === "/_test/forget-access") { const n = access.size; access.clear(); ev("forget_access", { cleared: n }); return send(res, 200, { forgotten: n }); }
  if (url.pathname === "/_test/deny-signin") { denySignIn = url.searchParams.get("on") === "1"; ev("deny_signin", { on: denySignIn }); return send(res, 200, { denySignIn }); }
  if (url.pathname === "/_test/reset") { stats.mcp_401 = stats.mcp_ok = stats.tool_calls = 0; ev("stats_reset"); return send(res, 200, { ok: true }); }
  send(res, 404, { error: "not found" });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, BASE);
    const p = url.pathname;
    if (p === "/mcp") return await mcp(req, res, url);
    if (p.startsWith("/_test/")) return control(req, res, url);
    if (p.startsWith("/.well-known/oauth-protected-resource")) return send(res, 200, { resource: `${BASE}/mcp`, authorization_servers: [BASE], bearer_methods_supported: ["header"], scopes_supported: ["mcp"] });
    if (p.startsWith("/.well-known/oauth-authorization-server") || p.startsWith("/.well-known/openid-configuration")) return send(res, 200, {
      issuer: BASE, authorization_endpoint: `${BASE}/authorize`, token_endpoint: `${BASE}/token`, registration_endpoint: `${BASE}/register`,
      response_types_supported: ["code"], grant_types_supported: NO_REFRESH ? ["authorization_code"] : ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"], scopes_supported: ["mcp"] });
    if (p === "/register" && req.method === "POST") {
      const b = JSON.parse((await readBody(req)).toString() || "{}");
      const id = "ssi_" + rnd(9);
      clients.set(id, { redirect_uris: b.redirect_uris || [], name: b.client_name });
      stats.registered++; ev("client_registered", { client_id: id, name: b.client_name, redirect_uris: b.redirect_uris });
      return send(res, 201, { client_id: id, client_id_issued_at: now(), redirect_uris: b.redirect_uris, token_endpoint_auth_method: "none", grant_types: NO_REFRESH ? ["authorization_code"] : ["authorization_code", "refresh_token"], response_types: ["code"], client_name: b.client_name });
    }
    if (p === "/authorize") {
      const q = url.searchParams, c = clients.get(q.get("client_id"));
      if (!c || !c.redirect_uris.includes(q.get("redirect_uri"))) return send(res, 400, "bad client or redirect_uri", { "Content-Type": "text/plain" });
      if (q.get("response_type") !== "code" || q.get("code_challenge_method") !== "S256" || !q.get("code_challenge")) return send(res, 400, "PKCE S256 required", { "Content-Type": "text/plain" });
      const back = new URL(q.get("redirect_uri"));
      if (q.get("state")) back.searchParams.set("state", q.get("state"));
      if (denySignIn || !autoApprove) { back.searchParams.set("error", "access_denied"); ev("authorize_denied"); return send(res, 302, null, { Location: back.href }); }
      const code = rnd(24);
      codes.set(sha(code), { client_id: q.get("client_id"), redirect_uri: q.get("redirect_uri"), challenge: q.get("code_challenge"), exp: now() + 60, gen });
      stats.codes++; ev("authorize_approved", { client_id: q.get("client_id") });
      back.searchParams.set("code", code);
      return send(res, 302, null, { Location: back.href });
    }
    if (p === "/token" && req.method === "POST") return await token(req, res);
    send(res, 404, { error: "not found" });
  } catch (e) { ev("server_error", { message: String(e?.message || e) }); send(res, 500, { error: "server_error" }); }
});
loadRefreshStore();
server.listen(PORT, "127.0.0.1", () => {
  writeFileSync(PID_FILE, String(process.pid));
  ev("server_started", { port: PORT, access_ttl: ACCESS_TTL, advertised_ttl: ADVERTISED_TTL, no_refresh: NO_REFRESH, refresh_delay_ms: REFRESH_DELAY_MS, pid: process.pid, refresh_loaded: refresh.size });
  console.log(`still-signed-in test server on ${BASE} (access ttl ${ACCESS_TTL}s, advertised ${ADVERTISED_TTL}s)`);
});
