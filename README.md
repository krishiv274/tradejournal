# TradeJournal

A personal trading journal, analytics, replay, backtesting and AI-review platform, built phase by phase with Claude Opus 5.5.

## How to start building
1. Open a terminal in this folder and start Claude Code with Opus 5.5.
2. Paste the prompt from `docs/PROMPT.md` (everything below the line).
3. After each phase report, review it and reply `approved` to move on.

## Track progress
- `docs/ROADMAP.md` — phase checklist
- `CHANGELOG.md` — what changed per phase
- `git log --oneline --graph` and `git tag -n` — full history, one tag per phase
- `scripts/progress.sh` — summary (created in Phase 0)

## Put it on GitHub (optional)
```
git remote add origin <your-private-repo-url>
git push -u origin main --tags
```
