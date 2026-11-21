# CLAUDE.md — project rules for TradeJournal

Read this file, `docs/ROADMAP.md`, `CHANGELOG.md` and `git log --oneline -20` at the start of every session.

- Full build spec: `docs/PROMPT.md`. Follow its phases in order; one phase at a time; stop for user approval after each phase report.
- Work on branch `phase/NN-<slug>`; Conventional Commits; merge to `main` with `--no-ff`; annotated tag per phase.
- Plan first: write `docs/phases/phase-NN-<slug>.md` and commit before coding.
- Money math: decimals only, never floats. Every metric formula lives in `docs/METRICS.md` with a tested worked example.
- Tests, lint and typecheck must pass before any merge. Never claim a test passed without running it.
- Never commit secrets, `.env`, `node_modules`, build output or data dumps.
- Original work only: do not copy TradeZella branding, copy, assets or code.
- Record non-obvious choices in `docs/DECISIONS.md`. Update ROADMAP and CHANGELOG at the end of each phase.
