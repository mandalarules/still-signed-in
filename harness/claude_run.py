#!/usr/bin/env python3
"""One full 7-step Still Signed In pass for Claude Code against the TEST copy of Horizons (127.0.0.1:8788)."""
import json, os, re, shlex, shutil, subprocess, sys, time
sys.path.insert(0, os.path.dirname(__file__))
from common import *

CFG = ROOT + "/claude-home"          # Claude Code keys its MCP keychain entry off this absolute path
TEMPLATE = ROOT + "/claude-template"
WORK = ROOT + "/work"
# Optional: set SSI_KEYCHAIN_SERVICE (and SSI_KEYCHAIN_ACCOUNT) so reset() can delete
# the isolated-config keychain item. Leave unset to skip keychain cleanup.
KC_SERVICE = os.environ.get("SSI_KEYCHAIN_SERVICE", "")
KC_ACCOUNT = os.environ.get("SSI_KEYCHAIN_ACCOUNT", "")
# Use the `claude` CLI on PATH, or set SSI_CLAUDE to a full path. This script never reads credential files.
TOK = os.environ.get("SSI_CLAUDE") or "claude"
ENV = {"CLAUDE_CONFIG_DIR": CFG, "PATH": ROOT + "/shim:" + os.environ.get("PATH", "")}
SESSION = "ssi-claude"
PROMPT = ("Call the horizons-test MCP tool recommendation_log with action=read, then tell me how many entries it returned. "
          "Reply in one short sentence. If the tool is unavailable or errors, say exactly why.")
STRONG = ("You must use the MCP tool named mcp__horizons-test__recommendation_log with {\"action\":\"read\"} right now. "
          "Do not answer from memory. Then report the entry count in one sentence.")

def reset():
    sh(f"tmux kill-session -t {SESSION} 2>/dev/null")
    shutil.rmtree(CFG, ignore_errors=True); shutil.copytree(TEMPLATE, CFG)
    if KC_SERVICE:
        acct = f'-a {shlex.quote(KC_ACCOUNT)}' if KC_ACCOUNT else ''
        sh(f'security delete-generic-password -s {shlex.quote(KC_SERVICE)} {acct} >/dev/null 2>&1')

def tmux(*a): return sh("tmux " + " ".join(a))
def pane(): return tmux("capture-pane", "-t", SESSION, "-p")[1]
def wait_pane(pat, timeout=40):
    t0 = time.time()
    while time.time() - t0 < timeout:
        p = pane()
        if re.search(pat, p): return True, p
        time.sleep(1)
    return False, pane()

def start_interactive():
    sh(f"tmux kill-session -t {SESSION} 2>/dev/null")
    cmd = f"export PATH={ROOT}/shim:$PATH CLAUDE_CONFIG_DIR={CFG}; {TOK} --allowedTools mcp__horizons-test"
    tmux("new-session", "-d", "-s", SESSION, "-x", "160", "-y", "50", "-c", WORK, f"'{cmd}'")
    ok, p = wait_pane(r"for shortcuts|mode on|Is this a project you created|Press Enter to continue", 40)
    for _ in range(4):   # first-run dialogs if the template ever lacks them
        if re.search(r"Is this a project you created", p): tmux("send-keys", "-t", SESSION, "Up", "Enter")
        elif re.search(r"Press Enter to continue", p): tmux("send-keys", "-t", SESSION, "Enter")
        else: break
        time.sleep(3); p = pane()
    ok, p = wait_pane(r"for shortcuts|mode on", 30)
    time.sleep(2)
    return ok

def stop_interactive():
    tmux("send-keys", "-t", SESSION, "C-c"); time.sleep(1); tmux("send-keys", "-t", SESSION, "C-c"); time.sleep(2)
    sh(f"tmux kill-session -t {SESSION} 2>/dev/null")

def sign_in_interactive():
    """Real OAuth flow driven through Claude Code's /mcp menu. The test harness stands in for the human via the `open` shim."""
    if not start_interactive(): return False, "client did not reach prompt"
    tmux("send-keys", "-t", SESSION, "'/mcp'"); time.sleep(1); tmux("send-keys", "-t", SESSION, "Enter")
    ok, p = wait_pane(r"horizons-test", 15)
    tmux("send-keys", "-t", SESSION, "Enter")            # open the server entry
    ok, p = wait_pane(r"uthenticate", 15)
    if not ok: return False, "no Authenticate option: " + scrub(p[-600:])
    # Authenticate / Re-authenticate is the first item in the menu
    tmux("send-keys", "-t", SESSION, "Enter")
    ok, p = wait_pane(r"Signed in and connected|Authentication successful|connected to horizons-test", 40)
    return ok, scrub(p[-500:])

def interactive_call(prompt, tms):
    tmux("send-keys", "-t", SESSION, shlex.quote(prompt)); time.sleep(1); tmux("send-keys", "-t", SESSION, "Enter")
    t0 = time.time()
    while time.time() - t0 < 90:
        time.sleep(3)
        if any(e["type"] == "mcp_ok" and any(m.startswith("tools/call") for m in e.get("methods", [])) for e in events_since(tms)): break
    time.sleep(8)
    return scrub(pane()[-700:])

def headless_call(prompt):
    cmd = f'cd {WORK} && {TOK} -p {shlex.quote(prompt)} --max-turns 25 --max-budget-usd 2 --allowedTools "mcp__horizons-test" --output-format json'
    rc, out = sh(cmd, env=ENV, timeout=300)
    try:
        d = json.loads(out)
        return {"result": scrub(d.get("result", "")), "turns": d.get("num_turns"), "cost_usd": round(d.get("total_cost_usd", 0), 4), "is_error": d.get("is_error")}
    except Exception:
        return {"result": scrub(out[-400:]), "turns": None, "cost_usd": None, "is_error": True, "rc": rc}

def call_step(label, expect_success=True, max_attempts=3):
    """Headless call with false-failure handling: an attempt where the model never called the tool (and nothing went wrong
    with auth) is recorded as a model skip and retried with a stronger prompt, up to max_attempts."""
    attempts = []
    for i in range(max_attempts):
        t0 = now_ms(); r = headless_call(PROMPT if i == 0 else STRONG)
        cls, summ = classify_call(events_since(t0 - 500), r['result'])
        attempts.append({"attempt": i + 1, "classification": cls, "reply": r["result"][:300], "cost_usd": r["cost_usd"], "turns": r["turns"], "server": summ})
        if cls != "NO_TOOL_CALL_FALSE_FAIL": break
    return attempts

def step_result(n, name, passed, cls, attempts=None, note="", t0=None, **extra):
    return {"step": n, "name": name, "pass": bool(passed), "classification": cls, "attempts": attempts or [], "note": note, "seconds": round(time.time() - t0, 1) if t0 else None, **extra}

def main(run_no, access_ttl=120, label=None):
    steps, started = [], iso()
    reset(); control("/_test/reset")
    claude_ver = sh(f"{TOK} --version", env=ENV)[1].strip()
    # 1. add server
    t0 = time.time(); tms = now_ms()
    rc, out = sh(f"cd {WORK} && {TOK} mcp add --transport http -s user horizons-test {BASE}/mcp", env=ENV)
    rc2, out2 = sh(f"cd {WORK} && {TOK} mcp list", env=ENV, timeout=90)
    needs = bool(re.search(r"horizons-test.*Needs authentication", out2))
    steps.append(step_result(1, "add server", rc == 0 and needs, "OK" if rc == 0 and needs else "ADD_FAILED", note="mcp list: " + ("needs authentication (discovery reached the test server)" if needs else scrub(out2[-200:])), t0=t0, server=summarize(events_since(tms))))
    # 2. sign in
    t0 = time.time(); tms = now_ms()
    ok, txt = sign_in_interactive()
    evs = events_since(tms); got_code = any(e["type"] == "token_issued" and e.get("grant") == "authorization_code" for e in evs)
    steps.append(step_result(2, "sign in (real OAuth: discovery, DCR, PKCE, code, token)", ok and got_code, "OK" if ok and got_code else "SIGNIN_FAILED", note=txt[-200:], t0=t0, server=summarize(evs)))
    # 3. call a tool (same session)
    t0 = time.time(); tms = now_ms()
    if ok:
        screen = interactive_call(PROMPT, tms)
        cls, summ = classify_call(events_since(tms))
        steps.append(step_result(3, "call a tool (same session)", cls == "TOOL_CALLED_OK", cls, note=screen[-250:], t0=t0, server=summ))
    else:
        steps.append(step_result(3, "call a tool (same session)", False, "SKIPPED_NO_SIGNIN", t0=t0))
    stop_interactive()
    # 4. restart client: brand-new process, tokens come back from storage
    t0 = time.time(); tms = now_ms()
    rc, out = sh(f"cd {WORK} && {TOK} mcp list", env=ENV, timeout=90)
    conn = bool(re.search(r"horizons-test.*Connected", out))
    steps.append(step_result(4, "restart client (new process, stored login reused)", conn, "OK" if conn else "NOT_CONNECTED", note=scrub(out.strip().splitlines()[-1] if out.strip() else ""), t0=t0, server=summarize(events_since(tms))))
    # 5. call again
    t0 = time.time(); a = call_step("call again")
    steps.append(step_result(5, "call again (new process)", a[-1]["classification"] == "TOOL_CALLED_OK", a[-1]["classification"], a, t0=t0, false_failures=sum(1 for x in a if x["classification"] == "NO_TOOL_CALL_FALSE_FAIL")))
    # 6. wait for expiry (access token TTL 120s) then call: client must refresh
    t0 = time.time()
    last_issue = max([e["ts"] for e in events_since(0) if e["type"] == "token_issued"] or [now_ms()])
    wait = max(0, (access_ttl + 15) - (now_ms() - last_issue) / 1000)
    time.sleep(wait); tms = now_ms()
    a = call_step("expiry+refresh")
    evs = events_since(tms)
    refreshed = any(e["type"] == "token_issued" and e.get("grant") == "refresh_token" for e in evs)
    saw_expired = any(e["type"] == "mcp_401" and e.get("reason") == "expired" for e in evs)
    mode = "recovered after expired-token 401" if saw_expired else ("client refreshed before sending the call" if refreshed else "no refresh seen")
    steps.append(step_result(6, "wait past expiry, then call (refresh)", a[-1]["classification"] == "TOOL_CALLED_OK" and refreshed, a[-1]["classification"], a, note=f"waited {round(wait)}s (ttl {access_ttl}s); refresh mode: {mode}", t0=t0, false_failures=sum(1 for x in a if x["classification"] == "NO_TOOL_CALL_FALSE_FAIL"), saw_expired_401=saw_expired, refreshed=refreshed))
    # 7. revoke, confirm call fails cleanly, re-sign-in, call works
    t0 = time.time(); tms = now_ms()
    control("/_test/revoke")
    a_rev = call_step("after revoke", max_attempts=1)
    evs = events_since(tms)
    rejected = any((e["type"] == "mcp_401") or e["type"] == "token_error" for e in evs)
    revoke_ok = a_rev[-1]["classification"] == "AUTH_FAIL" and rejected
    tms2 = now_ms()
    ok2, txt2 = sign_in_interactive(); stop_interactive()
    got_code2 = any(e["type"] == "token_issued" and e.get("grant") == "authorization_code" for e in events_since(tms2))
    a_after = call_step("after re-sign-in") if (ok2 and got_code2) else []
    resign_ok = bool(a_after) and a_after[-1]["classification"] == "TOOL_CALLED_OK"
    steps.append(step_result(7, "revoke (call fails with auth error), re-sign-in, call works", revoke_ok and resign_ok, "OK" if revoke_ok and resign_ok else ("REVOKE_NOT_DETECTED" if not revoke_ok else "RESIGNIN_FAILED"),
                             a_rev + a_after, note=f"after revoke: {a_rev[-1]['classification']}; re-sign-in: {'ok' if ok2 and got_code2 else scrub(txt2[-200:])}", t0=t0))
    variant = bool(label)
    out = {"tool": "Still Signed In", "client": "Claude Code", "client_version": claude_ver, "run": run_no, "started": started, "finished": iso(),
           "variant": label, "access_ttl_s": access_ttl,
           "server": f"TEST copy of Horizons MCP (127.0.0.1:8788), access token {access_ttl}s", "login_used": "existing Claude Code login, isolated config dir",
           "steps": steps, "all_pass": all(s["pass"] for s in steps)}
    os.makedirs(ROOT + "/results", exist_ok=True)
    prefix = label or f"claude-code-run{run_no}"
    fn = f"{ROOT}/results/{prefix}-{time.strftime('%Y%m%d-%H%M%S')}.json"
    json.dump(out, open(fn, "w"), indent=2)
    for s in steps: print(("PASS" if s["pass"] else "FAIL"), s["step"], s["name"], "|", s["classification"], "|", s["note"][:120].replace("\n", " "))
    print("saved", fn)

if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("run", nargs="?", type=int, default=1)
    ap.add_argument("--access-ttl", type=int, default=120, help="seconds; wait ttl+15 before the expiry step")
    ap.add_argument("--label", default=None, help="results filename prefix (default claude-code-runN)")
    args = ap.parse_args()
    main(args.run, access_ttl=args.access_ttl, label=args.label)
