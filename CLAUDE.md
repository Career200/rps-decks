## Agent skills

Work in this repo is driven by Matt Pocock's `mattpocock-skills` plugin (`implement-spec`, `to-tickets`, `tdd`, `retro`, `handoff`, `grill-with-docs` and the rest). Use the matching skill for each step rather than improvising one. The plugin is pinned in `.claude/settings.json` (marketplace `mattpocock/skills`, tag `v1.3.2`); cloud sessions load it from the claude.ai account, not from that file.

### Issue tracker

Issues are tracked in GitHub Issues on Career200/rps-decks, using the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default label names: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

How a Match and a Run play, as pseudocode: `docs/flow/` (`match.md`, `run.md`). Engine changes update it in the same PR; see `CODING_STANDARDS.md`.

### Checking the page

UI changes: look at the page with `pnpm shot` before reporting done. It plays a seeded Run headless and saves screenshots (options at the top of `scripts/shot.mjs`).
