# Listing status

Checked Wednesday, December 2, 2026, around 11:46 AM ET (America/New_York). Claims are limited to what ran or what official docs said. No X posts, no purchases, no paid steps, and no browser sign-in as Anthony.

| Target | Status | Link or next step |
| --- | --- | --- |
| skills.sh repo page | Live (HTTP 200). Shows 1 skill, 0 installs at check time. | https://www.skills.sh/mandalarules/still-signed-in |
| skills.sh search API | Not indexed yet (`/api/search?q=still-signed-in` and `q=mandalarules` both returned `skills: []`). Docs and [vercel-labs/skills#765](https://github.com/vercel-labs/skills/issues/765) report leaderboard/search lag of about 2 hours after installs; a maintainer said to comment on that repo if it is still missing a few days after a real install. There is no submit form. | Pending search indexing |
| `npx skills add mandalarules/still-signed-in --list` | Found 1 skill (`still-signed-in`). | Local CLI discovery works |
| Throwaway install | Ran on a Mac with Node 26.12.1 into `/tmp/ssi-skills-throwaway` using `--skill still-signed-in -a claude-code -y`. Skill landed at `./.claude/skills/still-signed-in/SKILL.md`. The CLI printed `cursor-cli Agent detected — installing non-interactively`. Install count on the skills.sh page was still 0 after that run, so telemetry may not have counted the agent install. | See skills.sh page |
| Claude Code self-hosted marketplace | Manifests added at `.claude-plugin/marketplace.json` and `.claude-plugin/plugin.json`. Users can run `/plugin marketplace add mandalarules/still-signed-in` and install `still-signed-in@still-signed-in`. Official Anthropic directory is a separate signed-in portal (not a monitored GitHub PR). | Repo manifests; directory needs Anthony |
| Cursor Marketplace | Manifest added at `.cursor-plugin/plugin.json`. Official submit path is a signed-in web form, not a PR. | Needs Anthony at https://cursor.com/marketplace/publish |
| cursor.directory | Separate signed-in form. | Needs Anthony at https://cursor.directory/plugins/new |
| Official MCP Registry | Not submitted. The test kit itself is not a registry server. | See `REGISTRY-NOTES.md` |
| ClawHub | Free CLI, but `clawhub login` is required. Stopped. | Needs Anthony sign-in |
| PulseMCP | Skipped (paused). | — |
| Smithery hosted | Skipped (shut down). | — |
| karanb192/awesome-claude-skills | PR opened or in progress from the mandalarules account (Testing & Quality, alphabetized after `sim`). | See this table after the PR lands |
| Other awesome lists with star, age, or "already adopted" gates | Skipped (new repo). | heilcheng/awesome-agent-skills, travisvn lists, VoltAgent/awesome-claude-skills |
| hesreallyhim/awesome-claude-code | Skipped (issue form only; PRs auto-closed). | — |
| cursor/community-plugins (grok-build.directory) | Not a PR path. Data is submitted on a signed-in site. | Needs Anthony if we want it |

Exact form answers for the signed-in portals are in [`SUBMISSIONS.md`](SUBMISSIONS.md).
