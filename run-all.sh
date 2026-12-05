#!/usr/bin/env bash
# Runs prompts C2, C3, C4 one after another with Claude Code (headless), type-checking and committing after each.
cd "$(dirname "$0")" || exit 1
mkdir -p logs

TOOLS="Read Edit Write Bash(npm:*) Bash(npx:*) Bash(pytest:*) Bash(python:*) Bash(node:*) Bash(git:*) Bash(graphify:*)"

for p in C2 C3 C4; do
  echo "=== $p ==="
  if ! claude -p "$(cat "prompts/$p.md")" --model sonnet --permission-mode acceptEdits \
        --allowedTools "$TOOLS" --output-format json > "logs/$p.json"; then
    echo "$p failed, stopping"; exit 1
  fi
  if command -v jq >/dev/null && [ "$(jq -r '.is_error // false' "logs/$p.json" 2>/dev/null)" = "true" ]; then
    echo "$p failed, stopping (Claude reported an error, see logs/$p.json)"; exit 1
  fi
  echo "type check..."
  if ! (cd frontend && npx tsc -b); then
    echo "$p: type check failed, stopping"; exit 1
  fi
  git add -A && git commit -q -m "$p"
done

echo "All done"
for p in C2 C3 C4; do
  jq -r --arg p "$p" '"\($p): input \(.usage.input_tokens // "?") (+cache read \(.usage.cache_read_input_tokens // 0)), output \(.usage.output_tokens // "?")"' "logs/$p.json" 2>/dev/null || echo "$p: no token data"
done
