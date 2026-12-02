# Form answers that need Anthony's own sign-in

Nothing in this file has been submitted. Each path below is a signed-in web form, a paid-plan requirement, or a CLI login. Do not paste tokens into these forms.

Honest claim to use everywhere: this kit tests Claude Code and Codex against the bundled reference OAuth MCP server only. It does not test anyone else's server.

## 1. Official Anthropic plugin directory

- Official path: [claude.ai/directory/manage](https://claude.ai/directory/manage) (Developer Portal). Choose **Submit new**, then **Plugin bundle**.
- PRs to [anthropics/claude-plugins-official](https://github.com/anthropics/claude-plugins-official) are not the current submission path. Anthropic's docs say those PRs are not monitored.
- Requirements from Anthropic's plugin directory docs: a paid Claude plan (Pro, Max, or Team, confirm on the portal if the list has changed), and GitHub connected in Claude settings so the repo can be selected.
- Repository: `https://github.com/mandalarules/still-signed-in`
- Plugin path: leave empty (plugin at repo root; manifest is `.claude-plugin/plugin.json`)
- Branch: `main` (or leave default)
- Name: Still Signed In
- Short description (for the directory): Local test kit that checks whether Claude Code or Codex stay signed in after a restart, a token refresh, a revoke, or a server that cuts a login short. Results cover the bundled reference OAuth server only.
- Homepage: `https://stillsignedin.netlify.app`
- License: MIT (draft license in the repo; confirm before calling it final)

- Icon: `claude plugin validate` passed, with an official-directory warning `ICON_MISSING`. Anthropic says a square PNG (512–2048 px, under 2 MB) at `.claude-plugin/icon.png` may become the listing icon only the first time the plugin is saved or submitted in the developer portal. Add that icon before Anthony submits. Do not use SVG or WebP.

This step needs Anthony signed into claude.ai. It was not started.

## 2. Official Cursor Marketplace

- Official path: [cursor.com/marketplace/publish](https://cursor.com/marketplace/publish) while signed into a Cursor account. Docs: [cursor.com/docs/plugins/marketplace](https://cursor.com/docs/plugins/marketplace) (confirm the live URL if the docs move). Submission is manually reviewed.
- Repository: `https://github.com/mandalarules/still-signed-in`
- Manifest already in the repo: `.cursor-plugin/plugin.json`
- Name: Still Signed In
- Description: Local test kit that checks whether Claude Code or Codex stay signed in after a restart, a token refresh, a revoke, or a server that cuts a login short. Results cover the bundled reference OAuth server only.
- Homepage: `https://stillsignedin.netlify.app`
- License: MIT (draft, as above)

This step needs Anthony signed into Cursor. It was not started.

## 3. cursor.directory (community, not Cursor official)

- Path: [cursor.directory/plugins/new](https://cursor.directory/plugins/new)
- Sign in required.
- GitHub repo: `https://github.com/mandalarules/still-signed-in`
- Same name and description as section 2.

Needs Anthony. Not started.

## 4. grok-build.directory (cursor/community-plugins repo)

- The GitHub repo [cursor/community-plugins](https://github.com/cursor/community-plugins) does not accept data PRs. Its README says to submit at [grok-build.directory/plugins/new](https://grok-build.directory/plugins/new) while signed in with X, GitHub, or Google, then paste the GitHub repo URL.
- Repo URL to paste: `https://github.com/mandalarules/still-signed-in`

Needs Anthony. Not started.

## 5. ClawHub

- Publish is `clawhub login` (GitHub) then a CLI publish, not a pull request.
- Stopped here. Needs Anthony's login if we want a ClawHub listing.

## 6. Official MCP Registry

- Not a day-one listing for this test kit. See `REGISTRY-NOTES.md`. If we later package or host the reference server, GitHub or DNS login will be required. Not started.
