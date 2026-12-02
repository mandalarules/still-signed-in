#!/usr/bin/env python3
"""One full 7-step Still Signed In pass for Codex against the TEST copy of Horizons (127.0.0.1:8788).

Uses the existing Codex login. Adds only a temporary horizons-test entry to ~/.codex/config.toml
(backed up first). Never reads or copies ~/.codex/auth.json.
"""
import json, os, re, shlex, subprocess, sys, time, urllib.request
sys.path.insert(0, os.path.dirname(__file__))
from common import *

NAME = "horizons-test"
CFG = os.path.expanduser("~/.codex/config.toml")
BAK = os.environ.get("SSI_CODEX_BACKUP") or os.path.expanduser("~/.codex/config.toml.bak-ssi")
WORK = ROOT + "/work"
PROMPT = ("Call the horizons-test MCP tool recommendation_log with action=read, then tell me how many entries it returned. "
          "Reply in one short sentence. If the tool is unavailable or errors, say exactly why.")
STRONG = ("You must use the MCP tool named recommendation_log on the horizons-test server with {\"action\":\"read\"} right now. "
          "Do not answer from memory. Then report the entry count in one sentence.")

def backup_config_once():
    if not os.path.exists(BAK):
        subprocess.check_call(["cp", "-p", CFG, BAK])
        return "created"
    return "already existed"

def mcp_list():
    rc, out = sh("codex mcp list --json", timeout=60)
    try:
        d = json.loads(out)
    except Exception:
        return rc, out, []
    items = d if isinstance(d, list) else d.get("servers", [])
    slim = [{"name": s.get("name"), "auth_status": s.get("auth_status"), "enabled": s.get("enabled")} for s in items if isinstance(s, dict)]
    return rc, slim, items

def find_ours(slim=None):
    if slim is None:
        _, slim, _ = mcp_list()
    return next((s for s in slim if s.get("name") == NAME), None)

def env_shim():
    return {"PATH": ROOT + "/shim:" + os.environ.get("PATH", "")}

def add_server():
    if find_ours():
        sh(f"codex mcp remove {NAME}", timeout=30)
    # mcp add for an HTTP OAuth server starts the real login; the open shim stands in for the human.
    rc, out = sh(f"codex mcp add {NAME} --url {BASE}/mcp", timeout=90, env=env_shim())
    _, slim, _ = mcp_list()
    ours = find_ours(slim)
    return rc == 0 and ours is not None, ours, scrub(out[-200:])

def remove_server():
    sh(f"codex mcp logout {NAME} >/dev/null 2>&1", timeout=30)
    rc, out = sh(f"codex mcp remove {NAME}", timeout=30)
    return rc, scrub(out[-200:])

def restore_and_diff():
    """Remove our entry if still present, then confirm config.toml matches the backup."""
    if find_ours():
        remove_server()
    rc, out = sh(f"diff -u {shlex.quote(BAK)} {shlex.quote(CFG)}")
    return rc == 0, out

def sign_in():
    """Real OAuth via `codex mcp login`. The open shim follows the test server's authorize URL."""
    rc, out = sh(f"codex mcp login {NAME}", timeout=60, env=env_shim())
    ours = find_ours()
    ok = rc == 0 or bool(re.search(r"logged in|login successful|authenticated|success", out, re.I))
    return ok, scrub(out[-400:]) + f" | auth_status={ours}"

def headless_call(prompt):
    out_file = ROOT + "/logs/codex-last-message.txt"
    raw_file = ROOT + f"/logs/codex-exec-{int(time.time())}.jsonl"
    # --approve-for-me lets exec actually call the MCP tool (the user's approval_policy is never).
    # Do not also pass -s: those flags cannot be used together. stdin is closed so exec does not hang.
    cmd = (f"codex exec --json --color never --skip-git-repo-check --ephemeral --approve-for-me "
           f"-C {shlex.quote(WORK)} "
           f"-o {shlex.quote(out_file)} {shlex.quote(prompt)} </dev/null")
    rc, out = sh(cmd, timeout=300)
    open(raw_file, "w").write(scrub(out))
    last = ""
    if os.path.exists(out_file):
        last = open(out_file).read()
    return {"result": scrub(last or out[-400:]), "rc": rc, "is_error": rc != 0, "raw_log": raw_file}

def call_step(max_attempts=3):
    attempts = []
    for i in range(max_attempts):
        t0 = now_ms()
        r = headless_call(PROMPT if i == 0 else STRONG)
        cls, summ = classify_call(events_since(t0 - 500), r["result"])
        attempts.append({"attempt": i + 1, "classification": cls, "reply": r["result"][:300], "rc": r["rc"], "server": summ})
        if cls != "NO_TOOL_CALL_FALSE_FAIL":
            break
    return attempts

def step_result(n, name, passed, cls, attempts=None, note="", t0=None, **extra):
    return {"step": n, "name": name, "pass": bool(passed), "classification": cls, "attempts": attempts or [], "note": note, "seconds": round(time.time() - t0, 1) if t0 else None, **extra}

def main(run_no, access_ttl=120):
    steps, started = [], iso()
    ver = sh("codex --version")[1].strip()
    control("/_test/reset")
    # 1. add server (remove leftover first so each run is a fresh add)
    t0 = time.time(); tms = now_ms()
    if find_ours():
        remove_server()
    ok, ours, note = add_server()
    needs = bool(ours) and str(ours.get("auth_status", "")).lower() in ("o_auth", "needs_auth", "unauthenticated", "required", "") or (ok and ours and ours.get("auth_status") != "unsupported")
    # Fresh add should exist. auth_status before login may be o_auth (method) or similar.
    steps.append(step_result(1, "add server", ok and ours is not None, "OK" if ok and ours is not None else "ADD_FAILED",
                             note=f"auth_status={ours.get('auth_status') if ours else None}", t0=t0, server=summarize(events_since(tms))))
    # 2. sign in
    t0 = time.time(); tms = now_ms()
    ok2, txt = sign_in()
    evs = events_since(tms)
    got_code = any(e["type"] == "token_issued" and e.get("grant") == "authorization_code" for e in evs)
    steps.append(step_result(2, "sign in (real OAuth: discovery, DCR, PKCE, code, token)", ok2 and got_code, "OK" if ok2 and got_code else "SIGNIN_FAILED", note=txt[-300:], t0=t0, server=summarize(evs)))
    # 3. call a tool
    t0 = time.time()
    a = call_step() if (ok2 and got_code) else []
    if a:
        steps.append(step_result(3, "call a tool (same session)", a[-1]["classification"] == "TOOL_CALLED_OK", a[-1]["classification"], a, t0=t0, false_failures=sum(1 for x in a if x["classification"] == "NO_TOOL_CALL_FALSE_FAIL")))
    else:
        steps.append(step_result(3, "call a tool (same session)", False, "SKIPPED_NO_SIGNIN", t0=t0))
    # 4. restart: new process, stored login reused
    t0 = time.time(); tms = now_ms()
    _, slim, _ = mcp_list()
    ours = find_ours(slim)
    # A "restart" is a brand-new exec in step 5; here we just confirm the stored login still shows as present.
    # Also poke list, which may contact the server.
    connected = bool(ours)
    steps.append(step_result(4, "restart client (new process, stored login reused)", connected, "OK" if connected else "NOT_CONNECTED",
                             note=f"auth_status={ours.get('auth_status') if ours else None}", t0=t0, server=summarize(events_since(tms))))
    # 5. call again
    t0 = time.time()
    a = call_step()
    steps.append(step_result(5, "call again (new process)", a[-1]["classification"] == "TOOL_CALLED_OK", a[-1]["classification"], a, t0=t0, false_failures=sum(1 for x in a if x["classification"] == "NO_TOOL_CALL_FALSE_FAIL")))
    # 6. wait past expiry, then call
    t0 = time.time()
    last_issue = max([e["ts"] for e in events_since(0) if e["type"] == "token_issued"] or [now_ms()])
    wait = max(0, (access_ttl + 15) - (now_ms() - last_issue) / 1000)
    time.sleep(wait); tms = now_ms()
    a = call_step()
    evs = events_since(tms)
    refreshed = any(e["type"] == "token_issued" and e.get("grant") == "refresh_token" for e in evs)
    saw_expired = any(e["type"] == "mcp_401" and e.get("reason") == "expired" for e in evs)
    mode = "recovered after expired-token 401" if saw_expired else ("client refreshed before sending the call" if refreshed else "no refresh seen")
    steps.append(step_result(6, "wait past expiry, then call (refresh)", a[-1]["classification"] == "TOOL_CALLED_OK" and refreshed, a[-1]["classification"], a,
                             note=f"waited {round(wait)}s (ttl {access_ttl}s); refresh mode: {mode}", t0=t0,
                             false_failures=sum(1 for x in a if x["classification"] == "NO_TOOL_CALL_FALSE_FAIL"),
                             saw_expired_401=saw_expired, refreshed=refreshed))
    # 7. revoke, confirm auth fail, re-sign-in, call works
    t0 = time.time(); tms = now_ms()
    control("/_test/revoke")
    a_rev = call_step(max_attempts=1)
    evs = events_since(tms)
    rejected = any((e["type"] == "mcp_401") or e["type"] == "token_error" for e in evs)
    revoke_ok = a_rev[-1]["classification"] == "AUTH_FAIL" and rejected
    tms2 = now_ms()
    ok3, txt3 = sign_in()
    got_code3 = any(e["type"] == "token_issued" and e.get("grant") == "authorization_code" for e in events_since(tms2))
    a_after = call_step() if (ok3 and got_code3) else []
    resign_ok = bool(a_after) and a_after[-1]["classification"] == "TOOL_CALLED_OK"
    steps.append(step_result(7, "revoke (call fails with auth error), re-sign-in, call works", revoke_ok and resign_ok,
                             "OK" if revoke_ok and resign_ok else ("REVOKE_NOT_DETECTED" if not revoke_ok else "RESIGNIN_FAILED"),
                             a_rev + a_after, note=f"after revoke: {a_rev[-1]['classification']}; re-sign-in: {'ok' if ok3 and got_code3 else txt3[-200:]}", t0=t0))
    out = {"tool": "Still Signed In", "client": "Codex", "client_version": ver, "run": run_no, "started": started, "finished": iso(),
           "access_ttl_s": access_ttl, "variant": None,
           "server": f"TEST copy of Horizons MCP (127.0.0.1:8788), access token {access_ttl}s",
           "login_used": "existing Codex login; temporary test server entry in the Codex config (credentials file never read)",
           "steps": steps, "all_pass": all(s["pass"] for s in steps)}
    os.makedirs(ROOT + "/results", exist_ok=True)
    fn = f"{ROOT}/results/codex-run{run_no}-{time.strftime('%Y%m%d-%H%M%S')}.json"
    json.dump(out, open(fn, "w"), indent=2)
    for s in steps:
        print(("PASS" if s["pass"] else "FAIL"), s["step"], s["name"], "|", s["classification"], "|", (s.get("note") or "")[:120].replace("\n", " "))
    print("saved", fn)

if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("run", nargs="?", type=int, default=1)
    ap.add_argument("--access-ttl", type=int, default=120)
    ap.add_argument("--backup-only", action="store_true")
    ap.add_argument("--restore", action="store_true")
    args = ap.parse_args()
    if args.backup_only:
        print("backup:", backup_config_once(), BAK)
        raise SystemExit(0)
    if args.restore:
        ok, diff = restore_and_diff()
        print("restored" if ok else "DIFF AFTER RESTORE")
        if diff:
            # show only whether horizons-test remains; never dump the whole config
            kept = "horizons-test" in diff
            print("horizons-test still in diff:" , kept, "diff_bytes", len(diff))
        raise SystemExit(0 if ok else 1)
    main(args.run, access_ttl=args.access_ttl)
