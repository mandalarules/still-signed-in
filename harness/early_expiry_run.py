#!/usr/bin/env python3
"""Step 6b: server-side early expiry. The test server advertises expires_in=600 but invalidates
access tokens after ~60s, so the client presents a token it still believes is valid and gets a 401.

For each run: sign in, call OK, wait past 60s, call. Outcome:
  (a) refreshed on the 401 and the call succeeded in the same attempt
  (b) needed a retry prompt (a later attempt succeeded without a new sign-in)
  (c) required a re-sign-in
  (d) broke

An optional --restart run signs in, calls OK, restarts the process (access tokens gone, refresh
token hashes reloaded from disk), then calls again.
"""
import json, os, re, sys, time, signal
sys.path.insert(0, os.path.dirname(__file__))
from common import *

ACTUAL_TTL = 60
ADVERTISED_TTL = 600

def wait_until_expired(tms_issued, actual=ACTUAL_TTL, pad=15):
    wait = max(0, (actual + pad) - (now_ms() - tms_issued) / 1000)
    time.sleep(wait)
    return wait

def last_access_issue_ms():
    last = [e["ts"] for e in events_since(0) if e["type"] == "token_issued"]
    return max(last) if last else now_ms()

def outcome_label(code):
    return {
        "a": "refreshed on the 401 and the call succeeded automatically",
        "a-no-401": "call succeeded after a refresh, but no expired-token 401 was seen",
        "b": "needed a retry prompt",
        "c": "required a re-sign-in",
        "d": "broke",
    }.get(code, code)

def classify_attempts(attempts, re_signin_used=False):
    return early_expiry_outcome(attempts, re_signin_used=re_signin_used)

def save(client, kind, run_no, payload):
    os.makedirs(ROOT + "/results", exist_ok=True)
    slug = client.lower().replace(" ", "-")
    fn = f"{ROOT}/results/{slug}-{kind}-run{run_no}-{time.strftime('%Y%m%d-%H%M%S')}.json"
    json.dump(payload, open(fn, "w"), indent=2)
    print("saved", fn)
    return fn

def restart_server():
    """Kill the in-memory server and start it again with the same env. Refresh-token hashes
    persist in logs/refresh-store.json (hashes only); access tokens do not."""
    pid_path = ROOT + "/logs/server.pid"
    pid = int(open(pid_path).read().strip()) if os.path.exists(pid_path) else None
    if pid:
        try: os.kill(pid, signal.SIGTERM)
        except OSError: pass
        # wait for port to free
        for _ in range(20):
            rc, _ = sh("lsof -nP -iTCP:8788 -sTCP:LISTEN")
            if rc != 0: break
            time.sleep(0.2)
    env = {
        "SSI_ACCESS_TTL": str(ACTUAL_TTL),
        "SSI_ADVERTISED_TTL": str(ADVERTISED_TTL),
        "PATH": os.environ.get("PATH", ""),
    }
    # start in background
    sh(f"cd {ROOT}/horizons-test && nohup ./start.sh >> {ROOT}/logs/server-early.out 2>&1 &", env=env, timeout=10)
    for _ in range(25):
        time.sleep(0.2)
        try:
            st = control("/_test/state")
            if st.get("advertised_ttl") == ADVERTISED_TTL:
                return True, st
        except Exception:
            pass
    return False, {}

def run_claude(run_no, kind="early-expiry"):
    import claude_run as C
    started = iso()
    C.reset(); control("/_test/reset")
    ver = sh(f"{C.TOK} --version", env=C.ENV)[1].strip()
    # add + sign in
    sh(f"cd {C.WORK} && {C.TOK} mcp add --transport http -s user horizons-test {BASE}/mcp", env=C.ENV)
    ok, txt = C.sign_in_interactive()
    evs_in = events_since(now_ms() - 20000)
    got_code = any(e["type"] == "token_issued" and e.get("grant") == "authorization_code" for e in evs_in) or ok
    C.stop_interactive()
    if not (ok and got_code):
        out = {"tool": "Still Signed In", "client": "Claude Code", "client_version": ver, "run": run_no,
               "variant": kind, "step": "6b", "outcome": "d", "all_pass": False, "started": started, "finished": iso(),
               "note": "sign-in failed: " + (txt or "")[:200],
               "advertised_ttl_s": ADVERTISED_TTL, "actual_ttl_s": ACTUAL_TTL}
        save("Claude Code", kind, run_no, out); return out
    # baseline call
    t0 = now_ms(); a0 = C.call_step("baseline", max_attempts=3)
    if a0[-1]["classification"] != "TOOL_CALLED_OK":
        out = {"tool": "Still Signed In", "client": "Claude Code", "client_version": ver, "run": run_no,
               "variant": kind, "step": "6b", "outcome": "d", "all_pass": False, "started": started, "finished": iso(),
               "note": "baseline call failed", "attempts_baseline": a0,
               "advertised_ttl_s": ADVERTISED_TTL, "actual_ttl_s": ACTUAL_TTL}
        save("Claude Code", kind, run_no, out); return out
    if kind == "early-expiry-restart":
        ok_r, st = restart_server()
        if not ok_r:
            out = {"tool": "Still Signed In", "client": "Claude Code", "client_version": ver, "run": run_no,
                   "variant": kind, "step": "6b-restart", "outcome": "d", "all_pass": False, "started": started, "finished": iso(),
                   "note": "server restart failed", "advertised_ttl_s": ADVERTISED_TTL, "actual_ttl_s": ACTUAL_TTL}
            save("Claude Code", kind, run_no, out); return out
        waited = 0
    else:
        waited = wait_until_expired(last_access_issue_ms())
    # first post-expiry call (one prompt). Retry only false-failures, then one auth retry, then re-sign-in.
    attempts, re_signin = [], False
    t1 = now_ms()
    r = C.headless_call(C.PROMPT)
    cls, summ = classify_call(events_since(t1 - 500), r["result"])
    attempts.append({"attempt": 1, "classification": cls, "reply": r["result"][:300], "cost_usd": r.get("cost_usd"), "turns": r.get("turns"), "server": summ})
    # false-failure retries do not count as (b)
    i = 1
    while cls == "NO_TOOL_CALL_FALSE_FAIL" and i < 3:
        i += 1; t1 = now_ms()
        r = C.headless_call(C.STRONG)
        cls, summ = classify_call(events_since(t1 - 500), r["result"])
        attempts.append({"attempt": i, "classification": cls, "reply": r["result"][:300], "cost_usd": r.get("cost_usd"), "turns": r.get("turns"), "server": summ})
    if cls != "TOOL_CALLED_OK":
        # (b) path: one more call without signing in again
        t1 = now_ms()
        r = C.headless_call(C.STRONG)
        cls, summ = classify_call(events_since(t1 - 500), r["result"])
        attempts.append({"attempt": i + 1, "classification": cls, "reply": r["result"][:300], "cost_usd": r.get("cost_usd"), "turns": r.get("turns"), "server": summ, "kind": "retry_prompt"})
    if cls != "TOOL_CALLED_OK":
        re_signin = True
        ok2, txt2 = C.sign_in_interactive(); C.stop_interactive()
        t1 = now_ms()
        r = C.headless_call(C.PROMPT)
        cls, summ = classify_call(events_since(t1 - 500), r["result"])
        attempts.append({"attempt": "re-sign-in", "classification": cls, "reply": r["result"][:300], "sign_in": ok2, "server": summ})
    code, ff = classify_attempts(attempts, re_signin_used=re_signin)
    evs = events_since(t1 - 200000)  # not used for pass
    stale = any(k.startswith("mcp_401:expired") or k.startswith("mcp_401:unknown_token") for a in attempts for k in (a.get("server") or {}).get("events", {}))
    out = {"tool": "Still Signed In", "client": "Claude Code", "client_version": ver, "run": run_no,
           "variant": kind, "step": "6b", "outcome": code, "outcome_label": outcome_label(code),
           "all_pass": code in ("a", "b", "c", "a-no-401"),
           "saw_stale_401": stale, "false_failures": ff, "waited_s": round(waited),
           "advertised_ttl_s": ADVERTISED_TTL, "actual_ttl_s": ACTUAL_TTL,
           "started": started, "finished": iso(), "attempts": attempts,
           "login_used": "existing Claude Code login, isolated config dir",
           "server": f"TEST copy of Horizons MCP, advertised {ADVERTISED_TTL}s, actual {ACTUAL_TTL}s"}
    save("Claude Code", kind, run_no, out)
    print(("PASS" if out["all_pass"] else "FAIL"), "Claude", kind, "run", run_no, "outcome", code, "|", outcome_label(code), "| waited", waited, "ff", ff)
    return out

def run_codex(run_no, kind="early-expiry"):
    import codex_run as X
    started = iso()
    control("/_test/reset")
    ver = sh("codex --version")[1].strip()
    if X.find_ours():
        X.remove_server()
    ok, ours, note = X.add_server()
    # add often completes login; if no authorization_code, sign in explicitly
    evs = events_since(now_ms() - 15000)
    got_code = any(e["type"] == "token_issued" and e.get("grant") == "authorization_code" for e in evs)
    if not got_code:
        ok2, txt = X.sign_in()
        evs = events_since(now_ms() - 15000)
        got_code = any(e["type"] == "token_issued" and e.get("grant") == "authorization_code" for e in evs)
        if not (ok2 and got_code):
            out = {"tool": "Still Signed In", "client": "Codex", "client_version": ver, "run": run_no,
                   "variant": kind, "step": "6b", "outcome": "d", "all_pass": False, "started": started, "finished": iso(),
                   "note": "sign-in failed: " + (txt if not got_code else note)[:200],
                   "advertised_ttl_s": ADVERTISED_TTL, "actual_ttl_s": ACTUAL_TTL}
            save("Codex", kind, run_no, out); return out
    a0 = X.call_step(max_attempts=3)
    if a0[-1]["classification"] != "TOOL_CALLED_OK":
        out = {"tool": "Still Signed In", "client": "Codex", "client_version": ver, "run": run_no,
               "variant": kind, "step": "6b", "outcome": "d", "all_pass": False, "started": started, "finished": iso(),
               "note": "baseline call failed", "attempts_baseline": a0,
               "advertised_ttl_s": ADVERTISED_TTL, "actual_ttl_s": ACTUAL_TTL}
        save("Codex", kind, run_no, out); return out
    if kind == "early-expiry-restart":
        ok_r, st = restart_server()
        if not ok_r:
            out = {"tool": "Still Signed In", "client": "Codex", "client_version": ver, "run": run_no,
                   "variant": kind, "step": "6b-restart", "outcome": "d", "all_pass": False, "started": started, "finished": iso(),
                   "note": "server restart failed", "advertised_ttl_s": ADVERTISED_TTL, "actual_ttl_s": ACTUAL_TTL}
            save("Codex", kind, run_no, out); return out
        waited = 0
    else:
        waited = wait_until_expired(last_access_issue_ms())
    attempts, re_signin = [], False
    t1 = now_ms()
    r = X.headless_call(X.PROMPT)
    cls, summ = classify_call(events_since(t1 - 500), r["result"])
    attempts.append({"attempt": 1, "classification": cls, "reply": r["result"][:300], "rc": r.get("rc"), "server": summ})
    i = 1
    while cls == "NO_TOOL_CALL_FALSE_FAIL" and i < 3:
        i += 1; t1 = now_ms()
        r = X.headless_call(X.STRONG)
        cls, summ = classify_call(events_since(t1 - 500), r["result"])
        attempts.append({"attempt": i, "classification": cls, "reply": r["result"][:300], "rc": r.get("rc"), "server": summ})
    if cls != "TOOL_CALLED_OK":
        t1 = now_ms()
        r = X.headless_call(X.STRONG)
        cls, summ = classify_call(events_since(t1 - 500), r["result"])
        attempts.append({"attempt": i + 1, "classification": cls, "reply": r["result"][:300], "rc": r.get("rc"), "server": summ, "kind": "retry_prompt"})
    if cls != "TOOL_CALLED_OK":
        re_signin = True
        ok2, txt2 = X.sign_in()
        t1 = now_ms()
        r = X.headless_call(X.PROMPT)
        cls, summ = classify_call(events_since(t1 - 500), r["result"])
        attempts.append({"attempt": "re-sign-in", "classification": cls, "reply": r["result"][:300], "sign_in": ok2, "server": summ})
    code, ff = classify_attempts(attempts, re_signin_used=re_signin)
    stale = any(k.startswith("mcp_401:expired") or k.startswith("mcp_401:unknown_token") for a in attempts for k in (a.get("server") or {}).get("events", {}))
    out = {"tool": "Still Signed In", "client": "Codex", "client_version": ver, "run": run_no,
           "variant": kind, "step": "6b", "outcome": code, "outcome_label": outcome_label(code),
           "all_pass": code in ("a", "b", "c", "a-no-401"),
           "saw_stale_401": stale, "false_failures": ff, "waited_s": round(waited),
           "advertised_ttl_s": ADVERTISED_TTL, "actual_ttl_s": ACTUAL_TTL,
           "started": started, "finished": iso(), "attempts": attempts,
           "login_used": "existing Codex login; temporary test server entry in the Codex config (credentials file never read)",
           "server": f"TEST copy of Horizons MCP, advertised {ADVERTISED_TTL}s, actual {ACTUAL_TTL}s"}
    save("Codex", kind, run_no, out)
    print(("PASS" if out["all_pass"] else "FAIL"), "Codex", kind, "run", run_no, "outcome", code, "|", outcome_label(code), "| waited", waited, "ff", ff)
    return out

if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("client", choices=["claude", "codex"])
    ap.add_argument("run", type=int)
    ap.add_argument("--restart", action="store_true")
    args = ap.parse_args()
    kind = "early-expiry-restart" if args.restart else "early-expiry"
    (run_claude if args.client == "claude" else run_codex)(args.run, kind=kind)
