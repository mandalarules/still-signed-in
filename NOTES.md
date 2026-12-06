# Still Signed In

## Dec 6, 2026

- Anthony picked the look at 11:21 AM ET ("runways look tyrells layout"): Tyrell's four-section layout and Runway's paper palette, oversized type, and hero key illustration.
- The homepage generates its scores from `results/scoreboard.json`. Joanna can edit the check descriptions in `site/home/checks.json` and rebuild.
- The homepage and scoreboard checks passed. The local server returned HTTP 200 for the homepage, scoreboard, privacy page, and required assets.
- The homepage review pass softened the hero illustration edges, linked Anthony's name, and added checks for stale HTML, clients with zero runs, and encoded dashes. The run-based score totals were replaced on Dec 6 with status-based totals that count PASS, FAIL, and INCOMPLETE.
- The second fix pass requires each client's counted case IDs to match `site/home/checks.json` and each score card to have a mapped fill. It also corrected the hero image dimensions and capped score text below the headline. Both page checks passed with Claude Code at 9/11 and Codex at 5/11.
- Open check: visually verify the revised hero fade and type sizes at desktop and mobile widths. Local browser access was unavailable. A CSS calculation verified that the headline stays larger than the score.
- Open decision: Anthony's approval of the preview before anything goes live.
