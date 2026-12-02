#!/usr/bin/env python3
"""Builds report.md and badge.svg from results/*.json. Badge shows only what actually ran.
Variant files are separate rows, not part of the 3/3."""
import glob, json, os, datetime
from collections import defaultdict
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
STEPS = ["add server", "sign in", "call a tool", "restart client", "call again", "expiry + refresh", "revoke + re-sign-in"]
today = datetime.date.today().isoformat()

regular, variants = {}, []
for f in sorted(glob.glob(ROOT + "/results/*.json")):
    d = json.load(open(f))
    name = os.path.basename(f)
    if d.get("variant") or "variant" in name or "early-expiry" in name:
        variants.append((f, d)); continue
    regular[(d["client"], d["run"])] = (f, d)

clients = []
for c in ("Claude Code", "Codex"):
    if any(cc == c for cc, _ in regular): clients.append(c)
for c, _ in regular:
    if c not in clients: clients.append(c)

L = ["# Still Signed In: report", "",
     f"Generated {datetime.datetime.now().astimezone().isoformat(timespec='seconds')} (America/New_York).", "",
     "Server under test: a TEST copy of the Horizons MCP server (copied from music-discovery commit in `horizons-test/COPIED_FROM_COMMIT.txt`), real OAuth (discovery, dynamic client registration, PKCE S256, rotating refresh tokens), revoke switch, fake Spotify data. Local only, 127.0.0.1:8788. Never the live server.", ""]
badge_parts = []

def step_cell(s):
    ff = s.get("false_failures", 0)
    extra = []
    if ff: extra.append(f"model skipped tool {ff}x")
    if s.get("saw_expired_401"): extra.append("saw expired-token 401")
    return ("PASS" if s["pass"] else "FAIL") + ((" (" + "; ".join(extra) + ")") if extra else "")

def fname(f): return os.path.basename(f)

for c in clients:
    cr = {r: d for (cc, r), (f, d) in regular.items() if cc == c}
    n = len(cr); passed = sum(1 for d in cr.values() if d["all_pass"])
    ver = next(iter(cr.values()))["client_version"]
    ttl = next(iter(cr.values())).get("access_ttl_s", 120)
    L += [f"## {c} ({ver})", "", f"Full passes: **{passed}/{n} runs** (3/3 needed for a pass). Access token TTL {ttl}s.", ""]
    L += ["| Step | " + " | ".join(f"Run {r}" for r in sorted(cr)) + " | Pass count |",
          "|---|" + "---|" * n + "---|"]
    for i, name in enumerate(STEPS, 1):
        cells, ok = [], 0
        for r in sorted(cr):
            s = next(x for x in cr[r]["steps"] if x["step"] == i)
            cells.append(step_cell(s))
            if s["pass"]: ok += 1
        L.append(f"| {i}. {name} | " + " | ".join(cells) + f" | **{ok}/{n}** |")
    L.append("")
    badge_parts.append((c, passed, max(n, 3)))

ten_min, early, restart = [], [], []
for f, d in variants:
    n = fname(f); v = d.get("variant") or ""
    if "early-expiry-restart" in v or "early-expiry-restart" in n: restart.append((f, d))
    elif "early-expiry" in v or "early-expiry" in n: early.append((f, d))
    else: ten_min.append((f, d))

if ten_min:
    L += ["## 10-minute token variant (not part of the 3/3)", "",
          "This run uses a 600s access token so the expiry step can test recovery from a real expired-token 401, which the 120s runs do not (both clients refresh first). In the run below, Claude Code refreshed 16 seconds after expiry without ever presenting the expired access token, so a 401 was not observed.", ""]
    L += ["| Client | Result | Step 6 (expiry + refresh) | Saw expired-token 401? | Note |", "|---|---|---|---|---|"]
    for f, d in ten_min:
        s6 = next(x for x in d["steps"] if x["step"] == 6)
        L.append(f"| {d['client']} ({d['client_version']}) | {'PASS' if d['all_pass'] else 'FAIL'} all 7 steps | {step_cell(s6)} | {'yes' if s6.get('saw_expired_401') else 'no'} | {s6.get('note','')} |")
    L.append("")

early_badge = []
if early:
    L += ["## Server-side early expiry (step 6b, not part of the 3/3)", "",
          "The test server advertised `expires_in=600` but invalidated access tokens after 60 seconds, so the client presented a token it still believed was valid and got a 401. Outcomes: (a) refreshed on the 401 and the call succeeded automatically; (b) needed a retry prompt; (c) required a re-sign-in; (d) broke.", ""]
    by = defaultdict(list)
    for f, d in early:
        by[d["client"]].append(d)
    L += ["| Client | Run 1 | Run 2 | Run 3 | Saw a 401 | False failures |", "|---|---|---|---|---|---|"]
    for c in ("Claude Code", "Codex"):
        if c not in by: continue
        runs = sorted(by[c], key=lambda d: d.get("run", 0))
        cells = [f"{d.get('outcome','?')} - {d.get('outcome_label','')}" for d in runs]
        while len(cells) < 3: cells.append("-")
        saw = sum(1 for d in runs if d.get("saw_stale_401"))
        ff = sum(d.get("false_failures") or 0 for d in runs)
        L.append(f"| {c} | " + " | ".join(cells[:3]) + f" | {saw}/{len(runs)} | {ff} |")
        early_badge.append((c, ",".join(d.get("outcome","?") for d in runs)))
    L.append("")

if restart:
    L += ["## Server-restart variant (access tokens gone, refresh hashes kept)", "",
          "The in-memory server was restarted mid-session. Access tokens live only in memory, so they disappeared. Refresh-token hashes (never raw tokens) were reloaded from a local mode-600 store so the client could refresh without a new sign-in. A true restart without that store would drop refresh tokens too.", ""]
    L += ["| Client | Outcome | Saw a 401 | Note |", "|---|---|---|---|"]
    for f, d in restart:
        L.append(f"| {d['client']} | {d.get('outcome','?')} - {d.get('outcome_label','')} | {'yes' if d.get('saw_stale_401') else 'no'} | {d.get('note') or 'one run'} |")
    L.append("")

L += ["## Known limitations",
      "- Uses the operator's existing Claude Code and Codex logins. No dedicated test accounts.",
      "- Claude Code runs in an isolated config dir (`claude-home`), so the real Claude Code config and its keychain entry are left untouched.",
      "- Codex uses a temporary entry in the real Codex config (backed up first, removed after the runs, and restored from that backup). The Codex credentials file is never read or copied. `codex mcp add` may also drop an empty `args = []` on an unrelated server entry, so a plain remove is not always a byte-identical restore; the backup is copied back.",
      "- The 'user' approving sign-in is the harness: an `open` shim follows the test server's authorize URL for both Claude Code's /mcp menu and `codex mcp login`. Everything else is the real client doing the real flow.",
      "- With a 120s access token, both clients refresh before sending a request, so the 3/3 expiry step passes without seeing an expired-token 401. The 10-minute variant still didn't produce a 401 (Claude Code refreshed after expiry rather than sending the expired token). The early-expiry test (advertise 600s, invalidate at 60s) is what forces the 401.",
      "- Test server only. It says nothing about any other MCP server."]
open(ROOT + "/report.md", "w").write("\n".join(L) + "\n")

label = "Still signed in: restart, refresh, revoke"
right_parts = [f"{c} {p}/{n}" for c, p, n in badge_parts]
if early_badge:
    right_parts.append("early-expiry " + " · ".join(f"{c} {codes}" for c, codes in early_badge))
right = " · ".join(right_parts) + f" · {today}"
complete = badge_parts and all(p == n for c, p, n in badge_parts)
color = "#2e8b57" if complete else "#b8860b"
w1, w2 = 7 * len(label) + 20, 7 * len(right) + 20
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="{w1+w2}" height="22" role="img" aria-label="{label}: {right}"><rect width="{w1}" height="22" fill="#555"/><rect x="{w1}" width="{w2}" height="22" fill="{color}"/><g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="12"><text x="10" y="15">{label}</text><text x="{w1+10}" y="15">{right}</text></g></svg>'''
open(ROOT + "/badge.svg", "w").write(svg)
print(right)
