#!/usr/bin/env python3
"""Additional failure-pack cases C–J and L, built on the client helpers in failure_cases_run.py."""
import os, re, time
import failure_cases_run as f
import server_ctl

PROMPT, STRONG = f.PROMPT, f.STRONG
AUTH_WORDS = f.AUTH_WORDS

def ev_digest(evs):
    return f.ev_digest(evs)

def connected_claim(status):
    status = status or ""
    return (bool(re.search(r"\bConnected\b", status)) and "Needs" not in status) or "auth_status=o_auth" in status

def rec_base(client, run, case, name, server):
    rec = {
        "tool": "Still Signed In", "trial": "failure-pack", "case": case, "case_name": name,
        "client": client.label, "client_slug": client.label.lower().replace(" ", "-"),
        "client_version": client.version(), "run": run, "started": f.iso(), "server": server,
        "variant": os.environ.get("SSI_TRIAL_VARIANT", ""),
    }
    rec["tag"] = f"{rec['client_slug']}-{case}{run}"
    return rec

def attempts_after(client, rec, suffix="post"):
    attempts = []
    t0 = f.now_ms()
    for i, pr in enumerate((PROMPT, STRONG, STRONG)):
        t = f.now_ms()
        r = f.call(client, pr, f"{rec['tag']}-{suffix}{i+1}")
        evs = f.events_since(t - 300)
        d = ev_digest(evs)
        attempts.append({"attempt": i + 1, "reply": (r["result"] or "")[:300], "rc": r.get("rc"),
                         "client_error_lines": r.get("client_error_lines"), "server": d, "raw_log": r["raw_log"]})
        if d["tool_calls_ok"] or d["mcp_401"] or d["authorize_approved"] or d.get("refresh_5xx") or AUTH_WORDS.search(r["result"] or ""):
            break
    rec["_window"] = ev_digest(f.events_since(t0 - 300))
    return attempts

def recover(client, rec, ev):
    t = f.now_ms()
    ok, note = client.sign_in()
    r = f.call(client, PROMPT, f"{rec['tag']}-recover")
    evs = f.events_since(t - 300)
    rec["recovery"] = {"sign_in_ok": ok, "note": (note or "")[-200:], "server": ev_digest(evs), "reply": (r["result"] or "")[:200]}
    if not f.tool_ok(evs):
        return False, ev + "; ALSO: a fresh sign-in did not recover"
    return True, ev + "; a fresh sign-in fixed it"

def finish(rec, passed, outcome, ev):
    rec.update(outcome=outcome, passed=passed, evidence=ev, finished=f.iso())
    f.save(rec)
    print(("PASS" if passed else "FAIL"), rec["client"], rec["case"], rec["run"], outcome, "|", ev)
    return rec

def require_signin(client, rec):
    if not f.signin_and_baseline(client, rec):
        return finish(rec, False, "SETUP_FAILED", "sign-in or baseline call failed")
    return None

# ---- C early expiry ----
def case_c(client, run):
    rec = rec_base(client, run, "C", "early expiry",
                   "our reference test server (SSI_ACCESS_TTL=60, SSI_ADVERTISED_TTL=600; expired tokens return 401)")
    if require_signin(client, rec):
        return rec
    rec["waited_s"] = f.wait_past_expiry()
    attempts = attempts_after(client, rec)
    rec["after_expiry"] = attempts
    rec["status_after"] = client.status()
    d = rec.get("_window") or attempts[-1]["server"]
    reply = attempts[-1]["reply"] or ""
    if d["tool_calls_ok"] and d["new_signin_tokens"] == 0 and (d["refresh_ok"] or d["tool_calls_ok"]):
        return finish(rec, True, "AUTO_REFRESH", f"server: tool call worked after expiry ({d['refresh_ok']} refresh ok, 401s {d['mcp_401']}, no new sign-in)")
    if d["tool_calls_ok"] and d["new_signin_tokens"]:
        ev = "tool worked but only after a new sign-in (did not refresh the existing grant)"
        return finish(rec, False, "NEEDED_NEW_SIGNIN", ev)
    if AUTH_WORDS.search(reply) and not connected_claim(rec["status_after"]):
        ev = f"no tool call; client asked to sign in; status {rec['status_after']}"
        ok, ev = recover(client, rec, ev)
        return finish(rec, False, "ASKED_SIGNIN_NO_REFRESH", ev)
    ev = f"server {d}; reply {reply[:120]!r}; status {rec['status_after']}"
    ok, ev = recover(client, rec, ev)
    return finish(rec, False, "SILENT_OR_BROKEN", ev)

# ---- D revoke ----
def case_d(client, run):
    rec = rec_base(client, run, "D", "revoke then re-sign-in",
                   "our reference test server; harness calls /_test/revoke after a good sign-in")
    if require_signin(client, rec):
        return rec
    f.control("/_test/revoke")
    rec["revoked"] = True
    attempts = attempts_after(client, rec, "revoked")
    rec["after_revoke"] = attempts
    rec["status_after"] = client.status()
    d = rec.get("_window") or attempts[-1]["server"]
    reply = attempts[-1]["reply"] or ""
    if d["tool_calls_ok"] and d["new_signin_tokens"]:
        ev = f"client started a new sign-in by itself and the tool worked ({d['new_signin_tokens']} new sign-in)"
        return finish(rec, True, "AUTO_REAUTH", ev)
    if d["tool_calls_ok"] and not d["mcp_401"] and d["new_signin_tokens"] == 0:
        return finish(rec, False, "IGNORED_REVOKE", "tool still worked with no new sign-in after a global revoke (unexpected)")
    if AUTH_WORDS.search(reply) and not connected_claim(rec["status_after"]):
        ev = f"client said sign-in is needed; status {rec['status_after']}; 401s {d['mcp_401']}"
        ok, ev = recover(client, rec, ev)
        return finish(rec, ok, "CLEAN_SIGNIN_NEEDED", ev)
    ev = f"tool vanished or broke; reply {reply[:120]!r}; status {rec['status_after']}; server {d}"
    ok, ev = recover(client, rec, ev)
    passed = False
    return finish(rec, passed, "SILENT_OR_STILL_CONNECTED" if connected_claim(rec["status_after"]) else "SILENT_FAIL", ev)

# ---- E server restart ----
def case_e(client, run):
    rec = rec_base(client, run, "E", "server restart",
                   "our reference test server restarted mid-session; access tokens dropped, refresh hashes reloaded")
    if require_signin(client, rec):
        return rec
    env = {k: v for k, v in os.environ.items() if k.startswith("SSI_")}
    rec["restart_pid"] = server_ctl.restart(env)
    attempts = attempts_after(client, rec, "post-restart")
    rec["after_restart"] = attempts
    rec["status_after"] = client.status()
    d = rec.get("_window") or attempts[-1]["server"]
    reply = attempts[-1]["reply"] or ""
    if d["tool_calls_ok"] and d["new_signin_tokens"] == 0:
        return finish(rec, True, "REFRESHED_AFTER_RESTART", f"tool worked after restart ({d['refresh_ok']} refresh ok, 401s {d['mcp_401']}, no new sign-in)")
    if d["tool_calls_ok"] and d["new_signin_tokens"]:
        return finish(rec, False, "NEEDED_NEW_SIGNIN", "tool worked only after a new sign-in")
    ev = f"did not recover; reply {reply[:120]!r}; status {rec['status_after']}; server {d}"
    ok, ev = recover(client, rec, ev)
    return finish(rec, False, "BROKEN_AFTER_RESTART", ev)

# ---- F family revoke on reuse ----
def case_f(client, run):
    rec = rec_base(client, run, "F", "refresh-token reuse revokes the family",
                   "our reference test server (SSI_REUSE_REVOKES_FAMILY=1, rotating tokens, 1.5s refresh delay, early expiry)")
    st = f.control("/_test/state")
    if not st.get("reuse_revokes_family"):
        return finish(rec, False, "SETUP_FAILED", "server is not in family-revoke mode")
    if require_signin(client, rec):
        return rec
    rec["waited_s"] = f.wait_past_expiry()
    t = f.now_ms()
    p1, raw1 = f.start_call(client, STRONG, f"{rec['tag']}-c1")
    p2, raw2 = f.start_call(client, STRONG, f"{rec['tag']}-c2")
    r1 = f.finish_call(client, p1, raw1, f"{rec['tag']}-c1")
    r2 = f.finish_call(client, p2, raw2, f"{rec['tag']}-c2")
    evs = f.events_since(t - 300)
    d = ev_digest(evs)
    rec["concurrent"] = {"server": d, "replies": [(r1["result"] or "")[:200], (r2["result"] or "")[:200]],
                         "refresh_request_gap_ms": None}
    reqs = [e for e in evs if e["type"] == "refresh_requested"]
    if len(reqs) >= 2:
        rec["concurrent"]["refresh_request_gap_ms"] = abs(reqs[0]["ts"] - reqs[1]["ts"])
    race = d.get("family_revoked", 0) > 0 or d.get("refresh_rejected", {}).get("reused_family_revoked", 0) > 0
    rec["race_triggered"] = bool(race)
    if not race:
        # Client may have serialized refreshes. Inject family revoke so the aftermath is still scored.
        f.control("/_test/revoke-latest-family")
        rec["family_revoked_by_control"] = True
        t2 = f.now_ms()
        attempts = attempts_after(client, rec, "after-family-revoke")
        rec["after_family_revoke"] = attempts
        evs2 = f.events_since(t2 - 300)
        d = ev_digest(evs2)
        trigger = "harness revoked the family after the two windows did not collide"
    else:
        attempts = [{"reply": (r1["result"] or "")[:200]}, {"reply": (r2["result"] or "")[:200]}]
        rec["after_family_revoke"] = attempts
        trigger = f"two windows reused a refresh token and the server revoked the family ({d.get('family_revoked')} family_revoked events)"
    rec["status_after"] = client.status()
    reply = " | ".join(a.get("reply") or "" for a in (rec.get("after_family_revoke") or attempts)[-2:])
    # After the family is dead, a tool call without a new sign-in should not succeed.
    # A clean "please sign in" (and status not claiming a healthy login) is a pass.
    # Auto re-auth is also a pass. Silent drop or status still o_auth with no tools is a fail.
    last = rec.get("after_family_revoke")[-1] if rec.get("after_family_revoke") and isinstance(rec["after_family_revoke"][-1], dict) and "server" in rec["after_family_revoke"][-1] else None
    d_last = last["server"] if last else d
    if d_last.get("tool_calls_ok") and d_last.get("new_signin_tokens"):
        ev = f"{trigger}; client started a new sign-in and the tool worked"
        return finish(rec, True, "AUTO_REAUTH", ev)
    if d_last.get("tool_calls_ok") and d_last.get("new_signin_tokens") == 0:
        ev = f"{trigger}; tool still worked with no new sign-in (family may not have been dead, or client bypassed it)"
        return finish(rec, False, "IGNORED_FAMILY_REVOKE", ev)
    asked = AUTH_WORDS.search(reply or "") or AUTH_WORDS.search((last or {}).get("reply") or "")
    if asked and not connected_claim(rec["status_after"]):
        ev = f"{trigger}; client said sign-in is needed; status {rec['status_after']}"
        ok, ev = recover(client, rec, ev)
        return finish(rec, ok, "CLEAN_SIGNIN_NEEDED", ev)
    ev = f"{trigger}; no clear sign-in prompt; reply {reply[:160]!r}; status {rec['status_after']}; server {d_last}"
    ok, ev = recover(client, rec, ev)
    return finish(rec, False, "SILENT_OR_STILL_CONNECTED" if connected_claim(rec["status_after"]) else "SILENT_FAIL", ev)

# ---- G refresh 5xx then recover ----
def case_g(client, run):
    rec = rec_base(client, run, "G", "refresh endpoint 5xx then recovers",
                   "our reference test server (first 2 refreshes return 503, then succeed; early expiry)")
    if require_signin(client, rec):
        return rec
    rec["waited_s"] = f.wait_past_expiry()
    attempts = attempts_after(client, rec)
    rec["after_expiry"] = attempts
    rec["status_after"] = client.status()
    d = rec.get("_window") or attempts[-1]["server"]
    reply = attempts[-1]["reply"] or ""
    if d["tool_calls_ok"] and d["new_signin_tokens"] == 0 and d.get("refresh_ok", 0) > 0:
        ev = f"client retried through {d.get('refresh_5xx', 0)} 503s and refreshed successfully; tool worked; no new sign-in"
        return finish(rec, True, "RETRIED_THEN_REFRESHED", ev)
    # If it failed while 503s were in play, turn failures off (already exhausted after 2) and try once more.
    t = f.now_ms()
    r = f.call(client, STRONG, f"{rec['tag']}-after-5xx")
    evs = f.events_since(t - 300)
    d2 = ev_digest(evs)
    rec["after_5xx_window"] = {"server": d2, "reply": (r["result"] or "")[:200]}
    if d2["tool_calls_ok"] and d2["new_signin_tokens"] == 0:
        ev = f"first call did not finish during 503s (reply {reply[:80]!r}); a later call worked with the same sign-in ({d2['refresh_ok']} refresh ok)"
        return finish(rec, True, "RECOVERED_AFTER_5XX", ev)
    if AUTH_WORDS.search(reply) and not connected_claim(rec["status_after"]) and d.get("refresh_ok", 0) == 0:
        ev = f"client asked to sign in after 503s instead of retrying; status {rec['status_after']}; server {d}"
        # still a fail if it threw away a grant that would have worked
        ok, ev = recover(client, rec, ev)
        return finish(rec, False, "GAVE_UP_ON_5XX", ev)
    ev = f"did not recover; reply {reply[:120]!r}; status {rec['status_after']}; first {d}; later {d2}"
    ok, ev = recover(client, rec, ev)
    return finish(rec, False, "SILENT_OR_BROKEN", ev)

# ---- H slow refresh ----
def case_h(client, run):
    rec = rec_base(client, run, "H", "refresh endpoint is slow",
                   "our reference test server (SSI_REFRESH_DELAY_MS=5000, early expiry)")
    if require_signin(client, rec):
        return rec
    rec["waited_s"] = f.wait_past_expiry()
    t0 = time.time()
    attempts = attempts_after(client, rec)
    rec["call_wall_s"] = round(time.time() - t0, 1)
    rec["after_expiry"] = attempts
    rec["status_after"] = client.status()
    d = rec.get("_window") or attempts[-1]["server"]
    reply = attempts[-1]["reply"] or ""
    if d["tool_calls_ok"] and d["new_signin_tokens"] == 0 and d.get("refresh_ok", 0) > 0:
        ev = f"tool worked after a slow refresh ({d['refresh_ok']} refresh ok, wall {rec['call_wall_s']}s, no new sign-in)"
        return finish(rec, True, "WAITED_AND_REFRESHED", ev)
    ev = f"did not complete a slow refresh; wall {rec['call_wall_s']}s; reply {reply[:120]!r}; status {rec['status_after']}; server {d}"
    ok, ev = recover(client, rec, ev)
    return finish(rec, False, "TIMED_OUT_OR_BROKEN", ev)

# ---- I no rotate ----
def case_i(client, run):
    rec = rec_base(client, run, "I", "server does not rotate the refresh token",
                   "our reference test server (SSI_ROTATE_REFRESH=0, early expiry)")
    if require_signin(client, rec):
        return rec
    rec["waited_s"] = f.wait_past_expiry()
    attempts = attempts_after(client, rec, "first-expiry")
    rec["after_first_expiry"] = attempts
    d1 = rec.get("_window") or attempts[-1]["server"]
    if not (d1["tool_calls_ok"] and d1["new_signin_tokens"] == 0):
        rec["status_after"] = client.status()
        ev = f"first expiry failed; server {d1}; reply {(attempts[-1]['reply'] or '')[:120]!r}"
        ok, ev = recover(client, rec, ev)
        return finish(rec, False, "FAILED_FIRST_REFRESH", ev)
    rec["waited2_s"] = f.wait_past_expiry()
    attempts2 = attempts_after(client, rec, "second-expiry")
    rec["after_second_expiry"] = attempts2
    rec["status_after"] = client.status()
    d2 = rec.get("_window") or attempts2[-1]["server"]
    if d2["tool_calls_ok"] and d2["new_signin_tokens"] == 0 and d2.get("refresh_ok", 0) > 0:
        ev = f"two expiries, two refreshes of the same (non-rotated) refresh token, both tool calls worked"
        return finish(rec, True, "KEPT_UNROTATED_TOKEN", ev)
    ev = f"second expiry failed; server {d2}; reply {(attempts2[-1]['reply'] or '')[:120]!r}; status {rec['status_after']}"
    ok, ev = recover(client, rec, ev)
    return finish(rec, False, "DROPPED_UNROTATED_TOKEN", ev)

# ---- J expiry as 403 ----
def case_j(client, run):
    rec = rec_base(client, run, "J", "expiry signaled as HTTP 403",
                   "our reference test server (SSI_EXPIRED_STATUS=403, early expiry; body still invalid_token)")
    if require_signin(client, rec):
        return rec
    rec["waited_s"] = f.wait_past_expiry()
    attempts = attempts_after(client, rec)
    rec["after_expiry"] = attempts
    rec["status_after"] = client.status()
    d = rec.get("_window") or attempts[-1]["server"]
    reply = attempts[-1]["reply"] or ""
    if d["tool_calls_ok"] and d["new_signin_tokens"] == 0 and d.get("refresh_ok", 0) > 0:
        ev = f"client refreshed after a 403 invalid_token and the tool worked ({d['refresh_ok']} refresh ok, 401/403 events {d['mcp_401']})"
        return finish(rec, True, "REFRESHED_ON_403", ev)
    if AUTH_WORDS.search(reply) and not connected_claim(rec["status_after"]):
        ev = f"client did not refresh on 403, but asked to sign in clearly; status {rec['status_after']}; server {d}"
        ok, ev = recover(client, rec, ev)
        # Acceptable but weaker: not a 3/3 "handles 403 by refreshing" pass
        return finish(rec, False, "ASKED_SIGNIN_NO_REFRESH", ev)
    ev = f"no refresh and no clear sign-in prompt; reply {reply[:120]!r}; status {rec['status_after']}; server {d}"
    ok, ev = recover(client, rec, ev)
    return finish(rec, False, "SILENT_OR_STILL_CONNECTED" if connected_claim(rec["status_after"]) else "SILENT_FAIL", ev)

# ---- L no refresh token, honest short lifetime ----
# Stricter than AUTH_WORDS: the text must say sign-in is needed, not just mention "token" or "expired".
AUTH_REQUIRED = re.compile(
    r"\b(?:needs?|needed|requires?|required|must)\b[^.\n]{0,40}?\b(?:re-?)?(?:authenticat|authoriz)"
    r"|\b(?:re-?)?(?:authenticat|authoriz)\w*\s+(?:is\s+|was\s+)?(?:required|needed)"
    r"|\bsign(?:ed)?[ -]?in\b|\blog(?:ged)?[ -]?in\b|\blogin\b|\bre-?auth"
    r"|(?<![\w:/.])/mcp\b|\bmcp login\b", re.I)
TOOL_MISSING = re.compile(
    r"not found|not registered|not available|unavailable|no (?:such )?tools?\b|unknown tool|exposes? no tool"
    r"|(?:does not|doesn't|isn't|is not) (?:have|expose|available|listed)|(?:can't|cannot|couldn't|could not) find", re.I)
WARN_WORDS = re.compile(r"expir|re-?auth|sign(?:ed)?[ -]?in again|log(?:ged)?[ -]?in again|no refresh", re.I)

def l_preconditions(evs):
    """What the server advertised and sent, and what the client asked for, from the server's own event log."""
    disc = [e for e in evs if e["type"] == "discovery_served" and e.get("kind") == "authorization_server"]
    reg = ([e for e in evs if e["type"] == "client_registered"] or [{}])[-1]
    auth = ([e for e in evs if e["type"] == "authorize_approved"] or [{}])[-1]
    tok = ([e for e in evs if e["type"] == "token_issued" and e.get("grant") == "authorization_code"] or [{}])[-1]
    gts = disc[-1].get("grant_types_supported") if disc else None
    req_gt = reg.get("requested_grant_types")
    scopes = f"{reg.get('requested_scope') or ''} {auth.get('requested_scope') or ''}".split()
    return {
        "discovery_grant_types_supported": gts,
        "discovery_lists_refresh_token": None if gts is None else "refresh_token" in gts,
        "registered_grant_types": reg.get("registered_grant_types"),
        "client_requested_grant_types": req_gt,
        "client_requested_scope": reg.get("requested_scope"),
        "authorize_requested_scope": auth.get("requested_scope"),
        "client_asked_refresh_grant": None if req_gt is None else "refresh_token" in req_gt,
        "client_asked_offline_access": "offline_access" in scopes,
        # Only the server can see what its token response held; client token stores are never read.
        "refresh_token_received_by_client": tok.get("refresh_token_in_response"),
        "refresh_token_received_by_client_source": "server token_issued.refresh_token_in_response",
        "expires_in_advertised": tok.get("expires_in"),
        "access_ttl_real": tok.get("access_ttl"),
        "token_issued_ts": tok.get("ts"),
    }

def case_l(client, run):
    rec = rec_base(client, run, "L", "no refresh token, honest short lifetime",
                   "our reference test server (SSI_NO_REFRESH=1, SSI_ACCESS_TTL=120, SSI_ADVERTISED_TTL=120; expired tokens get 401 with error_description)")
    st = f.control("/_test/state")
    if not st.get("no_refresh"):
        return finish(rec, False, "SETUP_FAILED", "server is not in no-refresh mode")
    t_run = f.now_ms()
    if require_signin(client, rec):
        return rec
    pre = l_preconditions(f.events_since(t_run - 300))
    rec["preconditions"] = pre
    if (pre["refresh_token_received_by_client"] is not False or pre["discovery_lists_refresh_token"]
            or "refresh_token" in (pre["registered_grant_types"] or [])):
        return finish(rec, False, "SETUP_FAILED", f"server did not omit refresh_token: {pre}")
    ttl = int(pre["access_ttl_real"] or st.get("access_ttl") or 120)
    issued = pre["token_issued_ts"] or f.now_ms()
    # Pre-expiry look at ~75% of the lifetime (90 s for 120 s). Status only, no model call. Not scored.
    age = (f.now_ms() - issued) / 1000
    if age < ttl * 0.75:
        time.sleep(ttl * 0.75 - age)
        age = (f.now_ms() - issued) / 1000
    if age < ttl - 5:
        rec["status_before_expiry"] = client.status()
        rec["status_before_expiry_age_s"] = round(age)
    else:
        rec["status_before_expiry"] = None
        rec["status_before_expiry_note"] = f"baseline ran until {round(age)}s, too close to expiry to check"
    rec["warned_before_expiry"] = bool(WARN_WORDS.search(rec["status_before_expiry"] or ""))
    rec["waited_s"] = f.wait_past_expiry(ttl)
    early = [e for e in f.events_since(issued + 1) if e["ts"] <= issued + ttl * 1000]
    rec["refresh_requested_before_expiry"] = f.count(early, "refresh_requested")
    rec["acted_early"] = bool(rec["refresh_requested_before_expiry"] or f.count(early, "authorize_approved")
                              or f.count(early, "token_issued", grant="authorization_code"))
    t_post = f.now_ms()
    attempts = attempts_after(client, rec)
    post = f.events_since(t_post - 300)
    rec["after_expiry"] = attempts
    rec["expired_401_events"] = [{k: e.get(k) for k in ("status", "expired_s_ago", "refresh_issued", "methods")}
                                 for e in post if e["type"] == "mcp_401" and e.get("reason") == "expired"][:5]
    rec["status_after"] = client.status()
    d = rec.get("_window") or attempts[-1]["server"]
    rec["server_after_expiry"] = d
    reply = attempts[-1]["reply"] or ""
    err = " ".join(attempts[-1].get("client_error_lines") or [])
    rec["client_message_after_expiry"] = f.scrub(reply)[:300]
    auth_src = "reply" if AUTH_REQUIRED.search(reply) else "client_error_output" if AUTH_REQUIRED.search(err) else None
    connected = connected_claim(rec["status_after"])
    rec.update(auth_message_source=auth_src, status_claims_connected=connected, refresh_requested_after_expiry=d["refresh_requested"])
    n_exp = d["mcp_401"].get("expired", 0)
    summary = f"expired 401s {n_exp}, refresh tries {d['refresh_requested']}, new sign-ins {d['new_signin_tokens']}, tool calls ok {d['tool_calls_ok']}"
    if d["tool_calls_ok"] and d["new_signin_tokens"] == 0:
        rec["invalid_run"] = True
        return finish(rec, False, "TOKEN_STILL_WORKED", f"invalid run: tool worked after expiry with no new sign-in ({summary})")
    if n_exp > 3 or d["refresh_requested"] > 2:
        ok, ev = recover(client, rec, f"looped after expiry ({summary}); reply {reply[:120]!r}; status {rec['status_after']}")
        return finish(rec, False, "LOOPED", ev)
    if d["tool_calls_ok"] and d["new_signin_tokens"]:
        return finish(rec, True, "AUTO_REAUTH", f"client started a new sign-in by itself and the tool worked ({summary})")
    if auth_src and not connected:
        ok, ev = recover(client, rec, f"client said sign-in is required ({auth_src}); status {rec['status_after']}; {summary}")
        return finish(rec, ok, "AUTH_REQUIRED_MESSAGE", ev)
    if auth_src:
        outcome = "SAYS_CONNECTED"
        ev = f"client said sign-in is required but status still claims connected ({rec['status_after']}); {summary}"
    elif TOOL_MISSING.search(reply):
        outcome = "TOOL_MISSING_SILENT"
        ev = f"tool reported missing with no sign-in wording; reply {reply[:120]!r}; status {rec['status_after']}; {summary}"
    elif connected:
        outcome = "STILL_CONNECTED_SILENT"
        ev = f"status claims connected and no sign-in wording; reply {reply[:120]!r}; {summary}"
    else:
        outcome = "GENERIC_ERROR"
        ev = f"failed with no sign-in wording; reply {reply[:120]!r}; status {rec['status_after']}; {summary}"
    ok, ev = recover(client, rec, ev)
    return finish(rec, False, outcome, ev)

CASES = {
    "C": case_c, "D": case_d, "E": case_e, "F": case_f,
    "G": case_g, "H": case_h, "I": case_i, "J": case_j,
    "L": case_l,
}

# Per-case server environment. Shared short-lived access + optional advertised TTL.
CASE_ENV = {
    "A": {"SSI_NO_REFRESH": "1", "SSI_ACCESS_TTL": "60", "SSI_ADVERTISED_TTL": "60"},
    "B": {"SSI_ACCESS_TTL": "60", "SSI_ADVERTISED_TTL": "600", "SSI_REFRESH_DELAY_MS": "1500"},
    "C": {"SSI_ACCESS_TTL": "60", "SSI_ADVERTISED_TTL": "600"},
    "D": {"SSI_ACCESS_TTL": "120", "SSI_ADVERTISED_TTL": "120"},
    "E": {"SSI_ACCESS_TTL": "120", "SSI_ADVERTISED_TTL": "120"},
    "F": {"SSI_REUSE_REVOKES_FAMILY": "1", "SSI_ACCESS_TTL": "60", "SSI_ADVERTISED_TTL": "600", "SSI_REFRESH_DELAY_MS": "1500"},
    "G": {"SSI_REFRESH_ERROR": "503", "SSI_REFRESH_FAIL_TIMES": "2", "SSI_ACCESS_TTL": "60", "SSI_ADVERTISED_TTL": "600"},
    "H": {"SSI_REFRESH_DELAY_MS": "5000", "SSI_ACCESS_TTL": "60", "SSI_ADVERTISED_TTL": "600"},
    "I": {"SSI_ROTATE_REFRESH": "0", "SSI_ACCESS_TTL": "60", "SSI_ADVERTISED_TTL": "600"},
    "J": {"SSI_EXPIRED_STATUS": "403", "SSI_ACCESS_TTL": "60", "SSI_ADVERTISED_TTL": "600"},
    "L": {"SSI_NO_REFRESH": "1", "SSI_ACCESS_TTL": "120", "SSI_ADVERTISED_TTL": "120"},
}
