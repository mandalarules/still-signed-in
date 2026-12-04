#!/usr/bin/env python3
"""HTTP-only checks of the failure-case switches. No Claude or Codex. No secrets printed."""
import json, os, sys, time, urllib.parse, urllib.request
from hashlib import sha256
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import server_ctl

PORT = int(os.environ.get("SSI_PORT", "8789"))
BASE = f"http://127.0.0.1:{PORT}"

def post(path, data=None, headers=None, form=None):
    h = dict(headers or {})
    if form is not None:
        body = urllib.parse.urlencode(form).encode()
        h.setdefault("Content-Type", "application/x-www-form-urlencoded")
    elif data is not None:
        body = json.dumps(data).encode()
        h.setdefault("Content-Type", "application/json")
    else:
        body = None
    req = urllib.request.Request(BASE + path, data=body, headers=h, method="POST" if body is not None or path.startswith("/_test/") else "GET")
    if path.startswith("/_test/") and "x-control" not in {k.lower() for k in h}:
        req.add_header("x-control", Path(server_ctl.CONTROL_FILE).read_text().strip())
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            raw = r.read()
            return r.status, json.loads(raw.decode()) if raw else {}, dict(r.headers)
    except urllib.error.HTTPError as e:
        raw = e.read()
        try:
            body = json.loads(raw.decode()) if raw else {}
        except Exception:
            body = {"_raw": raw.decode()[:200]}
        return e.code, body, dict(e.headers)

def get(path):
    with urllib.request.urlopen(BASE + path, timeout=10) as r:
        return r.status, json.loads(r.read().decode())

LAST_REG = {}
def signup(reg_extra=None):
    st, body = get("/.well-known/oauth-authorization-server")
    assert st == 200 and "token_endpoint" in body
    st, client, _ = post("/register", data={"redirect_uris": [f"{BASE}/cb"], "client_name": "smoke", "token_endpoint_auth_method": "none", **(reg_extra or {})})
    assert st == 201, (st, client)
    LAST_REG.clear(); LAST_REG.update(client)
    cid = client["client_id"]
    # verifier/challenge
    ver = "x" * 43
    ch = __import__("base64").urlsafe_b64encode(sha256(ver.encode()).digest()).decode().rstrip("=")
    # follow authorize (auto-approve)
    url = f"{BASE}/authorize?response_type=code&client_id={cid}&redirect_uri={urllib.parse.quote(BASE+'/cb')}&code_challenge={ch}&code_challenge_method=S256"
    class N(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            raise urllib.request.HTTPError(newurl, code, msg, headers, fp)
    opener = urllib.request.build_opener(N)
    try:
        opener.open(url, timeout=10)
        raise AssertionError("authorize did not redirect")
    except urllib.error.HTTPError as e:
        loc = e.headers.get("Location")
        assert e.code in (302, 303) and loc, (e.code, loc)
    code = dict(urllib.parse.parse_qsl(urllib.parse.urlparse(loc).query))["code"]
    st, tok, _ = post("/token", form={
        "grant_type": "authorization_code", "code": code, "client_id": cid,
        "redirect_uri": f"{BASE}/cb", "code_verifier": ver,
    })
    assert st == 200, (st, tok)
    return cid, tok

def mcp(token):
    return post("/mcp", data={"jsonrpc": "2.0", "id": 1, "method": "tools/list"}, headers={"Authorization": f"Bearer {token}"})

def control(path):
    return post(path, data={})

failed = []
def check(name, cond, detail=""):
    if cond:
        print("  PASS", name)
    else:
        print("  FAIL", name, detail)
        failed.append(name)

os.environ["SSI_PORT"] = str(PORT)

# --- no refresh ---
print("A no-refresh")
server_ctl.start({"SSI_NO_REFRESH": "1", "SSI_ACCESS_TTL": "60", "SSI_ADVERTISED_TTL": "60"}, clear_events=True)
cid, tok = signup()
check("no refresh_token in body", "refresh_token" not in tok, list(tok))
st, body = get("/.well-known/oauth-authorization-server")
check("grant_types omits refresh_token", "refresh_token" not in body.get("grant_types_supported", []), body.get("grant_types_supported"))
st, mcp_body, _ = mcp(tok["access_token"])
check("access works at first", st == 200, st)
server_ctl.stop()

# --- rotate + family revoke ---
print("F family revoke")
server_ctl.start({"SSI_REUSE_REVOKES_FAMILY": "1", "SSI_ACCESS_TTL": "120", "SSI_ADVERTISED_TTL": "120"}, clear_events=True)
cid, tok = signup()
rt = tok["refresh_token"]
st1, t1, _ = post("/token", form={"grant_type": "refresh_token", "refresh_token": rt, "client_id": cid})
check("first refresh ok", st1 == 200 and t1.get("refresh_token") and t1["refresh_token"] != rt, st1)
st2, t2, _ = post("/token", form={"grant_type": "refresh_token", "refresh_token": rt, "client_id": cid})
check("reuse is invalid_grant", st2 == 400 and t2.get("error") == "invalid_grant", (st2, t2))
# winner's new refresh should now also be dead
st3, t3, _ = post("/token", form={"grant_type": "refresh_token", "refresh_token": t1["refresh_token"], "client_id": cid})
check("family revoked: new refresh also dead", st3 == 400, (st3, t3))
# winner's new access should also be dead
st4, t4, _ = mcp(t1["access_token"])
check("family revoked: new access also dead", st4 == 401, st4)
server_ctl.stop()

# --- without family revoke, winner lives ---
print("B reuse is local only")
server_ctl.start({"SSI_ACCESS_TTL": "120", "SSI_ADVERTISED_TTL": "120"}, clear_events=True)
cid, tok = signup()
rt = tok["refresh_token"]
st1, t1, _ = post("/token", form={"grant_type": "refresh_token", "refresh_token": rt, "client_id": cid})
st2, t2, _ = post("/token", form={"grant_type": "refresh_token", "refresh_token": rt, "client_id": cid})
st3, t3, _ = post("/token", form={"grant_type": "refresh_token", "refresh_token": t1["refresh_token"], "client_id": cid})
check("lenient reuse: second request fails", st2 == 400, st2)
check("lenient reuse: winner's new token still works", st3 == 200, (st3, t3))
server_ctl.stop()

# --- 5xx then success ---
print("G refresh 5xx")
server_ctl.start({"SSI_REFRESH_ERROR": "503", "SSI_REFRESH_FAIL_TIMES": "2", "SSI_ACCESS_TTL": "120"}, clear_events=True)
cid, tok = signup()
rt = tok["refresh_token"]
st1, t1, _ = post("/token", form={"grant_type": "refresh_token", "refresh_token": rt, "client_id": cid})
st2, t2, _ = post("/token", form={"grant_type": "refresh_token", "refresh_token": rt, "client_id": cid})
st3, t3, _ = post("/token", form={"grant_type": "refresh_token", "refresh_token": rt, "client_id": cid})
check("first refresh 503", st1 == 503, st1)
check("second refresh 503", st2 == 503, st2)
check("third refresh succeeds and rotates", st3 == 200 and t3.get("refresh_token"), (st3, list(t3)))
server_ctl.stop()

# --- no rotate ---
print("I no rotate")
server_ctl.start({"SSI_ROTATE_REFRESH": "0", "SSI_ACCESS_TTL": "120"}, clear_events=True)
cid, tok = signup()
rt = tok["refresh_token"]
st1, t1, _ = post("/token", form={"grant_type": "refresh_token", "refresh_token": rt, "client_id": cid})
st2, t2, _ = post("/token", form={"grant_type": "refresh_token", "refresh_token": rt, "client_id": cid})
check("refresh returns same token", st1 == 200 and t1.get("refresh_token") == rt, (st1, t1.get("refresh_token") == rt))
check("same token still works a second time", st2 == 200 and t2.get("refresh_token") == rt, st2)
server_ctl.stop()

# --- expiry as 403 ---
print("J expiry 403")
server_ctl.start({"SSI_EXPIRED_STATUS": "403", "SSI_ACCESS_TTL": "1", "SSI_ADVERTISED_TTL": "600"}, clear_events=True)
cid, tok = signup()
time.sleep(2)
st, body, hdrs = mcp(tok["access_token"])
check("expired access is 403", st == 403, st)
check("body still says invalid_token", body.get("error") == "invalid_token", body)
check("no error_description in header outside no-refresh mode", "error_description" not in hdrs.get("WWW-Authenticate", ""), hdrs.get("WWW-Authenticate"))
server_ctl.stop()

# --- L: no refresh, honest lifetime (short TTL here so the smoke stays fast) ---
print("L no-refresh, honest lifetime")
server_ctl.start({"SSI_NO_REFRESH": "1", "SSI_ACCESS_TTL": "2", "SSI_ADVERTISED_TTL": "2"}, clear_events=True)
cid, tok = signup({"grant_types": ["authorization_code", "refresh_token"], "scope": "mcp offline_access"})
st, body = get("/.well-known/oauth-authorization-server")
check("L: metadata omits refresh_token", "refresh_token" not in body.get("grant_types_supported", []), body.get("grant_types_supported"))
check("L: registration omits refresh_token", "refresh_token" not in LAST_REG.get("grant_types", []), LAST_REG.get("grant_types"))
check("L: token response has no refresh_token", "refresh_token" not in tok, list(tok))
check("L: expires_in is the real lifetime", tok.get("expires_in") == 2, tok.get("expires_in"))
st1, t1, _ = post("/token", form={"grant_type": "refresh_token", "refresh_token": "smoke-not-a-real-token", "client_id": cid})
check("L: refresh grant is rejected", st1 == 400 and t1.get("error") in ("invalid_grant", "unsupported_grant_type"), (st1, t1))
time.sleep(3)
st, body, hdrs = mcp(tok["access_token"])
wa = hdrs.get("WWW-Authenticate", "")
check("L: expired access is 401", st == 401, st)
check("L: header has invalid_token + error_description", 'error="invalid_token"' in wa and 'error_description="The access token expired"' in wa, wa)
evs = [json.loads(l) for l in Path(server_ctl.EVENT_LOG).read_text().splitlines() if l.strip()]
reg = next((e for e in evs if e["type"] == "client_registered"), {})
check("L: registration logs requested grant types and scope", "refresh_token" in (reg.get("requested_grant_types") or []) and "offline_access" in (reg.get("requested_scope") or ""), reg)
check("L: discovery logged", any(e["type"] == "discovery_served" and e.get("kind") == "authorization_server" for e in evs))
ti = next((e for e in evs if e["type"] == "token_issued"), {})
check("L: token_issued says refresh_token_in_response false", ti.get("refresh_token_in_response") is False and ti.get("expires_in") == 2, ti)
check("L: refresh_requested logged in no-refresh mode", any(e["type"] == "refresh_requested" and e.get("no_refresh_mode") for e in evs))
x = next((e for e in evs if e["type"] == "mcp_401" and e.get("reason") == "expired"), {})
check("L: expired 401 logs seconds since expiry and refresh_issued false", isinstance(x.get("expired_s_ago"), int) and x.get("refresh_issued") is False, x)
server_ctl.stop()

print("FAILED" if failed else "ALL SMOKE PASSED", failed)
sys.exit(1 if failed else 0)
