#!/usr/bin/env bash
# End-to-end: a fresh `claude -p` (Sonnet) with ONLY this MCP server configured answers each question.
# Transcripts go to e2e/transcripts/. Requires a logged-in Claude Code CLI and `npm run build`.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/e2e/transcripts"; mkdir -p "$OUT"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
cat > "$WORK/mcp.json" <<JSON
{"mcpServers":{"mailmonitor":{"command":"node","args":["$ROOT/dist/cli.js"],"env":{"MAILMONITOR_MODE":"demo"}}}}
JSON
ONLY="${1:-}"
node -e 'for (const x of require(process.argv[1])) console.log(x.id + "\t" + (x.skill ? 1 : 0) + "\t" + x.q)' "$ROOT/e2e/questions.json" | while IFS=$'\t' read -r id skill q; do
  [ -n "$ONLY" ] && [ "$ONLY" != "$id" ] && continue
  echo "== $id: $q"
  # Skill runs: the triage skill is installed as a project skill; the model gets only Skill + Read besides the MCP tools.
  rm -rf "$WORK/.claude"
  if [ "$skill" = 1 ]; then
    mkdir -p "$WORK/.claude/skills" && cp -r "$ROOT/skills/deliverability-triage" "$WORK/.claude/skills/"
    EXTRA=(--tools "Skill,Read" --allowedTools "mcp__mailmonitor" "Skill" "Read")
  else
    EXTRA=(--disable-slash-commands --tools "" --allowedTools "mcp__mailmonitor")
  fi
  ( cd "$WORK" && timeout 600 claude -p "$q" --model sonnet --setting-sources project "${EXTRA[@]}" \
      --strict-mcp-config --mcp-config "$WORK/mcp.json" \
      --no-session-persistence --output-format stream-json --verbose < /dev/null > "$OUT/$id.jsonl" 2> "$OUT/$id.err" ) || echo "   (exit $?)"
  node "$ROOT/e2e/render.mjs" "$OUT/$id.jsonl" "$q" > "$OUT/$id.md"
  grep -m1 '^\*\*Tools used' "$OUT/$id.md" || true
done
