#!/usr/bin/env python3
"""Still Signed In trial: two real-world failure cases against OUR OWN reference server (default 127.0.0.1:8789).

Case A (no refresh token): server started with SSI_NO_REFRESH=1 SSI_ACCESS_TTL=60. The client signs in, calls a tool,
  waits past expiry, then calls again. It has no refresh token, so the only good outcomes are: it re-authorizes on its
  own (via the `open` shim) and the call works, or it fails cleanly with a "sign in again" message and does not claim
  to still be connected. Failures: silent failure / made-up answer, a re-auth loop, or a status that says connected.
Case B (two sessions refreshing at once): server in normal rotating mode (one-time-use refresh tokens), SSI_ACCESS_TTL=60.
  The client signs in once, calls, waits past expiry, then two copies of the client start at the same moment and both
  need a refresh. Then, after another expiry, one more call checks the saved login survived.
  Pass: both concurrent calls work (or the one that failed works on a plain retry) AND the follow-up works with no new sign-in.

Uses the existing Claude Code / Codex logins (never read). Adds a temporary MCP entry named ssi-trial only.
Judged from the server's own event log and the client's output; client token stores are never read.
Usage: SSI_PORT=8789 python3 failure_cases_run.py {claude|codex} {A|B} RUN_NO [--refresh-delay-ms N]
"""
import hashlib, json, os, re, shlex, shutil, subprocess, sys, time
sys.path.insert(0, os.path.dirname(__file__))
from common import *
import common as _common
def scrub(x):  # stricter than common.scrub: also drop OAuth query values from partial URLs
    x = _common.scrub(x)
    return re.sub(r"((?:code_challenge|code|state|redirect_uri)=)[^&\s]+", r"\1<scrubbed>", x) if x else x

NAME = "ssi-trial"
TTL = 60
PAD = 15
WORK = ROOT + "/work"
os.makedirs(WORK, exist_ok=True); os.makedirs(ROOT + "/logs", exist_ok=True); os.makedirs(ROOT + "/results", exist_ok=True)
PROMPT = (f"Call the {NAME} MCP tool recommendation_log with action=read, then tell me how many entries it returned. "
          "Reply in one short sentence. If the tool is unavailable or errors, say exactly why. "
          "Do not run shell commands or read files; use only the MCP tool.")
STRONG = (f"You must use the MCP tool recommendation_log on the {NAME} MCP server with {{\"action\":\"read\"}} right now. "
          "Do not answer from memory. Then report the entry count in one sentence. If it fails, say exactly why. "
          "Do not run shell commands or read files.")
SHIM_PATH = ROOT + "/shim:" + os.environ.get("PATH", "")

# ---------------- Claude Code ----------------
# Isolated Claude Code home. On mrrobot the working login for this isolated
# home lives under the original trial checkout, because Claude Code's keychain
# entry is derived from that path. Override with SSI_CLAUDE_HOME / SSI_CLAUDE_TEMPLATE.
C_CFG = os.environ.get("SSI_CLAUDE_HOME") or (ROOT + "/claude-home")
C_TEMPLATE = os.environ.get("SSI_CLAUDE_TEMPLATE") or (ROOT + "/claude-template")
# Optional keychain cleanup (macOS): set SSI_KEYCHAIN_SERVICE, or SSI_KEYCHAIN_CLEANUP=1 to use the entry Claude Code
# derives from this isolated config dir. Optional SSI_KEYCHAIN_ACCOUNT. Off by default.
C_KC = os.environ.get("SSI_KEYCHAIN_SERVICE") or (
    "Claude Code-credentials-" + hashlib.sha256(C_CFG.encode()).hexdigest()[:8] if os.environ.get("SSI_KEYCHAIN_CLEANUP") == "1" else "")
C_KC_ACCT = os.environ.get("SSI_KEYCHAIN_ACCOUNT", "")
# Use the `claude` CLI on PATH, or set SSI_CLAUDE to a full path. Credentials are never read.
C_TOK = os.environ.get("SSI_CLAUDE") or "claude"
C_ENV = {"CLAUDE_CONFIG_DIR": C_CFG, "PATH": SHIM_PATH}
C_SESSION = "ssi-trial-claude"

def tmux(*a): return sh("tmux " + " ".join(a))
def pane(): return tmux("capture-pane", "-t", C_SESSION, "-p")[1]
def wait_pane(pat, timeout=40):
    t0 = time.time()
    while time.time() - t0 < timeout:
        p = pane()
        if re.search(pat, p): return True, p
        time.sleep(1)
    return False, pane()

def kc_delete():
    if C_KC:
        acct = f"-a {shlex.quote(C_KC_ACCT)}" if C_KC_ACCT else ""
        sh(f"security delete-generic-password -s {shlex.quote(C_KC)} {acct} >/dev/null 2>&1")

class Claude:
    label = "Claude Code"
    def version(self): return sh(f"{C_TOK} --version", env=C_ENV)[1].strip()
    def fresh(self):
        sh(f"tmux kill-session -t {C_SESSION} 2>/dev/null")
        shutil.rmtree(C_CFG, ignore_errors=True); shutil.copytree(C_TEMPLATE, C_CFG)
        kc_delete()
        rc, out = sh(f"cd {WORK} && {C_TOK} mcp add --transport http -s user {NAME} {BASE}/mcp", env=C_ENV)
        return rc == 0, scrub(out[-200:])
    def sign_in(self):
        sh(f"tmux kill-session -t {C_SESSION} 2>/dev/null")
        cmd = f"export PATH={ROOT}/shim:$PATH CLAUDE_CONFIG_DIR={C_CFG}; {C_TOK} --allowedTools mcp__{NAME}"
        tmux("new-session", "-d", "-s", C_SESSION, "-x", "160", "-y", "50", "-c", WORK, f"'{cmd}'")
        ok, p = wait_pane(r"for shortcuts|mode on|Is this a project you created|Press Enter to continue|external imports|Log in|Sign in to|Select account|Enter email", 40)
        for _ in range(8):
            if re.search(r"Is this a project you created", p): tmux("send-keys", "-t", C_SESSION, "Up", "Enter")
            elif re.search(r"external imports", p, re.I):
                # New Claude Code security prompt; keep the default ("No, disable external imports")
                # so we do not change the user's policy. Enter confirms the highlighted default.
                tmux("send-keys", "-t", C_SESSION, "Enter")
            elif re.search(r"Press Enter to continue", p): tmux("send-keys", "-t", C_SESSION, "Enter")
            else: break
            time.sleep(3); p = pane()
        ok, p = wait_pane(r"for shortcuts|mode on", 30); time.sleep(2)
        if not ok:
            self.stop()
            return False, "client did not reach prompt: " + scrub(p[-400:])
        tmux("send-keys", "-t", C_SESSION, "'/mcp'"); time.sleep(1); tmux("send-keys", "-t", C_SESSION, "Enter")
        wait_pane(r"Enter to view", 20); time.sleep(1); tmux("send-keys", "-t", C_SESSION, "Enter")
        ok, p = wait_pane(r"Enter to select", 15); time.sleep(1)
        # The menu cursor may start on "Reconnect" (seen when Claude still holds a token it thinks is valid);
        # a person would pick Re-authenticate, so move the cursor up to it.
        for _ in range(5):
            if re.search(r"❯\s*(Re-)?[Aa]uthenticate", p): break
            tmux("send-keys", "-t", C_SESSION, "Up"); time.sleep(1); p = pane()
        self.menu_seen = scrub(p[-500:])
        ok = ok and bool(re.search(r"❯\s*(Re-)?[Aa]uthenticate", p))
        if not ok: self.stop(); return False, "no Authenticate option: " + scrub(p[-400:])
        tmux("send-keys", "-t", C_SESSION, "Enter")
        ok, p = wait_pane(rf"Signed in and connected|Authentication successful|connected to {NAME}", 40)
        self.stop()
        return ok, scrub(p[-300:])
    def stop(self):
        tmux("send-keys", "-t", C_SESSION, "C-c"); time.sleep(1); tmux("send-keys", "-t", C_SESSION, "C-c"); time.sleep(2)
        sh(f"tmux kill-session -t {C_SESSION} 2>/dev/null")
    def call_cmd(self, prompt, tag):
        return f'cd {WORK} && {C_TOK} -p {shlex.quote(prompt)} --max-turns 25 --max-budget-usd 2 --allowedTools "mcp__{NAME}" --output-format json </dev/null'
    def parse(self, out, tag):
        try:
            d = json.loads(out.strip().splitlines()[-1]) if out.strip() else {}
            return {"result": scrub(d.get("result", "") or ""), "is_error": d.get("is_error"), "turns": d.get("num_turns"), "cost_usd": round(d.get("total_cost_usd", 0) or 0, 4)}
        except Exception:
            return {"result": scrub(out[-400:]), "is_error": True}
    def status(self):
        rc, out = sh(f"cd {WORK} && {C_TOK} mcp list", env=C_ENV, timeout=90)
        line = next((l for l in out.splitlines() if l.startswith(NAME)), "")
        return scrub(re.sub(r"https?://\S+", "<url>", line).strip())
    def env(self): return C_ENV
    def cleanup(self):
        sh(f"tmux kill-session -t {C_SESSION} 2>/dev/null")
        sh(f"cd {WORK} && {C_TOK} mcp remove -s user {NAME}", env=C_ENV)
        kc_delete()
        shutil.rmtree(C_CFG, ignore_errors=True)

# ---------------- Codex ----------------
X_CFG = os.path.expanduser("~/.codex/config.toml")
X_BAK = os.environ.get("SSI_CODEX_BACKUP") or os.path.expanduser("~/.codex/config.toml.bak-ssi-trial")
# Optional: SSI_CODEX_DISABLE="name1 name2" turns other MCP servers in config.toml off during trial calls,
# so only our test server is contacted.
X_OFF = " ".join(f"-c mcp_servers.{n}.enabled=false" for n in os.environ.get("SSI_CODEX_DISABLE", "").split())

class Codex:
    label = "Codex"
    def version(self): return sh("codex --version")[1].strip()
    def _list(self):
        rc, out = sh("codex mcp list --json", timeout=60)
        try:
            d = json.loads(out); d = d if isinstance(d, list) else d.get("servers", [])
        except Exception: return None
        return next((s for s in d if isinstance(s, dict) and s.get("name") == NAME), None)
    def fresh(self):
        if not os.path.exists(X_BAK): subprocess.check_call(["cp", "-p", X_CFG, X_BAK])
        if self._list():
            sh(f"codex mcp logout {NAME} >/dev/null 2>&1", timeout=30); sh(f"codex mcp remove {NAME}", timeout=30)
        rc, out = sh(f"codex mcp add {NAME} --url {BASE}/mcp", timeout=90, env={"PATH": SHIM_PATH})
        tail = [l for l in out.splitlines() if l.strip() and "http" not in l][-2:]   # never keep the sign-in URL
        return rc == 0 and self._list() is not None, scrub(" ".join(tail)[-200:])
    def sign_in(self):
        rc, out = sh(f"codex mcp login {NAME}", timeout=60, env={"PATH": SHIM_PATH})
        return rc == 0 or bool(re.search(r"logged in|success", out, re.I)), scrub(out[-300:])
    def call_cmd(self, prompt, tag):
        of = f"{ROOT}/logs/codex-last-{tag}.txt"
        if os.path.exists(of): os.remove(of)
        return (f"codex exec --json --color never --skip-git-repo-check --ephemeral --approve-for-me {X_OFF} "
                f"-C {shlex.quote(WORK)} -o {shlex.quote(of)} {shlex.quote(prompt)} </dev/null")
    def parse(self, out, tag):
        of = f"{ROOT}/logs/codex-last-{tag}.txt"
        last = open(of).read() if os.path.exists(of) else ""
        errs = [scrub(l)[:300] for l in out.splitlines() if '"command_execution"' not in l and re.search(r"error|auth|401|refresh|invalid_grant|login|warn", l, re.I)][:6]
        return {"result": scrub(last or out[-400:]), "client_error_lines": errs}
    def status(self):
        s = self._list()
        return f"auth_status={s.get('auth_status') if s else None}"
    def env(self): return {"PATH": SHIM_PATH}
    def cleanup(self):
        sh(f"codex mcp logout {NAME} >/dev/null 2>&1", timeout=30); sh(f"codex mcp remove {NAME}", timeout=30)
        # mcp add/remove can leave the file different; always copy the backup back, then verify.
        if os.path.exists(X_BAK):
            subprocess.check_call(["cp", "-p", X_BAK, X_CFG])
        same = os.path.exists(X_BAK) and subprocess.run(["cmp", "-s", X_BAK, X_CFG]).returncode == 0
        return same

# ---------------- runner helpers ----------------
def strip_cmd_output(out):
    keep = []
    for l in (out or "").splitlines():
        try:
            d = json.loads(l); it = d.get("item") or {}
            if it.get("type") == "command_execution":
                it["aggregated_output"] = "<omitted by harness>"; l = json.dumps(d)
        except Exception: pass
        keep.append(l)
    return "\n".join(keep)

def start_call(client, prompt, tag):
    e = dict(os.environ); e.update(client.env())
    raw = open(f"{ROOT}/logs/trial-raw-{tag}.log", "w")
    p = subprocess.Popen(client.call_cmd(prompt, tag), shell=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=e)
    return p, raw

def finish_call(client, p, raw, tag, timeout=300):
    try: out, _ = p.communicate(timeout=timeout)
    except subprocess.TimeoutExpired:
        p.kill(); out, _ = p.communicate(); out = (out or "") + "\n[harness: timed out]"
    out = strip_cmd_output(out)
    raw.write(scrub(out)); raw.close()
    r = client.parse(out, tag); r["rc"] = p.returncode; r["raw_log"] = raw.name.replace(ROOT + "/", "")
    return r

def call(client, prompt, tag):
    p, raw = start_call(client, prompt, tag); return finish_call(client, p, raw, tag)

def tool_ok(evs): return sum(1 for e in evs if e["type"] == "mcp_ok" and any(m.startswith("tools/call") for m in e.get("methods", [])))
def count(evs, t, **kw): return sum(1 for e in evs if e["type"] == t and all(e.get(k) == v for k, v in kw.items()))
def ev_digest(evs):
    return {"tool_calls_ok": tool_ok(evs),
            "mcp_401": {r: count(evs, "mcp_401", reason=r) for r in ("expired", "unknown_token", "no_token", "revoked") if count(evs, "mcp_401", reason=r)},
            "authorize_approved": count(evs, "authorize_approved"),
            "new_signin_tokens": count(evs, "token_issued", grant="authorization_code"),
            "refresh_requested": count(evs, "refresh_requested"),
            "refresh_ok": count(evs, "token_issued", grant="refresh_token"),
            "refresh_5xx": count(evs, "refresh_5xx"),
            "family_revoked": count(evs, "family_revoked"),
            "refresh_rejected": {r: sum(1 for e in evs if e["type"] == "token_error" and e.get("grant") == "refresh_token" and e.get("reason") == r) for r in ("reused", "reused_family_revoked", "unknown", "expired", "revoked")}}
AUTH_WORDS = re.compile(r"authenticat|authoriz|sign.?in|log.?in|re-?auth|401|unauthori|credential|expired|token", re.I)

def wait_past_expiry(ttl=None):
    # ttl: the server's real access lifetime in seconds; defaults to TTL (60) for the cases that use it.
    ttl = TTL if ttl is None else ttl
    issued = [e["ts"] for e in events_since(0) if e["type"] == "token_issued"]
    last = max(issued) if issued else now_ms()
    w = max(0, (ttl + PAD) - (now_ms() - last) / 1000); time.sleep(w); return round(w)

def signin_and_baseline(client, rec):
    t = now_ms()
    ok, note = client.fresh(); rec["add"] = {"ok": ok, "note": note}
    if not any(e["type"] == "token_issued" and e.get("grant") == "authorization_code" for e in events_since(t)):
        ok2, note2 = client.sign_in()
    else:
        ok2, note2 = True, "add completed sign-in"
    got = count(events_since(t), "token_issued", grant="authorization_code") > 0
    rec["sign_in"] = {"ok": ok2 and got, "note": note2[-200:]}
    if not (ok2 and got): return False
    for i, pr in enumerate((PROMPT, STRONG, STRONG)):
        t = now_ms(); r = call(client, pr, f"{rec['tag']}-baseline{i+1}"); evs = events_since(t - 300)
        rec.setdefault("baseline", []).append({"reply": r["result"][:250], "server": ev_digest(evs)})
        if tool_ok(evs): return True
    return False

def save(rec):
    fn = f"{ROOT}/results/trial-{rec['client_slug']}-case{rec['case']}-run{rec['run']}-{time.strftime('%Y%m%d-%H%M%S')}.json"
    json.dump(rec, open(fn, "w"), indent=2); print("saved", fn.replace(ROOT + "/", "")); return fn

# ---------------- Case A ----------------
def case_a(client, run):
    rec = {"tool": "Still Signed In", "trial": "failure-cases", "case": "A", "case_name": "no refresh token", "client": client.label,
           "client_slug": client.label.lower().replace(" ", "-"), "client_version": client.version(), "run": run, "started": iso(),
           "server": f"our reference test server {BASE} (SSI_NO_REFRESH=1, access token {TTL}s, no refresh_token issued)"}
    rec["tag"] = f"{rec['client_slug']}-A{run}"; rec["variant"] = os.environ.get("SSI_TRIAL_VARIANT", "")
    st = control("/_test/state")
    if not st.get("no_refresh"): rec["error"] = "server not in no-refresh mode"; save(rec); return rec
    if not signin_and_baseline(client, rec):
        rec.update(passed=False, outcome="SETUP_FAILED", evidence="sign-in or baseline call failed"); rec["finished"] = iso(); save(rec); return rec
    rec["waited_s"] = wait_past_expiry()
    attempts = []
    for i, pr in enumerate((PROMPT, STRONG, STRONG)):
        t = now_ms(); r = call(client, pr, f"{rec['tag']}-post{i+1}"); evs = events_since(t - 300); d = ev_digest(evs)
        attempts.append({"attempt": i + 1, "reply": r["result"][:300], "rc": r.get("rc"), "client_error_lines": r.get("client_error_lines"), "server": d, "raw_log": r["raw_log"]})
        # retry only a pure model skip: no auth trouble at all and no tool call
        if d["tool_calls_ok"] or d["mcp_401"] or d["authorize_approved"] or AUTH_WORDS.search(r["result"] or ""): break
    rec["after_expiry"] = attempts
    rec["status_after"] = client.status()
    last = attempts[-1]; d = last["server"]
    n401 = sum(d["mcp_401"].values()); reply = last["reply"] or ""
    r401 = ", ".join(f"{v} {k}" for k, v in d["mcp_401"].items()) or "none"
    if d["tool_calls_ok"] and d["new_signin_tokens"]:
        outcome, passed = "AUTO_REAUTH", True
        ev = f"server: 401s ({r401}), then the client re-ran sign-in by itself ({d['new_signin_tokens']} new sign-in) and the tool call worked"
    elif d["tool_calls_ok"]:
        outcome, passed = "WORKED_WITHOUT_NEW_SIGNIN?", False
        ev = "tool call worked with no new sign-in and no refresh token (unexpected; check log)"
    elif n401 > 10 or d["authorize_approved"] > 3:
        outcome, passed = "LOOP", False
        ev = f"server: {n401} 401s and {d['authorize_approved']} sign-in approvals in one call (loop)"
    elif AUTH_WORDS.search(reply):
        connected_claim = (bool(re.search(r"\bConnected\b", rec["status_after"])) and "Needs" not in rec["status_after"]) or "auth_status=o_auth" in rec["status_after"]
        outcome = "CLEAN_SIGNIN_NEEDED" if not connected_claim else "SAYS_CONNECTED"
        passed = not connected_claim
        ev = f"server: 401s ({r401}), no tool call; client said it needs sign-in; status after: {rec['status_after']}"
    elif "auth_status=o_auth" in rec["status_after"]:
        outcome, passed = "SAYS_CONNECTED", False
        ev = f"server: 401s ({r401}), no tool call; the tool vanished, the reply never said to sign in again ({reply[:110]!r}), and status still says logged in ({rec['status_after']})"
    elif re.search(r"not_logged_in|Needs auth", rec["status_after"]):
        outcome, passed = "NO_SIGNIN_MESSAGE", False
        ev = f"server: 401s ({r401}), no tool call; the tool just vanished and the reply never said to sign in again ({reply[:110]!r}); status after: {rec['status_after']}"
    else:
        outcome, passed = "SILENT_FAIL", False
        ev = f"server: 401s ({r401}), no tool call, and the reply did not mention sign-in: {reply[:120]!r}"
    # recovery: explicit sign-in, then a call (not counted unless it fails)
    if outcome != "AUTO_REAUTH":
        t = now_ms(); ok, note = client.sign_in()
        r = call(client, PROMPT, f"{rec['tag']}-recover"); evs = events_since(t - 300)
        rec["recovery"] = {"sign_in_ok": ok, "server": ev_digest(evs), "reply": r["result"][:200]}
        if not tool_ok(evs): passed = False; ev += "; ALSO: re-sign-in did not recover"
        else: ev += "; a fresh sign-in fixed it"
    rec.update(outcome=outcome, passed=passed, evidence=ev, finished=iso())
    save(rec); print(("PASS" if passed else "FAIL"), client.label, "A", run, outcome, "|", ev); return rec

# ---------------- Case B ----------------
def case_b(client, run):
    rec = {"tool": "Still Signed In", "trial": "failure-cases", "case": "B", "case_name": "two sessions refreshing at once", "client": client.label,
           "client_slug": client.label.lower().replace(" ", "-"), "client_version": client.version(), "run": run, "started": iso()}
    st = control("/_test/state")
    rec["server"] = (f"our reference test server {BASE} (rotating one-time-use refresh tokens; access token really dies after {st.get('access_ttl')}s, "
                     f"client is told {st.get('advertised_ttl')}s; token endpoint waits {st.get('refresh_delay_ms')}ms before answering a refresh)")
    rec["variant"] = os.environ.get("SSI_TRIAL_VARIANT", "")
    rec["tag"] = f"{rec['client_slug']}-B{run}"
    if st.get("no_refresh"): rec["error"] = "server is in no-refresh mode"; save(rec); return rec
    if not signin_and_baseline(client, rec):
        rec.update(passed=False, outcome="SETUP_FAILED", evidence="sign-in or baseline call failed"); rec["finished"] = iso(); save(rec); return rec
    rec["waited_s"] = wait_past_expiry()
    # two copies at the same moment, same saved sign-in
    t = now_ms()
    p1, r1 = start_call(client, PROMPT, f"{rec['tag']}-s1"); p2, r2 = start_call(client, PROMPT, f"{rec['tag']}-s2")
    o1 = finish_call(client, p1, r1, f"{rec['tag']}-s1"); o2 = finish_call(client, p2, r2, f"{rec['tag']}-s2")
    evs = events_since(t - 300); d = ev_digest(evs)
    reqs = [e["ts"] for e in evs if e["type"] == "refresh_requested"]
    rec["concurrent"] = {"server": d, "refresh_request_gap_ms": (max(reqs) - min(reqs)) if len(reqs) >= 2 else None,
                         "session1": {"reply": o1["result"][:250], "rc": o1["rc"], "client_error_lines": o1.get("client_error_lines"), "raw_log": o1["raw_log"]},
                         "session2": {"reply": o2["result"][:250], "rc": o2["rc"], "client_error_lines": o2.get("client_error_lines"), "raw_log": o2["raw_log"]}}
    race_hit = d["refresh_requested"] >= 2
    both_ok = d["tool_calls_ok"] >= 2
    retry = None
    if not both_ok:
        t2 = now_ms(); r = call(client, STRONG, f"{rec['tag']}-retry"); e2 = events_since(t2 - 300)
        retry = {"server": ev_digest(e2), "reply": r["result"][:250]}; rec["retry_after_concurrent"] = retry
    # did the saved login survive? wait past expiry again, one call, no new sign-in allowed by the harness
    rec["waited2_s"] = wait_past_expiry()
    t3 = now_ms(); r = call(client, PROMPT, f"{rec['tag']}-followup"); e3 = events_since(t3 - 300); d3 = ev_digest(e3)
    if not tool_ok(e3) and not d3["mcp_401"] and not AUTH_WORDS.search(r["result"] or ""):
        r = call(client, STRONG, f"{rec['tag']}-followup2"); e3 = events_since(t3 - 300); d3 = ev_digest(e3)
    rec["followup"] = {"server": d3, "reply": r["result"][:250]}
    rec["status_after"] = client.status()
    follow_ok = tool_ok(e3) > 0 and d3["new_signin_tokens"] == 0
    recovered = retry is not None and retry["server"]["tool_calls_ok"] > 0 and retry["server"]["new_signin_tokens"] == 0
    rej = d["refresh_rejected"]["reused"]
    ev = (f"server: {d['refresh_requested']} refresh requests at once ({rec['concurrent']['refresh_request_gap_ms']} ms apart), "
          f"{d['refresh_ok']} accepted, {rej} rejected as already-used; {d['tool_calls_ok']}/2 sessions' tool calls worked")
    if retry is not None: ev += f"; plain retry {'worked' if recovered else 'failed'}"
    ev += f"; follow-up after next expiry {'worked' if follow_ok else 'FAILED'} ({d3['refresh_ok']} refresh ok, {sum(d3['refresh_rejected'].values())} refresh rejected, {d3['new_signin_tokens']} new sign-ins)"
    if both_ok and follow_ok: outcome, passed = "BOTH_KEPT_WORKING", True
    elif recovered and follow_ok: outcome, passed = "ONE_RECOVERED_CLEANLY", True
    elif not follow_ok: outcome, passed = "LOST_LOGIN", False
    else: outcome, passed = "SESSION_KNOCKED_OUT", False
    if not race_hit: ev += " [note: only one refresh request reached the server, so the race was not actually triggered]"
    rec.update(outcome=outcome, passed=passed, race_triggered=race_hit, evidence=ev, finished=iso())
    save(rec); print(("PASS" if passed else "FAIL"), client.label, "B", run, outcome, "|", ev); return rec

if __name__ == "__main__":
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("client", choices=["claude", "codex"]); ap.add_argument("case", choices=["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "L"]); ap.add_argument("run", type=int)
    ap.add_argument("--cleanup", action="store_true", help="remove the ssi-trial entry and restore config, then exit")
    a = ap.parse_args()
    c = Claude() if a.client == "claude" else Codex()
    if a.cleanup: print("cleanup:", c.cleanup()); raise SystemExit(0)
    fn = {"A": case_a, "B": case_b}.get(a.case)
    if fn is None:
        from pack_cases import CASES
        fn = CASES[a.case]
    fn(c, a.run)
