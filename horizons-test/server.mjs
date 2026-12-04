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
// Failure-case modes (documented in docs/failure-cases.md):
// SSI_NO_REFRESH=1              Cases A and L: issue a short-lived access token and NO refresh_token
//                               (refresh_token also dropped from grant_types_supported and DCR grant_types).
//                               An expired token's 401 also carries error_description="The access token expired".
// SSI_REFRESH_DELAY_MS          Delay in ms before answering a refresh_token grant (default 0).
// SSI_ROTATE_REFRESH=0          Do not rotate: return the same refresh token and do not mark it used.
//                               Default is 1 (one-time-use / rotating), which Case B relies on.
// SSI_REUSE_REVOKES_FAMILY=1    If a used refresh token is presented again, revoke the whole family
//                               (all access and refresh tokens that share that family), per OAuth 2.1
//                               refresh-token reuse detection. Default 0: only that request fails.
// SSI_REFRESH_ERROR             HTTP status to return for a refresh_token grant (e.g. 503). 0 = off.
// SSI_REFRESH_FAIL_TIMES        How many refresh attempts return SSI_REFRESH_ERROR before succeeding.
//                               If SSI_REFRESH_ERROR is set and this is unset, every refresh fails.
// SSI_EXPIRED_STATUS            HTTP status the MCP resource uses when the access token is expired
//                               (default 401, as the spec requires). 403/429 are "misbehaving server" cases.
const NO_REFRESH = process.env.SSI_NO_REFRESH === "1";
const GRANT_TYPES = NO_REFRESH ? ["authorization_code"] : ["authorization_code", "refresh_token"];
const REFRESH_DELAY_MS = Number(process.env.SSI_REFRESH_DELAY_MS || 0);
const ROTATE_REFRESH = process.env.SSI_ROTATE_REFRESH !== "0";
const REUSE_REVOKES_FAMILY = process.env.SSI_REUSE_REVOKES_FAMILY === "1";
const REFRESH_ERROR = Number(process.env.SSI_REFRESH_ERROR || 0);
const REFRESH_FAIL_TIMES_ENV = process.env.SSI_REFRESH_FAIL_TIMES;
let refreshErrorStatus = REFRESH_ERROR;
let refreshFailsLeft = REFRESH_ERROR
  ? (REFRESH_FAIL_TIMES_ENV == null ? Number.POSITIVE_INFINITY : Number(REFRESH_FAIL_TIMES_ENV))
  : 0;
const EXPIRED_STATUS_DEFAULT = Number(process.env.SSI_EXPIRED_STATUS || 401);
let expiredStatus = EXPIRED_STATUS_DEFAULT;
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
const access = new Map();    // token hash -> {client_id, exp, gen, family}
const refresh = new Map();   // token hash -> {client_id, exp, gen, used, family}
let gen = 1;                 // revoke switch bumps this; anything from an older generation is dead
let autoApprove = true;      // sign-in page approves instantly (test harness acts as the user)
let denySignIn = false;
let lastRegistration = null; // grant type names / scope the client asked for (no secrets)
const stats = { discovery_served: 0, refresh_requested: 0, expired_401: 0, registered: 0, codes: 0, access_issued: 0, refresh_used: 0, refresh_rejected: 0, refresh_5xx: 0, family_revokes: 0, mcp_401: 0, mcp_ok: 0, revokes: 0, tool_calls: 0 };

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

function mintTokens(client_id, family = null) {
  const fam = family || rnd(16);
  const a = rnd();
  let r = null;
  access.set(sha(a), { client_id, exp: now() + ACCESS_TTL, gen, family: fam, refresh_issued: !NO_REFRESH });
  if (!NO_REFRESH) {
    r = rnd();
    refresh.set(sha(r), { client_id, exp: now() + REFRESH_TTL, gen, used: false, family: fam });
  }
  stats.access_issued++;
  saveRefreshStore();
  return { a, r, family: fam };
}

function revokeFamily(family, reason) {
  if (!family) return 0;
  let n = 0;
  for (const rec of refresh.values()) {
    if (rec.family === family && rec.gen === gen) { rec.gen = -1; n++; }
  }
  for (const rec of access.values()) {
    if (rec.family === family && rec.gen === gen) { rec.gen = -1; n++; }
  }
  stats.family_revokes++;
  saveRefreshStore();
  ev("family_revoked", { family_fp: fp(family), reason, tokens_marked: n });
  return n;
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
    ev("token_issued", { grant: "authorization_code", client_id: rec.client_id, access_fp: fp(a), refresh_fp: r ? fp(r) : null, refresh_issued: !!r, refresh_token_in_response: !!r, expires_in: ADVERTISED_TTL, access_ttl: ACCESS_TTL });
    return send(res, 200, tokenBody(a, r));
  }
  if (b.grant_type === "refresh_token") {
    stats.refresh_requested++;
    ev("refresh_requested", { refresh_fp: fp(b.refresh_token || ""), no_refresh_mode: NO_REFRESH });
    if (REFRESH_DELAY_MS > 0) await new Promise((r) => setTimeout(r, REFRESH_DELAY_MS));
    if (refreshErrorStatus && refreshFailsLeft > 0) {
      refreshFailsLeft--;
      stats.refresh_5xx++;
      ev("refresh_5xx", { status: refreshErrorStatus, remaining: Number.isFinite(refreshFailsLeft) ? refreshFailsLeft : "inf", refresh_fp: fp(b.refresh_token || "") });
      return send(res, refreshErrorStatus, { error: "temporarily_unavailable", error_description: "injected refresh failure" });
    }
    const h = sha(b.refresh_token || ""), rec = refresh.get(h);
    if (!rec || rec.gen !== gen || rec.exp < now() || rec.used) {
      const reason = !rec ? "unknown" : rec.gen !== gen ? "revoked" : rec.used ? "reused" : "expired";
      if (reason === "reused" && REUSE_REVOKES_FAMILY) {
        revokeFamily(rec.family, "refresh_token_reuse");
        ev("token_error", { grant: "refresh_token", error: "invalid_grant", reason: "reused_family_revoked", refresh_fp: fp(b.refresh_token || "") });
      } else {
        ev("token_error", { grant: "refresh_token", error: "invalid_grant", reason, refresh_fp: fp(b.refresh_token || "") });
      }
      stats.refresh_rejected++;
      return send(res, 400, { error: "invalid_grant" });
    }
    if (!ROTATE_REFRESH) {
      // Same refresh token stays valid. Mint a new access token only.
      const a = rnd();
      access.set(sha(a), { client_id: rec.client_id, exp: now() + ACCESS_TTL, gen, family: rec.family, refresh_issued: true });
      stats.access_issued++; stats.refresh_used++; saveRefreshStore();
      ev("token_issued", { grant: "refresh_token", client_id: rec.client_id, access_fp: fp(a), refresh_fp: fp(b.refresh_token), from_refresh_fp: fp(b.refresh_token), rotated: false, expires_in: ADVERTISED_TTL });
      return send(res, 200, tokenBody(a, b.refresh_token));
    }
    rec.used = true; stats.refresh_used++; saveRefreshStore();
    const { a, r } = mintTokens(rec.client_id, rec.family);
    ev("token_issued", { grant: "refresh_token", client_id: rec.client_id, access_fp: fp(a), refresh_fp: r ? fp(r) : null, from_refresh_fp: fp(b.refresh_token), rotated: true, expires_in: ADVERTISED_TTL });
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
    const status = reason === "expired" ? expiredStatus : 401;
    stats.mcp_401++;
    const exp = reason === "expired" ? { expired_s_ago: now() - rec.exp, refresh_issued: !!rec.refresh_issued } : {};
    if (reason === "expired") stats.expired_401++;
    ev("mcp_401", { reason, status, token_fp: m ? fp(m[1]) : null, methods, ...exp });
    const headers = {};
    if (status === 401 || status === 403) {
      const desc = NO_REFRESH && reason === "expired" ? ', error_description="The access token expired"' : "";
      headers["WWW-Authenticate"] = `Bearer resource_metadata="${rm}"${m ? ', error="invalid_token"' : ""}${desc}`;
    }
    if (status === 429) headers["Retry-After"] = "1";
    return send(res, status, { error: "invalid_token", error_description: reason }, headers);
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
  if (url.pathname === "/_test/state") return send(res, 200, {
    gen, autoApprove, denySignIn, access_ttl: ACCESS_TTL, advertised_ttl: ADVERTISED_TTL,
    no_refresh: NO_REFRESH, refresh_delay_ms: REFRESH_DELAY_MS, rotate_refresh: ROTATE_REFRESH,
    reuse_revokes_family: REUSE_REVOKES_FAMILY, refresh_error: refreshErrorStatus,
    refresh_fails_left: Number.isFinite(refreshFailsLeft) ? refreshFailsLeft : "inf",
    expired_status: expiredStatus, access_tokens: access.size, refresh_tokens: refresh.size,
    stats, clients: clients.size, last_registration: lastRegistration, now: new Date().toISOString(),
  });
  if (url.pathname === "/_test/revoke") { gen++; stats.revokes++; saveRefreshStore(); ev("revoke", { gen }); return send(res, 200, { revoked: true, gen }); }
  if (url.pathname === "/_test/revoke-latest-family") {
    const recs = [...refresh.values()].filter((r) => r.gen === gen && !r.used);
    const fam = recs.at(-1)?.family || [...refresh.values()].at(-1)?.family;
    if (!fam) return send(res, 404, { error: "no_family" });
    const n = revokeFamily(fam, "control");
    return send(res, 200, { revoked: true, tokens_marked: n });
  }
  if (url.pathname === "/_test/refresh-error") {
    refreshErrorStatus = Number(url.searchParams.get("status") || 0);
    const times = url.searchParams.get("times");
    refreshFailsLeft = refreshErrorStatus ? (times == null ? Number.POSITIVE_INFINITY : Number(times)) : 0;
    ev("refresh_error_set", { status: refreshErrorStatus, times: Number.isFinite(refreshFailsLeft) ? refreshFailsLeft : "inf" });
    return send(res, 200, { refresh_error: refreshErrorStatus, refresh_fails_left: Number.isFinite(refreshFailsLeft) ? refreshFailsLeft : "inf" });
  }
  if (url.pathname === "/_test/expired-status") {
    expiredStatus = Number(url.searchParams.get("status") || 401);
    ev("expired_status_set", { status: expiredStatus });
    return send(res, 200, { expired_status: expiredStatus });
  }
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
    if (p.startsWith("/.well-known/oauth-protected-resource")) {
      stats.discovery_served++; ev("discovery_served", { kind: "protected_resource", path: p });
      return send(res, 200, { resource: `${BASE}/mcp`, authorization_servers: [BASE], bearer_methods_supported: ["header"], scopes_supported: ["mcp"] });
    }
    if (p.startsWith("/.well-known/oauth-authorization-server") || p.startsWith("/.well-known/openid-configuration")) {
      stats.discovery_served++; ev("discovery_served", { kind: "authorization_server", path: p, grant_types_supported: GRANT_TYPES });
      return send(res, 200, {
        issuer: BASE, authorization_endpoint: `${BASE}/authorize`, token_endpoint: `${BASE}/token`, registration_endpoint: `${BASE}/register`,
        response_types_supported: ["code"], grant_types_supported: GRANT_TYPES, code_challenge_methods_supported: ["S256"],
        token_endpoint_auth_methods_supported: ["none"], scopes_supported: ["mcp"] });
    }
    if (p === "/register" && req.method === "POST") {
      const b = JSON.parse((await readBody(req)).toString() || "{}");
      const id = "ssi_" + rnd(9);
      clients.set(id, { redirect_uris: b.redirect_uris || [], name: b.client_name });
      // What the client asked for: grant type names and the scope string only (a DCR body for auth method "none" has no secrets).
      lastRegistration = {
        requested_grant_types: Array.isArray(b.grant_types) ? b.grant_types.map(String).slice(0, 10) : null,
        requested_scope: typeof b.scope === "string" ? b.scope.slice(0, 200) : null,
        registered_grant_types: GRANT_TYPES,
      };
      stats.registered++; ev("client_registered", { client_id: id, name: b.client_name, redirect_uris: b.redirect_uris, ...lastRegistration });
      return send(res, 201, { client_id: id, client_id_issued_at: now(), redirect_uris: b.redirect_uris, token_endpoint_auth_method: "none", grant_types: GRANT_TYPES, response_types: ["code"], client_name: b.client_name });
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
      stats.codes++; ev("authorize_approved", { client_id: q.get("client_id"), requested_scope: (q.get("scope") || "").slice(0, 200) || null });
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
  ev("server_started", { port: PORT, access_ttl: ACCESS_TTL, advertised_ttl: ADVERTISED_TTL, no_refresh: NO_REFRESH, refresh_delay_ms: REFRESH_DELAY_MS, rotate_refresh: ROTATE_REFRESH, reuse_revokes_family: REUSE_REVOKES_FAMILY, refresh_error: refreshErrorStatus, expired_status: expiredStatus, pid: process.pid, refresh_loaded: refresh.size });
  console.log(`still-signed-in test server on ${BASE} (access ttl ${ACCESS_TTL}s, advertised ${ADVERTISED_TTL}s)`);
});
