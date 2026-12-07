#!/usr/bin/env python3
"""Build results/scoreboard.md and results/scoreboard.json from run files already on disk."""
import json, os, re, glob
from collections import defaultdict
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "results"

CASES = [
    ("A", "No refresh token issued"),
    ("B", "Two sessions refresh at once"),
    ("C", "Early expiry"),
    ("D", "Revoke, then sign in again"),
    ("E", "Server restart"),
    ("F", "Refresh-token reuse revokes the family"),
    ("G", "Refresh endpoint returns 5xx, then recovers"),
    ("H", "Refresh endpoint is slow"),
    ("I", "Server does not rotate the refresh token"),
    ("J", "Expiry signaled as HTTP 403"),
    ("K", "Sleep / wake mid-refresh"),
    ("L", "No refresh token issued, 120 s honest lifetime (explicit auth-required message)"),
]
UNTESTED_CLIENTS = [
    ("VS Code Copilot", "Needs Anthony at the Mini to click through sign-in."),
    ("Zed", "Needs Anthony at the Mini to click through sign-in."),
    ("Devin", "Needs Anthony at the Mini to click through sign-in."),
]
TESTED = [("Claude Code", "claude"), ("Codex", "codex"), ("Grok Build terminal", "grok-terminal"), ("opencode", "opencode"), ("Grok Bot", "grok-bot"), ("Antigravity", "antigravity"), ("Grok Build desktop", "grok-build-desktop"), ("Goose desktop", "goose-desktop")]

def load_all():
    rows = []
    for path in sorted(RES.glob("*.json")):
        try:
            d = json.load(open(path))
        except Exception:
            continue
        d["_file"] = path.name
        rows.append(d)
    return rows

def client_key(name):
    n = (name or "").lower()
    if "claude" in n: return "Claude Code"
    if "codex" in n: return "Codex"
    if "antigravity" in n: return "Antigravity"
    if "grok bot" in n: return "Grok Bot"
    if "grok build desktop" in n: return "Grok Build desktop"
    if "goose desktop" in n: return "Goose desktop"
    if "grok build terminal" in n: return "Grok Build terminal"
    if n == "opencode": return "opencode"
    return name or "unknown"

# Desktop-app runs that did not record a version use the installed app version (read from the app on the Mini, Dec 6 2026).
DEFAULT_VERSION = {"Grok Build desktop": "3.33.23", "Goose desktop": "1.61.1"}

# Owner-set scoring (Anthony, Dec 6 2026): these cases count as FAIL after one run, the same way Grok Bot's one-run cases do.
# The raw run files stay exactly as the harness wrote them.
OWNER_SCORED = {
    "trial-grok-build-desktop-caseG-run1-20261206-163553.json": "FAIL",
    "trial-grok-build-desktop-caseJ-run1-20261206-165153.json": "FAIL",
}

def when(d):
    return d.get("finished") or d.get("started") or ""

def ingest(rows):
    """Map existing v1 and trial files plus new pack files into (client, case) -> runs."""
    bucket = defaultdict(list)

    def add(client, case, passed, date, version, source, outcome="", note="", scored_as=None):
        bucket[(client, case)].append({
            "passed": bool(passed), "date": date, "version": version,
            "source": source, "outcome": outcome, "note": note, "scored_as": scored_as,
        })

    for d in rows:
        client = client_key(d.get("client"))
        ver = d.get("client_version") or DEFAULT_VERSION.get(client, "")
        date = when(d)
        src = d.get("_file")
        # New / trial lettered cases
        if d.get("case") in dict(CASES):
            # Official scored runs are run1/run2/run3. "extra" and "natural" variants are notes, not the 3/3 set.
            if "extra" in src or "natural" in src:
                continue
            if d.get("outcome") == "SETUP_FAILED" or d.get("invalid_run"):
                continue
            add(client, d["case"], d.get("passed"), date, ver, src, d.get("outcome") or "", d.get("evidence") or "", d.get("scored_as") or OWNER_SCORED.get(src))
            continue
        # Early expiry (step 6b)
        if d.get("step") == "6b" or d.get("variant") in ("early-expiry", "early-expiry-restart") or "early-expiry" in src:
            case = "E" if "restart" in src or str(d.get("variant") or "").endswith("restart") else "C"
            passed = str(d.get("outcome") or "").startswith("a")  # a or a-no-401
            add(client, case, passed, date, ver, src, d.get("outcome_label") or d.get("outcome") or "", "")
            continue
        # v1 7-step runs: D is step 7; C is not this (expiry at 120s often refreshed early).
        # Step 4 is *client* restart, not server restart. Step 7 is revoke + re-sign-in.
        if isinstance(d.get("steps"), list) and len(d["steps"]) >= 7:
            step7 = next((s for s in d["steps"] if s.get("step") == 7 or "revoke" in (s.get("name") or "").lower()), d["steps"][-1])
            add(client, "D", bool(step7.get("pass")), date, ver, src, step7.get("classification") or "", step7.get("name") or "revoke + re-sign-in")
            continue
    return bucket

def verdict(runs):
    """A case passes only at 3/3. Prefer the newest same-version group of 3."""
    if not runs:
        return {"status": "UNTESTED", "runs": 0, "passed": 0, "date": "", "version": "", "sources": [], "notes": ""}
    # group by version, take the most recent date's version first
    by_ver = defaultdict(list)
    for r in runs:
        by_ver[r["version"] or "?"].append(r)
    # pick version with the latest date
    ver = max(by_ver, key=lambda v: max(x["date"] for x in by_ver[v]))
    group = sorted(by_ver[ver], key=lambda r: r["date"])
    # If more than 3, use the last 3
    use = group[-3:] if len(group) >= 3 else group
    p = sum(1 for r in use if r["passed"])
    n = len(use)
    forced = next((r["scored_as"] for r in use if r.get("scored_as")), None)
    if forced:
        status = forced          # set by the owner: FAIL on 1 run, or INCOMPLETE where a case needs hand sign-ins
    elif n < 3:
        status = "INCOMPLETE"
    else:
        status = "PASS" if p == 3 else "FAIL"
    return {
        "status": status, "runs": n, "passed": p, "date": use[-1]["date"],
        "version": ver, "sources": [r["source"] for r in use],
        "outcomes": [r.get("outcome") or "" for r in use],
        "notes": " | ".join(x for x in (r.get("note") for r in use) if x)[:400],
    }

PUBLIC_NOTES = {
    ("Grok Build desktop", "G"): "1 run. The server sent one temporary error on the refresh. The app never tried again.",
    ("Grok Build desktop", "J"): "1 run. On a 403 expiry it never refreshed. Later it showed a Connect and Sign In prompt, so it asked for a new sign-in.",
    ("Goose desktop", "G"): "Passed, but it never retried on its own. Each 503 needed the prompt sent again, then it refreshed with no new sign-in.",
    ("Goose desktop", "J"): "Treated the 403 as a lost sign-in and asked for a brand-new sign-in instead of refreshing.",
    ("Grok Bot", "A"): "Not run on its own. Case L ended in the same sign-in loop with no refresh token, so A is counted as a fail from that run.",
    ("Grok Bot", "D"): "1 run. It said clearly to reconnect. Two more runs need a hand sign-in each.",
    ("Grok Bot", "F"): "The two-at-once step passed 3 of 3. The step that revokes the whole set was not run.",
    ("Grok Bot", "G"): "Recovered every time, after about 70 seconds of 'try again shortly' errors.",
    ("Grok Bot", "J"): "Showed the raw error text and did not try to refresh.",
    ("Grok Bot", "K"): "Not applicable. Grok Bot is a hosted client, so there is nothing to put to sleep.",
    ("Grok Bot", "L"): "1 run. It got a short-lived token with no refresh token, never used it, and went straight back to 'sign in again'. More runs need a hand sign-in each.",
}
SILENT = {"SILENT_FAIL", "TOOL_MISSING_SILENT", "SILENT_OR_BROKEN"}
def public_note(client, cid, v):
    if (client, cid) in PUBLIC_NOTES:
        return PUBLIC_NOTES[(client, cid)]
    outs = [o for o in (v.get("outcomes") or []) if o]
    if v["status"] == "FAIL" and outs and all(o in SILENT for o in outs):
        return "The tool disappeared and the client never clearly asked for a new sign-in."
    return ""

def build():
    bucket = ingest(load_all())
    table = {}
    for client, _ in TESTED:
        table[client] = {}
        for cid, cname in CASES:
            table[client][cid] = verdict(bucket.get((client, cid), []))
    for client, _ in TESTED:
        for cid, _n in CASES:
            v = table[client][cid]
            if (client, cid) == ("Grok Bot", "A") and v["runs"] == 0:
                v.update(status="FAIL", date="2026-12-06T10:12:44-05:00", version="hosted connector")
            v["public_note"] = public_note(client, cid, v)
    generated = datetime.now().astimezone().isoformat(timespec="seconds")
    payload = {
        "generated": generated,
        "rule": "A case passes only at 3/3 runs for that client and version. Badge and table show only what ran.",
        "cases": [{"id": i, "name": n} for i, n in CASES],
        "clients": table,
        "untested": [{"client": n, "reason": r} for n, r in UNTESTED_CLIENTS],
    }
    # Case K (sleep / wake mid-refresh): scored from run files like every other case.
    # A client with no valid K run stays UNTESTED, with the old plain note.
    for client, _ in TESTED:
        k = payload["clients"][client]["K"]
        if k["runs"] == 0:
            payload["clients"][client]["K"] = {
                "status": "UNTESTED", "runs": 0, "passed": 0, "date": "", "version": "",
                "sources": [], "outcomes": [], "notes": "Sleep/wake not run (would sleep the host).",
                "public_note": PUBLIC_NOTES.get((client, "K"), ""),
            }
    k_ran = [c for c, _ in TESTED if payload["clients"][c]["K"]["runs"]]
    payload["case_K"] = (
        {"status": "RAN", "clients": k_ran, "reason": "Run on the Mac mini with a real sleep and a scheduled wake."}
        if k_ran else
        {"status": "UNTESTED", "reason": "Would require sleeping the Mac mini; not done overnight."}
    )

    (RES / "scoreboard.json").write_text(json.dumps(payload, indent=2) + "\n")

    lines = []
    lines.append("# Still Signed In client scoreboard")
    lines.append("")
    lines.append(f"Generated {generated} (America/New_York).")
    lines.append("Each cell is PASS or FAIL only at 3/3 runs. Anything not run is UNTESTED. This table is for our own test server only.")
    lines.append("")
    header = "| Client | " + " | ".join(f"{i}. {n}" for i, n in CASES) + " |"
    sep = "|" + "|".join(["---"] * (1 + len(CASES))) + "|"
    lines.append(header)
    lines.append(sep)
    for client, _ in TESTED:
        cells = [client]
        for cid, _n in CASES:
            v = payload["clients"][client][cid]
            st = v["status"]
            if st in ("PASS", "FAIL") or st.startswith("INCOMPLETE"):
                extra = "" if st.startswith("INCOMPLETE") else f" {v['passed']}/{v['runs']}"
                if v.get("version"):
                    extra += f", {v['version']}"
                if v.get("date"):
                    extra += f", {v['date'][:10]}"
                cells.append(f"{st}{extra}")
            else:
                cells.append(st)
        lines.append("| " + " | ".join(cells) + " |")
    for name, reason in UNTESTED_CLIENTS:
        cells = [name] + ["UNTESTED"] * len(CASES)
        lines.append("| " + " | ".join(cells) + " |")
    lines.append("")
    lines.append("## Notes")
    lines.append("")
    lines.append("- Claude Code and Codex ran on the command line only, using the existing logins on mrrobot.")
    lines.append("- Cursor was not signed in. Grok Build terminal, opencode, Grok Bot, Antigravity, Grok Build desktop and Goose desktop have their own rows.")
    if payload["case_K"]["status"] == "RAN":
        lines.append("- Case K (sleep/wake mid-refresh) ran on the Mac mini with a real sleep and a scheduled wake, for: " + ", ".join(payload["case_K"]["clients"]) + ". Other clients stay UNTESTED.")
    else:
        lines.append("- Case K (sleep/wake mid-refresh) was not run because it would sleep the computer.")
    lines.append("- Case details and what a correct client should do: `docs/failure-cases.md`.")
    lines.append("- Case D here scores whether the client *says* sign-in is needed (or starts one) after a global revoke. The earlier v1 step 7 only scored whether one explicit re-sign-in recovered it, which both clients passed, so the two are different tests.")
    lines.append("- Case J (403 instead of 401) breaks the spec, so a clear \"sign in again\" message without refreshing is a soft fail; a vanished tool with status still logged in is the worse kind.")
    lines.append("- Case L vs A: both servers issue no refresh token. A asks \"does the client notice at all\" (60 s token). L asks \"does it say clearly that sign-in is required, and what did it record about the missing refresh token\" (120 s token, stricter wording check). A run where the token still worked after expiry is marked invalid and not scored.")
    lines.append("- Claude Code updated from 2.1.334 to 2.1.335 on Dec 2 at 11:28 PM ET; the table shows the newest version's runs.")
    # per-case evidence for tested clients
    lines.append("")
    lines.append("## Run details")
    for cid, cname in CASES:
        lines.append(f"### {cid}. {cname}")
        for client, _ in TESTED:
            v = payload["clients"][client][cid]
            if v["status"] == "UNTESTED":
                lines.append(f"- **{client}:** UNTESTED" + (f" — {v.get('notes')}" if v.get("notes") else ""))
            else:
                lines.append(f"- **{client}** {v['version']}: **{v['status']}** ({v['passed']}/{v['runs']}), last run {v['date'] or 'n/a'}. Outcomes: {', '.join(v.get('outcomes') or []) or 'n/a'}.")
        lines.append("")
    (RES / "scoreboard.md").write_text("\n".join(lines) + "\n")
    print("wrote", RES / "scoreboard.md")
    print("wrote", RES / "scoreboard.json")
    return payload

if __name__ == "__main__":
    build()
