"""Shared helpers for Still Signed In. Tokens are never printed or saved: scrub() is applied to everything written to disk."""
import json, os, re, subprocess, time, urllib.request, datetime
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
EVENTS = ROOT + "/logs/server-events.jsonl"
PORT = int(os.environ.get("SSI_PORT", "8788"))   # trial runs use 8789 so they never collide with a server on 8788
BASE = f"http://127.0.0.1:{PORT}"
HOME = os.path.expanduser("~")

def scrub(s):
    if s is None: return s
    s = re.sub(r"https?://127\.0\.0\.1:\d+/(authorize|callback)\S*", r"<\1-url>", s)
    s = re.sub(r"(code|state|code_challenge|code_verifier|access_token|refresh_token|Bearer)[=: \"]+[A-Za-z0-9_\-\.]{12,}", r"\1=<scrubbed>", s)
    s = re.sub(r"\b[A-Za-z0-9_\-]{40,}\b", "<scrubbed>", s)
    return s

def control_token():
    return open(ROOT + "/logs/control-token.txt").read().strip()

def control(path):
    req = urllib.request.Request(BASE + path, headers={"x-control": control_token()})
    return json.load(urllib.request.urlopen(req, timeout=10))

def events_since(ts_ms):
    out = []
    if not os.path.exists(EVENTS): return out
    for line in open(EVENTS):
        try: e = json.loads(line)
        except Exception: continue
        if e.get("ts", 0) >= ts_ms: out.append(e)
    return out

def now_ms(): return int(time.time() * 1000)

def summarize(evs):
    c = {}
    for e in evs:
        k = e["type"]
        if k == "mcp_401": k += ":" + e.get("reason", "")
        if k == "token_issued": k += ":" + e.get("grant", "")
        if k == "token_error": k += ":" + e.get("grant", "") + ":" + e.get("reason", e.get("error", ""))
        c[k] = c.get(k, 0) + 1
    tool_ok = sum(1 for e in evs if e["type"] == "mcp_ok" and any(m.startswith("tools/call") for m in e.get("methods", [])))
    return {"events": c, "authorized_tool_calls": tool_ok}

def classify_call(evs, reply=""):
    """PASS = server saw an authorized tools/call. AUTH_FAIL = server saw a 401 / rejected token and no tool call.
    FALSE_FAIL = connection looked fine (no 401, no rejected token) but the model never called the tool."""
    s = summarize(evs)
    auth_trouble = any(e["type"] == "mcp_401" and e.get("methods") != ["server/discover"] or e["type"] == "token_error" for e in evs) \
        or any(e["type"] == "mcp_401" for e in evs)
    if s["authorized_tool_calls"] > 0: return "TOOL_CALLED_OK", s
    if auth_trouble or re.search(r"authenticat|authoriz|sign.?in|needs auth|/mcp", reply or "", re.I): return "AUTH_FAIL", s
    return "NO_TOOL_CALL_FALSE_FAIL", s

def early_expiry_outcome(attempts, re_signin_used=False):
    """Classify step 6b: (a) auto-refresh on 401 in one attempt, (b) needed a retry prompt,
    (c) required a re-sign-in, (d) broke. False-failure retries are not counted as (b)."""
    def saw_stale_401(evs):
        return any(e["type"] == "mcp_401" and e.get("reason") in ("expired", "unknown_token") for e in evs)
    def refreshed(evs):
        return any(e["type"] == "token_issued" and e.get("grant") == "refresh_token" for e in evs)
    real = [a for a in attempts if a.get("classification") != "NO_TOOL_CALL_FALSE_FAIL"]
    false_failures = sum(1 for a in attempts if a.get("classification") == "NO_TOOL_CALL_FALSE_FAIL")
    if re_signin_used:
        last_ok = attempts and attempts[-1].get("classification") == "TOOL_CALLED_OK"
        return ("c" if last_ok else "d"), false_failures
    if not real:
        return "d", false_failures
    first, last = real[0], real[-1]
    evs = []
    # attempts store summarize() under server; also allow raw events
    if last.get("classification") == "TOOL_CALLED_OK" and first is last:
        ev_summary = (first.get("server") or {}).get("events") or {}
        stale = any(k.startswith("mcp_401:expired") or k.startswith("mcp_401:unknown_token") for k in ev_summary)
        did_refresh = any(k.startswith("token_issued:refresh_token") for k in ev_summary)
        if stale and (did_refresh or last["classification"] == "TOOL_CALLED_OK"):
            return "a", false_failures
        if did_refresh and not stale:
            # refreshed without a 401 — client still recovered, but this is not the 401 path
            return "a-no-401", false_failures
        if last["classification"] == "TOOL_CALLED_OK":
            return "a-no-401", false_failures
    if last.get("classification") == "TOOL_CALLED_OK" and first is not last:
        return "b", false_failures
    return "d", false_failures

def sh(cmd, env=None, timeout=300):
    e = dict(os.environ); e.update(env or {})
    p = subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=timeout, env=e)
    return p.returncode, p.stdout + p.stderr

def iso(): return datetime.datetime.now().astimezone().isoformat(timespec="seconds")
