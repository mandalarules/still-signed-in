// Protocol-level smoke test of the test server (no AI client). Never prints tokens.
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
const B = "http://127.0.0.1:8788";
const CTL = readFileSync(new URL("./logs/control-token.txt", import.meta.url), "utf8").trim();
const ctl = (p) => fetch(B + p, { headers: { "x-control": CTL } }).then((r) => r.json());
const res = [];
const check = (n, ok, extra = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (extra ? " " + extra : "")); };
const rpc = (tok, body) => fetch(B + "/mcp", { method: "POST", headers: { authorization: "Bearer " + tok, "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify(body) });
async function signIn() {
  const redirect = "http://127.0.0.1:9/cb";
  const reg = await (await fetch(B + "/register", { method: "POST", body: JSON.stringify({ client_name: "smoke", redirect_uris: [redirect] }) })).json();
  const ver = randomBytes(32).toString("base64url"), ch = createHash("sha256").update(ver).digest("base64url");
  const a = await fetch(`${B}/authorize?response_type=code&client_id=${reg.client_id}&redirect_uri=${encodeURIComponent(redirect)}&code_challenge=${ch}&code_challenge_method=S256&state=xyz`, { redirect: "manual" });
  const loc = new URL(a.headers.get("location"));
  const t = await fetch(B + "/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code: loc.searchParams.get("code"), client_id: reg.client_id, redirect_uri: redirect, code_verifier: ver }) });
  return { client_id: reg.client_id, state: loc.searchParams.get("state"), tok: await t.json(), status: t.status };
}
const refreshWith = (client_id, rt) => fetch(B + "/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: rt, client_id }) });
const pr = await fetch(B + "/.well-known/oauth-protected-resource/mcp"); check("discovery: protected-resource", pr.ok);
const unauth = await rpc("nope", { jsonrpc: "2.0", id: 1, method: "ping" });
check("unauthenticated -> 401 with resource_metadata", unauth.status === 401 && /resource_metadata/.test(unauth.headers.get("www-authenticate") || ""));
const s = await signIn(); check("authorize+PKCE+token", s.status === 200 && s.state === "xyz" && s.tok.expires_in === 120);
const list = await (await rpc(s.tok.access_token, { jsonrpc: "2.0", id: 2, method: "tools/list" })).json(); check("tools/list has 9 tools", list.result?.tools?.length === 9);
const call = await (await rpc(s.tok.access_token, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "recommendation_log", arguments: { action: "read" } } })).json(); check("tools/call recommendation_log", call.result?.isError === false);
const call2 = await (await rpc(s.tok.access_token, { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "get_taste_profile", arguments: {} } })).json(); check("tools/call get_taste_profile (fake Spotify)", call2.result?.isError === false);
const r1 = await refreshWith(s.client_id, s.tok.refresh_token); const t2 = await r1.json(); check("refresh -> new tokens (rotating)", r1.status === 200 && t2.access_token !== s.tok.access_token);
const reuse = await refreshWith(s.client_id, s.tok.refresh_token); check("old refresh token rejected", reuse.status === 400);
await ctl("/_test/revoke");
check("after revoke: access token -> 401", (await rpc(t2.access_token, { jsonrpc: "2.0", id: 5, method: "ping" })).status === 401);
check("after revoke: refresh -> invalid_grant", (await refreshWith(s.client_id, t2.refresh_token)).status === 400);
const s2 = await signIn(); check("re-sign-in works after revoke", s2.status === 200 && (await rpc(s2.tok.access_token, { jsonrpc: "2.0", id: 6, method: "ping" })).status === 200);
if (process.argv.includes("--expiry")) { console.log("waiting 125s for expiry..."); await new Promise((r) => setTimeout(r, 125000)); check("expired access token -> 401", (await rpc(s2.tok.access_token, { jsonrpc: "2.0", id: 7, method: "ping" })).status === 401); const r = await refreshWith(s2.client_id, s2.tok.refresh_token); check("refresh after expiry works", r.status === 200); }
console.log(res.every(Boolean) ? "ALL PASS" : "SOME FAILED"); process.exit(res.every(Boolean) ? 0 : 1);
