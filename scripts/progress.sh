#!/usr/bin/env bash
# Prints a progress summary: current phase, recent history, tags, roadmap completion.
# Usage: bash scripts/progress.sh   (works in Git Bash on Windows, macOS and Linux)
set -euo pipefail

cd "$(dirname "$0")/.."
ROADMAP="docs/ROADMAP.md"

branch=$(git rev-parse --abbrev-ref HEAD)
total=$(grep -cE '^- \[[ x~]\] Phase' "$ROADMAP" || true)
done_count=$(grep -cE '^- \[x\] Phase' "$ROADMAP" || true)
current=$(grep -E '^- \[~\] Phase' "$ROADMAP" | head -1 | sed -E 's/^- \[~\] //' || true)
if [ -z "$current" ]; then
  current=$(grep -E '^- \[ \] Phase' "$ROADMAP" | head -1 | sed -E 's/^- \[ \] //' || true)
  current="${current:-all phases complete} (next up)"
fi
pct=0
if [ "$total" -gt 0 ]; then pct=$(( done_count * 100 / total )); fi

echo "== TradeJournal progress =="
echo "Branch:        $branch"
echo "Current phase: $current"
echo "Roadmap:       $done_count/$total phases done ($pct%)"
echo
echo "== Recent history =="
git log --oneline --graph --decorate -20
echo
echo "== Tags =="
tags=$(git tag -n1 --sort=creatordate)
echo "${tags:-(no tags yet)}"
