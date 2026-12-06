# Still Signed In

## Dec 6, 2026

- Anthony picked the look at 11:21 AM ET ("runways look tyrells layout"): Tyrell's four-section layout and Runway's paper palette, oversized type, and hero key illustration.
- The homepage generates its scores from `results/scoreboard.json`. Joanna can edit the check descriptions in `site/home/checks.json` and rebuild.
- The homepage and scoreboard checks passed. The local server returned HTTP 200 for the homepage, scoreboard, privacy page, and required assets.
- The homepage review pass softened the hero illustration edges, linked Anthony's name, and added checks for stale HTML, clients with zero runs, and encoded dashes. The run-based score totals were replaced on Dec 6 with status-based totals that count PASS, FAIL, and INCOMPLETE.
- The second fix pass requires each client's counted case IDs to match `site/home/checks.json` and each score card to have a mapped fill. It also corrected the hero image dimensions and capped score text below the headline. Both page checks passed with Claude Code at 9/11 and Codex at 5/11.
- Open check: visually verify the revised hero fade and type sizes at desktop and mobile widths. Local browser access was unavailable. A CSS calculation verified that the headline stays larger than the score.
- Open decision: Anthony's approval of the preview before anything goes live.
- Scoreboard redesign (Whiterose, Dec 6, after Anthony's 12:36 PM OK): /scoreboard/ now uses home.css chrome and colors, client summary cards on top (status-based P/T, same math as the homepage), then the per-case tables (stacked rows on phones). `site/scoreboard/build.mjs` also writes `site/badge.svg` from the data (Claude Code 9/11, Codex 5/11), replacing the stale Dec 2 badge. Privacy page restyled, words unchanged except the footer. Joanna's final check lines and helper copy applied.
- Checked in headless Chrome at 375px and 1440px: no sideways scroll on /, /scoreboard/, /privacy/; smallest text 17px mobile, 20px desktop; #case-H jump works.
- Open questions for Colby/Anthony: Antigravity shows 6/6 (only 6 cases run; card also shows 6 UNTESTED). Root `badge.svg` (README badge) still has the old Dec 2 text. Privacy header has the wordmark only, no nav, to keep its words unchanged. `site/styles.css` is now unused; delete it?
- Logo wired in (Whiterose, Dec 6, after Anthony's 12:47 PM pick "use the first key"): copied only, nothing redrawn. site/favicon.ico plus site/assets/logo/ (ssi-mark.svg, favicon-16/32.png, apple-touch-icon.png, icon-512.png). All three pages now use those icon links instead of badge.svg, and a 36px mark (alt="" aria-hidden) sits beside the wordmark. site/badge.svg is still generated for README use. home/check.mjs checks the icon links, header mark and files on every page. Open: icon-512.png is not linked from any page yet (no web manifest); the root badge.svg still has the stale Dec 2 text.

## Dec 6, 2026 (evening, going live)

- Live branch `site/live-20261206` is Whiterose's layout with Elliot's Joanna-line headings (commit 8fb585a) plus today's results. No root `badge.svg` or `site/styles.css` changes.
- Added results: Antigravity A, B, D, F and L (FAIL 0/3 each; harness f01bb6f, data ba333ce). Grok Build desktop C, E, H, I PASS 3/3, G and J FAIL on 1 run each. Goose desktop C PASS 3/3, E INCOMPLETE (2 valid runs of 3).
- `harness/make_scoreboard.py` rebuilt `results/scoreboard.json` and `.md`. Grok Build desktop G and J are scored FAIL through `OWNER_SCORED`, so the raw run files stay untouched. Desktop runs without a version use the installed app version (Grok Build 3.33.23, Goose 1.61.1).
- Antigravity now reads 6/11: 6 PASS, 5 FAIL, only K not run. The old 6/12 card was the partial-coverage format and no longer applies. The scoreboard check was updated to match.
