#!/usr/bin/env bash
# PreToolUse hook for Bash: blocks `gh pr create` when the branch changed the « Système de jeu »
# form or editor UI after the glossary figures were last recaptured (`make plays-figures`).
# Exit 2 blocks the call and sends stderr back to Claude.
set -euo pipefail

input=$(cat)
command=$(printf '%s' "$input" | python3 -c 'import json,sys; print(json.load(sys.stdin).get("tool_input",{}).get("command",""))')

case "$command" in
  *"gh pr create"*) ;;
  *) exit 0 ;;
esac

cd "${CLAUDE_PROJECT_DIR:-.}"

base=main
ui_paths=(apps/pwa/app/features/plays/play-form.tsx apps/pwa/app/features/plays/editor)
figures=documentation/assets/plays-editor

# Time of the last change to the given paths on this branch, committed or not (0 when none).
last_change() {
  local committed dirty
  committed=$(git log -1 --format=%ct "$base"..HEAD -- "$@" 2>/dev/null || true)
  dirty=0
  if [ -n "$(git status --porcelain -- "$@")" ]; then dirty=$(date +%s); fi
  echo $(( ${committed:-0} > dirty ? ${committed:-0} : dirty ))
}

ui=$(last_change "${ui_paths[@]}")
fig=$(last_change "$figures")

if [ "$ui" -gt 0 ] && [ "$fig" -lt "$ui" ]; then
  {
    echo "Blocked: this branch changes the « Système de jeu » form or editor UI, and the glossary figures are older than that change."
    echo "Run \`make plays-figures\` (app running with \`make dev\`, demo content seeded), check the figures, commit them, then create the PR."
  } >&2
  exit 2
fi
